// Vast.ai GPU rental through the `vastai` CLI. Money safety rules live here:
//   - an agent can only create a launch REQUEST; approveRequest() is called by the app alone;
//   - one instance of ours at a time, never above the user's price per hour;
//   - every instance destroys itself at a deadline (onstart script) and carries the deadline in its
//     label, so the app's sweep can destroy it too;
//   - only instances labelled by us are ever destroyed.
// The API key is never read here: the user stores it with `vastai set api-key`, we only check the file exists.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export const VASTAI_VERSION = "1.12.0";
const LABEL = /^agsys-(\d+)-([a-f0-9]+)$/;
const DEFAULTS = { maxPricePerHour: null, maxMinutes: 60, minGpuRamGb: 12, rtxOnly: true };
export const DEFAULT_IMAGE = "ubuntu:22.04"; // small; Blender is installed by the render step

const dir = () => join(process.env.AGENT_SYSTEM_HOME || join(homedir(), ".agent-system"), "vast");
const requestsDir = () => join(dir(), "requests");
const readJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return fallback; } };
const writeJson = (f, v) => { writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 2)); renameSync(`${f}.tmp`, f); };
const now = () => Math.floor(Date.now() / 1000);

// --- CLI ---

export function findCli() {
  const override = process.env.AGENT_SYSTEM_VASTAI;
  if (override !== undefined) return override && existsSync(override) ? override : null;
  const exe = process.platform === "win32" ? "vastai.exe" : "vastai";
  const dirs = (process.env.PATH || "").split(delimiter).filter(Boolean);
  // `pip install --user` puts it outside PATH on Windows
  const py = join(process.env.APPDATA || "", "Python");
  if (process.env.APPDATA && existsSync(py)) dirs.push(...readdirSync(py).map((d) => join(py, d, "Scripts")));
  dirs.push(join(homedir(), ".local", "bin"));
  return dirs.map((d) => join(d, exe)).find((f) => existsSync(f)) || null;
}

export const keyPresent = () => existsSync(process.env.AGENT_SYSTEM_VAST_KEY_FILE || join(homedir(), ".config", "vastai", "vast_api_key"));

