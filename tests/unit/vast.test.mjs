// Vast.ai money-safety rules, against a fake `vastai` CLI. Nothing here touches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "vast-"));
const state = join(tmp, "state.json");
const fake = join(tmp, "vastai.mjs");
writeFileSync(fake, `
import { readFileSync, writeFileSync } from "node:fs";
const f = ${JSON.stringify(state)};
const s = JSON.parse(readFileSync(f, "utf8"));
const a = process.argv.slice(2);
s.calls.push(a);
const save = () => writeFileSync(f, JSON.stringify(s));
const out = (v) => { save(); console.log(JSON.stringify(v)); };
if (a[0] === "search") { if (s.flaky > 0) { s.flaky--; out([]); } else out(s.offers); }
else if (a[0] === "show") out(s.instances);
else if (a[0] === "create") {
  const label = a[a.indexOf("--label") + 1];
  s.instances.push({ id: 900, label, actual_status: "running", gpu_name: "RTX 3060", dph_total: 0.1 });
  if (s.brokenCreate) { save(); console.log("boom"); } else out({ success: true, new_contract: 900 });
} else if (a[0] === "logs") { save(); console.log("boot failed, key 0123456789abcdef0123456789abcdef"); }
else if (a[0] === "ssh-url") { save(); console.log("ssh://root@ssh1.example.test:2222"); }
else if (a[0] === "destroy") { s.instances = s.instances.filter((i) => i.id !== Number(a[2])); out({ success: true }); }
else { save(); console.log("1.12.0"); }
`);

process.env.AGENT_SYSTEM_HOME = join(tmp, "home");
process.env.AGENT_SYSTEM_VASTAI = fake;
const V = await import("../../modules/vast/lib/vast.mjs");
const R = await import("../../modules/vast/lib/render.mjs");
const O = await import("../../modules/vast/lib/ollama.mjs");

// fake ssh/scp: ssh succeeds unless FAKE_FAIL matches the command; a download writes the asked frames
const sshLog = join(tmp, "ssh.log");
const fakeSsh = join(tmp, "ssh.mjs");
writeFileSync(fakeSsh, `
import { appendFileSync } from "node:fs";
const cmd = process.argv.at(-1);
appendFileSync(${JSON.stringify(sshLog)}, (process.argv.includes("-L") ? process.argv.slice(2).join(" ") : cmd) + "\\n");
if (process.env.FAKE_FAIL && cmd.includes(process.env.FAKE_FAIL)) { console.error("remote error"); process.exit(1); }
if (cmd.includes("blender -b")) console.log("agsys: rendering with OPTIX");
if (cmd.includes("setup.sh")) console.log("agsys: ollama ps: 100% GPU");
`);
const fakeScp = join(tmp, "scp.mjs");
writeFileSync(fakeScp, `
import { writeFileSync } from "node:fs";
if (process.argv.includes("-r")) for (const n of (process.env.FAKE_FRAMES || "1,2").split(",")) writeFileSync("frame_000" + n + ".png", "png");
`);
process.env.AGENT_SYSTEM_SSH = fakeSsh;
process.env.AGENT_SYSTEM_SCP = fakeScp;
process.env.HOME = process.env.USERPROFILE = join(tmp, "user"); // known_hosts must not touch the real ~/.ssh
const blend = join(tmp, "scene.blend");
writeFileSync(blend, "BLENDER");

const offer = { id: 5, machine_id: 77, gpu_name: "RTX 3060", gpu_ram: 12288, dph_total: 0.1 };
const reset = (patch = {}) => writeFileSync(state, JSON.stringify({ offers: [offer], instances: [], calls: [], ...patch }));
const read = () => JSON.parse(readFileSync(state, "utf8"));
const created = () => read().calls.filter((c) => c[0] === "create");
const request = () => V.createRequest({ offer: 5, image: "owner/image:1", reason: "test" });

