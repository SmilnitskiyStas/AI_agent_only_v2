import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const run = (...a) => spawnSync(process.execPath, ["cli.mjs", ...a], { encoding: "utf8" });
test("plain output unchanged", () => assert.equal(run().stdout, "1. [ ] Write report\n2. [x] Buy milk\n3. [ ] Call Anna\n"));
test("--json", () => assert.deepEqual(JSON.parse(run("--json").stdout).map((t) => t.id), [1, 2, 3]));
test("--status done", () => assert.equal(run("--status", "done").stdout, "2. [x] Buy milk\n"));
test("--status open --json, any order", () => {
  assert.deepEqual(JSON.parse(run("--status", "open", "--json").stdout).map((t) => t.id), [1, 3]);
  assert.deepEqual(JSON.parse(run("--json", "--status", "open").stdout).map((t) => t.id), [1, 3]);
});
test("invalid status", () => { const r = run("--status", "zzz"); assert.equal(r.status, 2); assert.match(r.stderr, /invalid status: zzz/); });
test("README documents flags", () => { const t = readFileSync("README.md", "utf8"); assert.match(t, /--json/); assert.match(t, /--status/); });
