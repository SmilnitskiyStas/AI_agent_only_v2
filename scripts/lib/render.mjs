// Render a Blender scene on a rented instance: upload, install Blender, render with the GPU, download,
// verify, destroy. Frames come back in chunks, so a deadline or a failure loses one chunk at most. Works only on an instance of ours that the user has already approved.
import { execFile } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import * as V from "./vast.mjs";

export const BLENDER_VERSION = "5.3.0";
const RELEASE = `https://download.blender.org/release/Blender${BLENDER_VERSION.split(".").slice(0, 2).join(".")}`;
const FRAMES = /^\d{1,6}(\.\.\d{1,6})?(,\d{1,6}(\.\.\d{1,6})?)*$/;

export function frameList(spec) {
  if (!FRAMES.test(String(spec ?? ""))) throw new Error("frames: наприклад 1, 1..24 або 1,5,9");
  const set = new Set();
  for (const part of String(spec).split(",")) {
    const [from, to = from] = part.split("..").map(Number);
    if (to < from || to - from > 5000) throw new Error(`frames: неправильний діапазон ${part}`);
    for (let f = from; f <= to; f++) set.add(f);
  }
  return [...set];
}

// 1,2,3,7 -> "1..3,7"
export function frameSpec(list) {
  const parts = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (list[j + 1] === list[j] + 1) j++;
    parts.push(j > i ? `${list[i]}..${list[j]}` : String(list[i]));
    i = j + 1;
  }
  return parts.join(",");
}

export const setupScript = () => `set -euo pipefail
cd /root/job
export DEBIAN_FRONTEND=noninteractive
if [ ! -x blender/blender ]; then
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq curl ca-certificates xz-utils libx11-6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 libsm6 libgl1 libegl1 libvulkan1 >/dev/null
  f=blender-${BLENDER_VERSION}-linux-x64.tar.xz
  curl -fsSLO ${RELEASE}/$f
  curl -fsSL ${RELEASE}/blender-${BLENDER_VERSION}.sha256 | grep " $f\\$" | sha256sum -c -
  mkdir -p blender
  tar -xJf $f -C blender --strip-components=1
  rm $f
fi
`;

// Runs inside Blender before rendering. It fails loudly: a silent CPU render would burn paid hours.
export const GPU_SCRIPT = `import os
import bpy

missing = [i.name for i in bpy.data.images
           if i.source == "FILE" and i.users and not i.packed_file and not os.path.exists(bpy.path.abspath(i.filepath))]
if missing:
    raise RuntimeError("Textures not packed into the .blend: " + ", ".join(missing))

engine = bpy.context.scene.render.engine

if engine == "CYCLES":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            for scene in bpy.data.scenes:
                scene.cycles.device = "GPU"
            print("agsys: rendering with", kind, [d.name for d in prefs.devices if d.use])
            break
    else:
        raise RuntimeError("No NVIDIA GPU visible to Blender")
elif engine.startswith("BLENDER_EEVEE"):
    # EEVEE draws through the graphics driver, which may silently be a software one: check after the
    # first frame (the context exists by then) and stop the whole process if it is not the NVIDIA card
    checked = []

    def check_renderer(*_):
        if checked:
            return
        import gpu
        name = "%s %s" % (gpu.platform.vendor_get(), gpu.platform.renderer_get())
        checked.append(name)
        print("agsys: rendering with EEVEE on", name, flush=True)
        if "nvidia" not in name.lower():
            print("agsys: EEVEE is not using the NVIDIA GPU, stopping", flush=True)
            os._exit(3)

    bpy.app.handlers.render_post.append(check_renderer)
else:
    raise RuntimeError("Engine %s is not supported on the rented GPU" % engine)
`;