test.after(() => rmSync(tmp, { recursive: true, force: true }));

test("without a price limit nothing is searched or requested", async () => {
  reset();
  await assert.rejects(request(), /максимальну ціну/);
  assert.equal(read().calls.length, 0);
});

test("a request spends nothing; approval creates one labelled, self-destructing instance", async () => {
  V.saveSettings({ maxPricePerHour: 0.2, maxMinutes: 30 });
  reset();
  const r = await request();
  assert.equal(r.status, "pending");
  assert.equal(r.maxCost, 0.05);
  assert.equal(created().length, 0);
  const done = await V.approveRequest(r.id);
  assert.equal(done.status, "launched");
  assert.equal(done.instanceId, 900);
  const [args] = created();
  assert.equal(args[args.indexOf("--label") + 1], `agsys-${done.deadline}-${r.id}`);
  const onstart = args[args.indexOf("--onstart-cmd") + 1];
  assert.match(onstart, new RegExp(`-lt ${done.deadline} `));
  assert.match(onstart, /vastai destroy instance "\$CONTAINER_ID" -y --api-key "\$CONTAINER_API_KEY"/);
  await assert.rejects(V.approveRequest(r.id), /launched/);
  await assert.rejects(V.approveRequest((await request()).id), /Уже є наш інстанс/);
  assert.equal(created().length, 1);
});

test("price above the limit or risen after the request is refused", async () => {
  reset({ offers: [{ ...offer, dph_total: 0.5 }] });
  await assert.rejects(request(), /дорожча/);
  reset();
  const r = await request();
  reset({ offers: [{ ...offer, dph_total: 0.15 }] });
  await assert.rejects(V.approveRequest(r.id), /Ціна зросла/);
  assert.equal(created().length, 0);
});

test("a new offer id on the same machine is followed; another machine is not", async () => {
  reset();
  const r = await request();
  reset({ offers: [{ ...offer, id: 6, machine_id: 88 }] });
  await assert.rejects(V.approveRequest(r.id), /недоступна/);
  assert.equal(created().length, 0);
  reset({ offers: [{ ...offer, id: 6 }] });
  await V.approveRequest(r.id);
  assert.equal(created()[0][2], "6");
});

test("an offer missing from one search answer is looked for again", async () => {
  reset({ flaky: 2 });
  const r = await request();
  reset({ flaky: 3 });
  await V.approveRequest(r.id);
  assert.equal(created().length, 1);
  reset({ flaky: 99 });
  await assert.rejects(request(), /недоступна/);
});

test("an unreadable create answer is reconciled by label, not lost", async () => {
  reset({ brokenCreate: true });
  const done = await V.approveRequest((await request()).id);
  assert.equal(done.instanceId, 900);
});

test("a request whose instance destroyed itself is shown as destroyed", async () => {
  reset();
  const r = await request();
  await V.approveRequest(r.id);
  const file = join(tmp, "home", "vast", "requests", `${r.id}.json`);
  const shown = async () => { await V.listInstances(); return V.listRequests().find((x) => x.id === r.id).status; };
  reset({ instances: [] });
  assert.equal(await shown(), "launched"); // before the deadline an empty listing proves nothing
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), deadline: Math.floor(Date.now() / 1000) - 1 }));
  assert.equal(await shown(), "destroyed");
  assert.equal(V.hasLiveRequests(), true); // the watchdog still looks
});

