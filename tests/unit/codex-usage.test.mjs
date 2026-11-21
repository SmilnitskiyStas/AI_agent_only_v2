import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(import.meta.dirname, "..", "..", "hooks/scripts/lib/codex-usage.mjs");
const tok = (i, c, o, r) => ({ input_tokens: i, cached_input_tokens: c, output_tokens: o, reasoning_output_tokens: r });
const line = (ts, type, payload) => JSON.stringify({ timestamp: ts, type, payload });
const rollout = (id, cwd, source, models) => {
  const L = [line("2026-11-20T10:00:00Z", "session_meta", { id, cwd, source })];
  let tot = [0, 0, 0, 0];
  models.forEach(([m, e, i, c, o, r], n) => {
    L.push(line(`2026-11-20T10:0${n}:00Z`, "turn_context", { model: m, effort: e }));
    L.push(line(`2026-11-20T10:0${n}:01Z`, "event_msg", { type: "task_started" }));
    tot = [tot[0] + i, tot[1] + c, tot[2] + o, tot[3] + r];
    L.push(line(`2026-11-20T10:0${n}:30Z`, "event_msg", { type: "token_count", info: { total_token_usage: tok(...tot) } }));
  });
  return L.join("\n");
};

test("codex-usage: per-project, per-agent and per-model usage from rollout deltas", () => {
  const home = mkdtempSync(join(tmpdir(), "cxu-"));
  const dir = join(home, "sessions/2026/11/20");
  mkdirSync(dir, { recursive: true });
  const proj = join(home, "proj");
  writeFileSync(join(dir, "a.jsonl"), rollout("aaaaaaaa", proj, "vscode", [["gpt-6.2-sol", "high", 1000, 900, 100, 40], ["gpt-6.2-sol", "medium", 3000, 2800, 300, 60]]));
  writeFileSync(join(dir, "b.jsonl"), rollout("bbbbbbbb", proj, { subagent: { other: "guardian" } }, [["codex-auto-review", "low", 500, 400, 10, 2]]));
  writeFileSync(join(dir, "c.jsonl"), rollout("cccccccc", join(home, "elsewhere"), "vscode", [["gpt-6.2-sol", "high", 9999, 0, 9999, 0]]));
  const run = (...a) => JSON.parse(spawnSync(process.execPath, [SCRIPT, "--project", proj, "--codex-home", home, "--json", ...a], { encoding: "utf8" }).stdout).rows;
  const byAgent = Object.fromEntries(run().map((r) => [r.key, r]));
  assert.equal(byAgent.main.output, 400);
  assert.equal(byAgent.main.turns, 2);
  assert.equal(byAgent.guardian.output, 10);
  assert.equal(Object.keys(byAgent).length, 2, "other projects are excluded");
  const byModel = Object.fromEntries(run("--by", "model").map((r) => [r.key, r]));
  assert.equal(byModel["gpt-6.2-sol high"].output, 100, "usage is split by the model/effort of the active turn");
  assert.equal(byModel["gpt-6.2-sol medium"].output, 300);
  assert.equal(run("--since", "2026-12-01").length, 0);
  rmSync(home, { recursive: true, force: true });
});

test("codex-usage: a subagent rollout embeds its parent's session_meta — the first one is its identity", () => {
  const home = mkdtempSync(join(tmpdir(), "cxu2-"));
  const dir = join(home, "sessions/2026/11/20");
  mkdirSync(dir, { recursive: true });
  const proj = join(home, "proj");
  const child = { subagent: { thread_spawn: { parent_thread_id: "p", agent_role: "frontend-developer" } } };
  const body = rollout("child001", proj, child, [["gpt-6.2-sol", "medium", 1000, 900, 100, 40]]).split("\n");
  body.splice(1, 0, line("2026-11-20T10:00:00Z", "session_meta", { id: "parent01", cwd: proj, source: "vscode" }));
  writeFileSync(join(dir, "child.jsonl"), body.join("\n"));
  const rows = JSON.parse(spawnSync(process.execPath, [SCRIPT, "--project", proj, "--codex-home", home, "--json"], { encoding: "utf8" }).stdout).rows;
  assert.deepEqual(rows.map((r) => r.key), ["frontend-developer"]);
  rmSync(home, { recursive: true, force: true });
});
