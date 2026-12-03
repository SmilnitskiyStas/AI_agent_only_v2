import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("the strategy-sim overlay from select-genre-pack applies to a gamedev project", () => {
  const skill = readFileSync(join(ROOT, "skills/gamedev/select-genre-pack/SKILL.md"), "utf8");
  const overlay = skill.replace(/\r\n/g, "\n").match(/```yaml\n([\s\S]*?)```/)[1];
  const ids = [...new Set(overlay.match(/stacks\/game-strategy-sim\/[a-z-]+/g))];
  assert.equal(ids.length, 5);
  for (const id of ids) assert.ok(existsSync(join(ROOT, "skills", id, "SKILL.md")), id);

  const proj = mkdtempSync(join(tmpdir(), "gamedev-"));
  const sync = (...a) => spawnSync(process.execPath, [join(ROOT, "scripts/sync-agents.mjs"), "--project", proj, ...a], { encoding: "utf8" });
  try {
    assert.equal(sync("--roles", "gamedev").status, 0);
    const installed = (id) => [".claude", ".agents"].map((d) => existsSync(join(proj, d, "skills", id.split("/").pop(), "SKILL.md")));
    for (const id of ids) assert.deepEqual(installed(id), [false, false], "not installed without the pack: " + id);
    mkdirSync(join(proj, ".ai"), { recursive: true });
    writeFileSync(join(proj, ".ai/agent-overlay.yaml"), overlay);
    const r = sync();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const id of ids) assert.deepEqual(installed(id), [true, true], "installed with the pack: " + id);
  } finally {
    rmSync(proj, { recursive: true, force: true });
  }
});