test("only our instances are destroyed; the sweep takes expired and stopped ones", async () => {
  const future = Math.floor(Date.now() / 1000) + 600;
  reset({ instances: [
    { id: 1, label: "mine", actual_status: "running" },
    { id: 2, label: "agsys-100-aa", actual_status: "running" },
    { id: 3, label: `agsys-${future}-bb`, actual_status: "running" },
    { id: 4, label: `agsys-${future}-cc`, actual_status: "exited" },
  ] });
  await assert.rejects(V.destroyInstance(1), /не наша система/);
  assert.deepEqual(await V.sweep(), { destroyed: [2], failed: [] }); // 4 has only just gone down
  assert.deepEqual((await V.sweep(Math.floor(Date.now() / 1000) + 200)).destroyed, [4]);
  assert.deepEqual(read().instances.map((i) => i.id), [1, 3]);
  assert.equal(readFileSync(join(tmp, "home", "vast", "logs", "4.log"), "utf8").trim(), "boot failed, key ***");
  assert.deepEqual((await V.destroyAll()).destroyed, [3]);
  assert.deepEqual(read().instances.map((i) => i.id), [1]);
});

test("only RTX cards are offered unless switched off", async () => {
  reset({ offers: [{ ...offer, gpu_name: "GTX 1080 Ti" }, { ...offer, id: 9 }] });
  assert.deepEqual((await V.searchOffers()).map((o) => o.id), [9]);
  V.saveSettings({ rtxOnly: false });
  assert.equal((await V.searchOffers()).length, 2);
  V.saveSettings({ rtxOnly: true });
});

const ours = () => [{ id: 900, label: `agsys-${Math.floor(Date.now() / 1000) + 600}-ab`, actual_status: "running", dph_total: 0.1 }];
const render = (out, extra = {}) => R.renderBlender({ instance: 900, blend, frames: "1..2", out: join(tmp, out), connectMinutes: 0, retrySeconds: 0, ...extra });
const destroyedCalls = () => read().calls.filter((c) => c[0] === "destroy").length;

test("render downloads every frame and destroys the instance", async () => {
  reset({ instances: ours() });
  const r = await render("ok");
  assert.equal(r.frames, 2);
  assert.equal(r.device, "OPTIX");
  assert.equal(r.destroyed, true);
  assert.equal(destroyedCalls(), 1);
  assert.match(readFileSync(sshLog, "utf8"), /-F PNG -f 1\.\.2/);
});

test("a failed or incomplete render still destroys; a bad argument touches nothing", async () => {
  reset({ instances: ours() });
  await assert.rejects(render("bad", { frames: "1; rm" }), /frames/);
  await assert.rejects(R.renderBlender({ instance: 900, blend: join(tmp, "none.blend"), frames: "1", out: join(tmp, "x") }), /не знайдено/);
  assert.equal(destroyedCalls(), 0);
  process.env.FAKE_FAIL = "blender -b";
  await assert.rejects(render("fail"), /рендер[\s\S]*знищено/);
  delete process.env.FAKE_FAIL;
  assert.equal(destroyedCalls(), 1);
  reset({ instances: ours() });
  await assert.rejects(render("partial", { frames: "1..3" }), /бракує: 3[\s\S]*знищено/);
  assert.equal(destroyedCalls(), 1);
  reset({ instances: ours() });
  assert.equal((await render("kept", { keep: true })).destroyed, false);
  assert.equal(destroyedCalls(), 0);
});

test("long renders come back in chunks; resume renders only what is missing", async () => {
  assert.equal(R.frameSpec([1, 2, 3, 7, 9, 10]), "1..3,7,9..10");
  reset({ instances: ours() });
  process.env.FAKE_FRAMES = "1";
  await assert.rejects(render("long", { chunk: 1 }), /Готових кадрів у папці: 1 з 2/);
  delete process.env.FAKE_FRAMES;
  reset({ instances: ours() });
  writeFileSync(sshLog, "");
  await assert.rejects(render("long"), /--resume/);
  const r = await render("long", { resume: true });
  assert.equal(r.frames, 1);
  assert.match(readFileSync(sshLog, "utf8"), /-f 2\n/);
});

test("the scripts run on the instance are valid bash", (t) => {
  for (const script of [V.selfDestructScript(123), R.setupScript(), O.setupScript("hf.co/owner/repo:Q4_K_M")]) {
    const r = spawnSync("bash", ["-n"], { input: script, encoding: "utf8" });
    if (r.error) return t.skip("bash is not available");
    assert.equal(r.status, 0, r.stderr);
  }
});