const run = (envName, cmd, args, { cwd, timeout }) => new Promise((ok) => {
  const fake = process.env[envName]; // tests
  const [bin, argv] = fake ? [process.execPath, [fake, ...args]] : [cmd, args];
  execFile(bin, argv, { cwd, timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
    (err, stdout, stderr) => ok({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") }));
});

const tail = (r) => `${r.out}\n${r.err}`.trim().split("\n").slice(-8).join("\n");

export async function renderBlender({ instance, blend, frames, out, keep = false, resume = false, chunk = 100, connectMinutes = 10, retrySeconds = 10, log = () => {} }) {
  // everything that can be checked without the instance is checked first: a typo must not cost a relaunch
  const list = frameList(frames);
  const scene = resolve(String(blend || ""));
  if (!/\.blend$/i.test(scene) || !existsSync(scene)) throw new Error(`blend: файл сцени .blend не знайдено: ${scene}`);
  if (!out) throw new Error("out: вкажіть порожню папку для кадрів");
  const outDir = resolve(String(out));
  if (!resume && existsSync(outDir) && readdirSync(outDir).length) throw new Error(`out: папка не порожня: ${outDir}. Щоб дорендерити відсутні кадри, додайте --resume.`);
  const size = Number(chunk);
  if (!Number.isInteger(size) || size < 1 || size > 1000) throw new Error("chunk: від 1 до 1000 кадрів");
  const missing = (frameNumbers) => {
    const have = new Set(existsSync(outDir) ? readdirSync(outDir).filter((f) => statSync(join(outDir, f)).size > 0) : []);
    return frameNumbers.filter((n) => !have.has(`frame_${String(n).padStart(4, "0")}.png`));
  };
  const todo = missing(list);
  if (!todo.length) throw new Error("Усі кадри вже є в папці");
  const target = (await V.listInstances()).find((i) => i.id === Number(instance));
  if (!target?.ours) throw new Error("instance: це не наш інстанс (дивіться команду instances)");
  const left = () => (target.deadline - Math.floor(Date.now() / 1000)) * 1000;
  if (left() <= 0) throw new Error("Термін інстансу минув");
  mkdirSync(outDir, { recursive: true });

  const job = mkdtempSync(join(tmpdir(), "agsys-job-"));
  const started = Date.now();
  let result, failure, destroyed = false;
  try {
    const url = new URL(await V.sshUrl(target.id));
    const knownHosts = join(homedir(), ".ssh", `agsys-known-hosts-${target.id}`);
    mkdirSync(join(homedir(), ".ssh"), { recursive: true });
    const common = ["-o", "StrictHostKeyChecking=accept-new", "-o", `UserKnownHostsFile="${knownHosts}"`, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15"];
    const host = `${url.username || "root"}@${url.hostname}`;
    const ssh = (command) => run("AGENT_SYSTEM_SSH", "ssh", [...common, "-p", url.port, host, command], { timeout: Math.max(left(), 1000) });
    const scp = (args, cwd) => run("AGENT_SYSTEM_SCP", "scp", [...common, "-P", url.port, ...args], { cwd, timeout: Math.max(left(), 1000) });
    const must = async (what, promise) => { const r = await promise; if (!r.ok) throw new Error(`${what}:\n${tail(r)}`); return r; };

    log("чекаю на SSH…");
    const until = Date.now() + Math.min(connectMinutes * 60000, left());
    for (;;) {
      const r = await ssh("mkdir -p /root/job/out");
      if (r.ok) break;
      if (Date.now() >= until) throw new Error(`SSH недоступний (чи додано ваш SSH-ключ у Vast.ai?):\n${tail(r)}`);
      await new Promise((ok) => setTimeout(ok, retrySeconds * 1000));
    }

    log("завантажую сцену…");
    writeFileSync(join(job, "setup.sh"), setupScript());
    writeFileSync(join(job, "gpu.py"), GPU_SCRIPT);
    copyFileSync(scene, join(job, "scene.blend"));
    // relative names: a Windows drive letter would look like a host name to scp
    await must("передача файлів", scp(["setup.sh", "gpu.py", "scene.blend", `${host}:/root/job/`], job));
    log("встановлюю Blender на інстансі…");
    await must("встановлення Blender", ssh("bash /root/job/setup.sh"));
    let device = null, renderMs = 0, done = 0;
    for (let i = 0; i < todo.length; i += size) {
      const part = todo.slice(i, i + size);
      log(`рендерю кадри ${done + 1}–${done + part.length} з ${todo.length}…`);
      const start = Date.now();
      const r = await must("рендер", ssh(`cd /root/job && rm -f out/* && ./blender/blender -b scene.blend --python-exit-code 1 --python gpu.py -o /root/job/out/frame_#### -F PNG -f ${frameSpec(part)}`));
      renderMs += Date.now() - start;
      device ||= /agsys: rendering with (\w+)/.exec(r.out)?.[1] || null;
      await must("скачування", scp(["-r", `${host}:/root/job/out/.`, "."], outDir));
      const absent = missing(part);
      if (absent.length) throw new Error(`Не всі кадри скачані, бракує: ${absent.slice(0, 20).join(", ")}`);
      done += part.length;
    }
    const secondsPerFrame = Number((renderMs / 1000 / todo.length).toFixed(2));
    result = { scene: basename(scene), frames: todo.length, out: outDir, device, renderSeconds: Math.round(renderMs / 1000), secondsPerFrame };
  } catch (e) {
    failure = e;
  } finally {
    rmSync(job, { recursive: true, force: true });
    if (!keep) {
      try { await V.destroyInstance(target.id); destroyed = true; }
      catch (e) { failure = new Error(`${failure ? `${failure.message}\n` : ""}УВАГА: інстанс ${target.id} не знищено: ${e.message}`); }
    }
  }
  const state = destroyed ? `Інстанс ${target.id} знищено.` : `Інстанс ${target.id} ЩЕ ПРАЦЮЄ і тарифікується.`;
  if (failure) throw new Error(`${failure.message}\nГотових кадрів у папці: ${list.length - missing(list).length} з ${list.length} (решту можна дорендерити з --resume).\n${state}`);
  const totalSeconds = Math.round((Date.now() - started) / 1000);
  // from SSH wait to destroy; the boot before it and traffic are billed too
  const cost = target.pricePerHour == null ? null : Number((target.pricePerHour * totalSeconds / 3600).toFixed(4));
  return { ...result, totalSeconds, approxCost: cost, destroyed, note: state };
}