const run = (cmd, args, timeout = 60000) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 },
  (err, stdout, stderr) => ok({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") })));

async function vast(args) {
  const cli = findCli();
  if (!cli) throw new Error("vastai не встановлено");
  const r = cli.endsWith(".mjs") ? await run(process.execPath, [cli, ...args]) : await run(cli, args); // .mjs: test fake
  if (!r.ok) throw new Error(`vastai ${args[0]} ${args[1]}: ${(r.err || r.out).trim().split("\n").pop()}`);
  return r.out;
}
async function vastJson(args) {
  const out = await vast([...args, "--raw"]);
  try { return JSON.parse(out); } catch { throw new Error(`vastai ${args[0]} ${args[1]}: неочікувана відповідь`); }
}

export async function installCli() {
  const tries = process.platform === "win32" ? [["py", ["-3"]], ["python", []]] : [["python3", []], ["python", []]];
  let last = "Python не знайдено. Встановіть Python 3 і повторіть.";
  for (const [cmd, pre] of tries) {
    const r = await run(cmd, [...pre, "-m", "pip", "install", "--user", `vastai==${VASTAI_VERSION}`], 300000);
    if (r.ok) return { ok: true, log: r.out };
    if (!/ENOENT/.test(r.err)) last = r.err.trim().split("\n").slice(-3).join("\n");
  }
  return { ok: false, log: last };
}

// --- limits ---

export const loadSettings = () => ({ ...DEFAULTS, ...readJson(join(dir(), "settings.json"), {}) });

export function saveSettings(patch) {
  const s = loadSettings();
  const num = (k, min, max, nullable) => {
    if (patch[k] === undefined) return;
    if (nullable && (patch[k] === null || patch[k] === "")) { s[k] = null; return; }
    const v = Number(patch[k]);
    if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${k}: число від ${min} до ${max}`);
    s[k] = v;
  };
  num("maxPricePerHour", 0.01, 20, true);
  num("maxMinutes", 5, 480);
  num("minGpuRamGb", 4, 200);
  if (patch.rtxOnly !== undefined) s.rtxOnly = !!patch.rtxOnly;
  mkdirSync(dir(), { recursive: true });
  writeJson(join(dir(), "settings.json"), s);
  return s;
}

// --- offers and instances ---

function priceLimit() {
  const s = loadSettings();
  if (!s.maxPricePerHour) throw new Error("Спершу задайте максимальну ціну за годину в застосунку (Vast.ai → Ліміти)");
  return s;
}

const offerView = (o) => ({ id: o.id, machineId: o.machine_id ?? null, gpu: o.gpu_name, gpuRamGb: Math.round((o.gpu_ram || 0) / 1024), pricePerHour: o.dph_total, location: o.geolocation || null, downMbps: o.inet_down == null ? null : Math.round(o.inet_down), trafficCostPerGb: o.inet_down_cost ?? null });

// Cheapest first. There is no working query filter by offer id, so callers find an offer in this list.
// `minGpuRamGb` raises (never lowers) the user's minimum for this search; the price limit is not touched.
// `maxTrafficCostPerGb` / `minDownMbps` drop hosts with expensive or slow downloads (a model is ~18 GB); an offer
// that does not report the value is dropped too, since its cost is unknown.
export async function searchOffers({ disk = 20, minGpuRamGb = 0, maxTrafficCostPerGb = null, minDownMbps = null } = {}) {
  const s = priceLimit();
  const ram = Math.max(s.minGpuRamGb, Number(minGpuRamGb) || 0);
  const query = `num_gpus=1 verified=True rentable=True reliability>0.98 gpu_ram>=${ram} dph_total<=${s.maxPricePerHour}`;
  const list = await vastJson(["search", "offers", query, "-o", "dph_total", "--storage", String(disk), "--limit", "200"]);
  // the limit is checked again here: a query the server reads differently must not widen it
  return (Array.isArray(list) ? list : []).filter((o) => o.dph_total <= s.maxPricePerHour && (!s.rtxOnly || /RTX/i.test(o.gpu_name))).map(offerView)
    .filter((o) => (maxTrafficCostPerGb == null || (o.trafficCostPerGb != null && o.trafficCostPerGb <= Number(maxTrafficCostPerGb))) &&
      (minDownMbps == null || (o.downMbps != null && o.downMbps >= Number(minDownMbps))));
}

// The search answers differ from call to call: an offer that is free can be missing from one of them.
async function findOffer(disk, pick, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    const found = pick(await searchOffers({ disk }));
    if (found) return found;
  }
  return null;
}

// An instance that destroyed itself leaves its request "launched". Only past the deadline: a new
// instance can be missing from a listing. `gone` keeps the watchdog looking in case the listing was wrong.
function markGone(instances) {
  for (const r of listRequests()) {
    if (r.status === "launched" && r.deadline <= now() && !instances.some((i) => i.label === r.label)) saveRequest({ ...r, status: "destroyed", gone: true });
  }
}

export async function listInstances() {
  const r = await vastJson(["show", "instances"]);
  const list = Array.isArray(r) ? r : r.instances;
  if (!Array.isArray(list)) throw new Error("vastai show instances: неочікувана відповідь");
  const instances = list.map((i) => {
    const m = LABEL.exec(i.label || "");
    return { id: i.id, label: i.label || "", ours: !!m, deadline: m ? Number(m[1]) : null, status: i.actual_status || null, gpu: i.gpu_name || null, pricePerHour: i.dph_total ?? null };
  });
  markGone(instances);
  return instances;
}

export async function sshUrl(id) {
  const out = (await vast(["ssh-url", String(Number(id))])).trim();
  const url = /ssh:\/\/[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+:\d+/.exec(out)?.[0];
  if (!url) throw new Error("vastai ssh-url: неочікувана відповідь");
  return url;
}

// --- self-destruct ---

// Runs inside the instance. CONTAINER_ID and CONTAINER_API_KEY are provided by Vast.ai (a key limited to
// this instance). The deadline is absolute, so a reboot does not restart the countdown.
export function selfDestructScript(deadline) {
  if (!Number.isInteger(deadline)) throw new Error("bad deadline");
  // a bare image has no pip: install it first
  const ensure = `command -v vastai >/dev/null 2>&1 || { command -v pip3 >/dev/null 2>&1 || { apt-get -o DPkg::Lock::Timeout=300 update && apt-get -o DPkg::Lock::Timeout=300 install -y python3-pip; }; pip3 install --quiet vastai==${VASTAI_VERSION}; }`;
  return `nohup bash -c 'while [ "$(date +%s)" -lt ${deadline} ]; do ${ensure}; sleep 30; done; ` +
    `while true; do ${ensure}; vastai destroy instance "$CONTAINER_ID" -y --api-key "$CONTAINER_API_KEY"; sleep 60; done' >/var/log/agsys-selfdestruct.log 2>&1 &`;
}

// --- launch requests ---

const requestFile = (id) => join(requestsDir(), `${id}.json`);
export function listRequests() {
  if (!existsSync(requestsDir())) return [];
  return readdirSync(requestsDir()).filter((f) => f.endsWith(".json")).map((f) => readJson(join(requestsDir(), f), null)).filter(Boolean)
    .sort((a, b) => b.created - a.created);
}
const saveRequest = (r) => { mkdirSync(requestsDir(), { recursive: true }); writeJson(requestFile(r.id), r); return r; };
function pending(id) {
  const r = /^[a-f0-9]+$/.test(String(id)) ? readJson(requestFile(id), null) : null;
  if (!r) throw new Error("Запит не знайдено");
  if (r.status !== "pending") throw new Error(`Запит уже має стан «${r.status}»`);
  return r;
}

export async function createRequest({ offer, image = DEFAULT_IMAGE, disk = 20, reason = "", project = process.cwd() }) {
  const offerId = Number(offer), diskGb = Number(disk);
  if (!Number.isInteger(offerId) || offerId <= 0) throw new Error("offer: числовий id з команди offers");
  if (!/^[a-z0-9][a-z0-9._/:@-]{0,200}$/i.test(String(image || ""))) throw new Error("image: назва Docker-образу, наприклад owner/name:tag");
  if (!Number.isInteger(diskGb) || diskGb < 5 || diskGb > 500) throw new Error("disk: від 5 до 500 ГБ");
  const found = await findOffer(diskGb, (list) => list.find((o) => o.id === offerId));
  if (!found) throw new Error("Пропозиція недоступна або дорожча за ваш ліміт. Виконайте offers ще раз.");
  const { maxMinutes } = loadSettings();
  return saveRequest({
    id: randomBytes(6).toString("hex"), status: "pending", created: now(), offer: found, image, disk: diskGb,
    reason: String(reason).slice(0, 300), project, maxMinutes, maxCost: Number((found.pricePerHour * maxMinutes / 60).toFixed(3)),
  });
}

export function rejectRequest(id) {
  return saveRequest({ ...pending(id), status: "rejected" });
}

let approving = false; // two quick clicks must not create two instances

// The only place that spends money. Called by the app after the user pressed the button.
export async function approveRequest(id) {
  if (approving) throw new Error("Інший запуск уже виконується");
  approving = true;
  try {
    const req = pending(id);
    const s = priceLimit();
    if ((await listInstances()).some((i) => i.ours)) throw new Error("Уже є наш інстанс. Спершу знищіть його.");
    // ids of one machine's offers change between searches: same machine and GPU is the same offer
    const offer = await findOffer(req.disk, (offers) => offers.find((o) => o.id === req.offer.id) ||
      offers.find((o) => req.offer.machineId != null && o.machineId === req.offer.machineId && o.gpu === req.offer.gpu));
    if (!offer) throw new Error("Пропозиція вже недоступна або подорожчала");
    // the user approved a price: a later rise needs a new request
    if (offer.pricePerHour > req.offer.pricePerHour * 1.01) throw new Error("Ціна зросла після запиту. Створіть новий запит.");
    const minutes = Math.min(req.maxMinutes, s.maxMinutes);
    const deadline = now() + minutes * 60;
    const label = `agsys-${deadline}-${req.id}`;
    // recorded before the call, so a crash in between leaves a trace
    saveRequest({ ...req, status: "launching", label, deadline });
    let instanceId = null, error = null;
    try {
      const r = await vastJson(["create", "instance", String(offer.id), "--image", req.image, "--disk", String(req.disk), "--label", label,
        "--ssh", "--direct", "--cancel-unavail", "--env", "-e NVIDIA_DRIVER_CAPABILITIES=all", "--onstart-cmd", selfDestructScript(deadline)]);
      if (r.success && r.new_contract) instanceId = r.new_contract;
      else error = r.msg || r.error || "інстанс не створено";
    } catch (e) { error = e.message; }
    // a timeout or odd answer may still have created it: the label tells
    if (!instanceId) instanceId = (await listInstances().catch(() => [])).find((i) => i.label === label)?.id || null;
    if (!instanceId) {
      saveRequest({ ...req, status: "failed", label, deadline, error });
      throw new Error(`Запуск не вдався: ${error}. Перевірте список інстансів у консолі Vast.ai.`);
    }
    return saveRequest({ ...req, status: "launched", label, deadline, instanceId });
  } finally {
    approving = false;
  }
}

// --- destroy ---

// Logs die with the instance: keep a copy so a failed start can be explained afterwards. Best effort.
async function saveLogs(id) {
  try {
    const text = await vast(["logs", String(id), "--tail", "300"]);
    mkdirSync(join(dir(), "logs"), { recursive: true });
    writeFileSync(join(dir(), "logs", `${id}.log`), text.replace(/[A-Fa-f0-9]{32,}/g, "***"));
  } catch { /* a dead container may have none */ }
}

export async function destroyInstance(id) {
  const target = (await listInstances()).find((i) => i.id === Number(id));
  if (!target) return { ok: true, gone: true };
  if (!target.ours) throw new Error("Цей інстанс створила не наша система — керуйте ним у консолі Vast.ai");
  await saveLogs(target.id);
  await vast(["destroy", "instance", String(target.id), "-y", "--raw"]);
  if ((await listInstances()).some((i) => i.id === target.id)) throw new Error(`Інстанс ${target.id} ще в списку. Перевірте консоль Vast.ai.`);
  for (const r of listRequests()) if (r.label === target.label) saveRequest({ ...r, status: "destroyed" });
  return { ok: true, gone: true };
}

async function destroyWhere(match) {
  const destroyed = [], failed = [];
  for (const i of (await listInstances()).filter((x) => x.ours && match(x))) {
    try { await destroyInstance(i.id); destroyed.push(i.id); } catch (e) { failed.push({ id: i.id, error: e.message }); }
  }
  return { destroyed, failed };
}

export const destroyAll = () => destroyWhere(() => true);
// Watchdog: past the deadline, or stopped for a while (the disk of a stopped instance is still billed).
// A starting machine can report "exited" for a moment, so that alone is given some minutes.
const DOWN_GRACE = 180;
const downSince = new Map();
export const sweep = (at = now()) => destroyWhere((i) => {
  if (i.deadline <= at) return true;
  if (i.status !== "exited" && i.status !== "stopped") return downSince.delete(i.id) && false;
  if (!downSince.has(i.id)) downSince.set(i.id, at);
  return at - downSince.get(i.id) >= DOWN_GRACE;
});
// Anything for the watchdog to look after? Avoids network calls when nothing was ever launched.
export const hasLiveRequests = () => listRequests().some((r) => (r.gone || ["launching", "launched", "failed"].includes(r.status)) && r.deadline > now() - 24 * 3600);

export async function status() {
  const cli = findCli();
  const s = { cli: !!cli, version: null, wantedVersion: VASTAI_VERSION, keyPresent: keyPresent(), settings: loadSettings(), instances: null, error: null, requests: [] };
  const done = () => ({ ...s, requests: listRequests().slice(0, 20) }); // read after the listing updates them
  if (!cli) return done();
  try { s.version = (await vast(["--version"])).trim(); } catch { /* shown as unknown */ }
  if (s.keyPresent) try { s.instances = await listInstances(); } catch (e) { s.error = e.message; }
  return done();
}