test("input that could reach the command line is validated", async () => {
  reset();
  await assert.rejects(V.createRequest({ offer: "5; rm", image: "a" }), /offer/);
  await assert.rejects(V.createRequest({ offer: 5, image: "--onstart-cmd" }), /image/);
  assert.throws(() => V.saveSettings({ maxMinutes: 100000 }), /maxMinutes/);
  assert.throws(() => V.selfDestructScript("1; rm -rf /"), /deadline/);
});

test("ollama-up sets up the model, opens a tunnel and leaves the instance running", async () => {
  reset({ instances: ours() });
  writeFileSync(sshLog, "");
  const r = await O.ollamaUp({ instance: 900, model: "hf.co/owner/repo:Q4_K_M", connectMinutes: 0, retrySeconds: 0 });
  assert.equal(r.processor, "100% GPU");
  assert.equal(r.endpoint, "http://127.0.0.1:11435");
  assert.equal(destroyedCalls(), 0);
  for (let i = 0; i < 50 && !/11435:127\.0\.0\.1:11434/.test(readFileSync(sshLog, "utf8")); i++) await new Promise((ok) => setTimeout(ok, 100)); // the tunnel process is detached
  assert.match(readFileSync(sshLog, "utf8"), /127\.0\.0\.1:11435:127\.0\.0\.1:11434/);
  O.closeTunnel();
});

test("a failed ollama-up destroys the instance; a bad model touches nothing", async () => {
  reset({ instances: ours() });
  process.env.FAKE_FAIL = "setup.sh";
  try { await assert.rejects(O.ollamaUp({ instance: 900, connectMinutes: 0, retrySeconds: 0 }), /знищено/); } finally { delete process.env.FAKE_FAIL; }
  assert.equal(destroyedCalls(), 1);
  reset({ instances: ours() });
  await assert.rejects(O.ollamaUp({ instance: 900, model: "x; rm -rf /" }), /model/);
  await assert.rejects(O.ollamaUp({ instance: 900, context: "64k" }), /context/);
  assert.match(O.setupScript("qwen3.8:27b", 65536), /OLLAMA_CONTEXT_LENGTH=65536/);
  assert.equal(destroyedCalls(), 0);
});

test("ollama-down destroys the named instance; --min-vram only raises the search minimum", async () => {
  reset({ instances: ours() });
  const r = await O.ollamaDown({ instance: 900 });
  assert.deepEqual(r.destroyed, [900]);
  reset({ offers: [offer, { ...offer, id: 6, gpu_name: "RTX 4090", gpu_ram: 24576 }] });
  const offers = await V.searchOffers({ minGpuRamGb: 24 });
  assert.match(read().calls.at(-1).join(" "), /gpu_ram>=24 /);
  assert.ok(offers.length >= 1);
});

test("offers can be filtered by traffic price and download speed; unknown values are dropped", async () => {
  V.saveSettings({ maxPricePerHour: 0.2 });
  reset({ offers: [
    { ...offer, id: 1, inet_down: 900, inet_down_cost: 0.003 },
    { ...offer, id: 2, inet_down: 900, inet_down_cost: 0.05 },
    { ...offer, id: 3, inet_down: 100, inet_down_cost: 0.003 },
    { ...offer, id: 4 },
  ] });
  assert.equal((await V.searchOffers()).length, 4);
  const ids = async (o) => (await V.searchOffers(o)).map((x) => x.id);
  assert.deepEqual(await ids({ maxTrafficCostPerGb: 0.01 }), [1, 3]);
  assert.deepEqual(await ids({ minDownMbps: 500 }), [1, 2]);
  assert.deepEqual(await ids({ maxTrafficCostPerGb: 0.01, minDownMbps: 500 }), [1]);
});
