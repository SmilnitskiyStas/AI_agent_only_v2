// Vast.ai money-safety rules, against a fake `vastai` CLI. Nothing here touches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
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
if (a[0] === "search") out(s.offers);
else if (a[0] === "show") out(s.instances);
else if (a[0] === "create") {
  const label = a[a.indexOf("--label") + 1];
  s.instances.push({ id: 900, label, actual_status: "running", gpu_name: "RTX 3060", dph_total: 0.1 });
  if (s.brokenCreate) { save(); console.log("boom"); } else out({ success: true, new_contract: 900 });
} else if (a[0] === "destroy") { s.instances = s.instances.filter((i) => i.id !== Number(a[2])); out({ success: true }); }
else { save(); console.log("1.12.0"); }
`);

process.env.AGENT_SYSTEM_HOME = join(tmp, "home");
process.env.AGENT_SYSTEM_VASTAI = fake;
const V = await import("../../scripts/lib/vast.mjs");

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

test("an unreadable create answer is reconciled by label, not lost", async () => {
  reset({ brokenCreate: true });
  const done = await V.approveRequest((await request()).id);
  assert.equal(done.instanceId, 900);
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
  assert.deepEqual(await V.sweep(), { destroyed: [2, 4], failed: [] });
  assert.deepEqual(read().instances.map((i) => i.id), [1, 3]);
  assert.deepEqual((await V.destroyAll()).destroyed, [3]);
  assert.deepEqual(read().instances.map((i) => i.id), [1]);
});

test("input that could reach the command line is validated", async () => {
  reset();
  await assert.rejects(V.createRequest({ offer: "5; rm", image: "a" }), /offer/);
  await assert.rejects(V.createRequest({ offer: 5, image: "--onstart-cmd" }), /image/);
  assert.throws(() => V.saveSettings({ maxMinutes: 100000 }), /maxMinutes/);
  assert.throws(() => V.selfDestructScript("1; rm -rf /"), /deadline/);
});
