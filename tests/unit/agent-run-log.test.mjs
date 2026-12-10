import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { summarizeTranscript } from "../../hooks/scripts/lib/transcript-usage.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");

// One model call = several entries with the same message.id; early snapshots are partial.
function transcript(dir) {
  const e = (id, out, extra = {}, ts = "2026-10-31T10:00:00.000Z", content = []) =>
    JSON.stringify({
      type: "assistant",
      timestamp: ts,
      message: { id, model: "claude-sonnet-5-5", content, usage: { input_tokens: 5, output_tokens: out, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200, output_tokens_details: { thinking_tokens: 30 }, ...extra } },
    });
  const lines = [
    JSON.stringify({ type: "user", timestamp: "2026-10-31T10:00:00.000Z", message: { content: "hi" } }),
    e("m1", 10, {}, "2026-10-31T10:00:01.000Z"), // partial snapshot
    e("m1", 400, {}, "2026-10-31T10:00:02.000Z", [{ type: "tool_use", name: "Read" }]), // final
    e("m2", 50, {}, "2026-10-31T10:01:00.000Z", [{ type: "tool_use", name: "Grep" }, { type: "tool_use", name: "Read" }]),
    "not json",
  ];
  const f = join(dir, "agent-x.jsonl");
  writeFileSync(f, lines.join("\n") + "\n");
  return f;
}

test("summarizeTranscript keeps the LAST usage per message id, counts calls/tools/duration", () => {
  const d = mkdtempSync(join(tmpdir(), "tu-"));
  const s = summarizeTranscript(transcript(d));
  assert.equal(s.requests, 2);
  assert.equal(s.output, 450, "400 (final of m1) + 50, not 10 + 400 + 50");
  assert.equal(s.input, 10);
  assert.equal(s.cache_read, 2000);
  assert.equal(s.cache_write, 400);
  assert.equal(s.thinking, 60);
  assert.equal(s.tool_calls, 3);
  assert.deepEqual(s.models, ["claude-sonnet-5-5"]);
  assert.equal(s.duration_s, 60);
  rmSync(d, { recursive: true, force: true });
});

test("summarizeTranscript is safe on missing/empty input", () => {
  assert.equal(summarizeTranscript(undefined).requests, 0);
  assert.equal(summarizeTranscript(join(tmpdir(), "nope.jsonl")).output, 0);
});

test("agent-run-log hook appends one record per run and never blocks", () => {
  const d = mkdtempSync(join(tmpdir(), "arl-"));
  const tr = transcript(d);
  const run = (input) => spawnSync(process.execPath, [join(ROOT, "hooks/scripts/agent-run-log.mjs")], { input: JSON.stringify(input), encoding: "utf8" });
  assert.equal(run({ cwd: d, session_id: "s", agent_id: "a1", agent_type: "backend-developer", agent_transcript_path: tr, last_assistant_message: "done" }).status, 0);
  assert.equal(run({ cwd: d, session_id: "s", agent_id: "a2", agent_type: "qa-engineer", agent_transcript_path: tr }).status, 0);
  const rows = readFileSync(join(d, ".ai/logs/agent-runs.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => r.agent), ["backend-developer", "qa-engineer"]);
  assert.equal(rows[0].output, 450);
  assert.equal(rows[0].final_message_chars, 4);
  rmSync(d, { recursive: true, force: true });
});

test("agent-run-log can be switched off and survives garbage stdin", () => {
  const d = mkdtempSync(join(tmpdir(), "arl-"));
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "agent_run_log: off\n");
  const r = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/agent-run-log.mjs")], { input: JSON.stringify({ cwd: d, agent_type: "x", agent_transcript_path: transcript(d) }), encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.ok(!existsSync(join(d, ".ai/logs/agent-runs.jsonl")));
  // garbage must neither crash nor write — and must run in a temp cwd, never the real repo
  const g = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/agent-run-log.mjs")], { input: "garbage", encoding: "utf8", cwd: d });
  assert.equal(g.status, 0);
  assert.ok(!existsSync(join(d, ".ai/logs/agent-runs.jsonl")));
  rmSync(d, { recursive: true, force: true });
});

test("report-agent-runs aggregates per agent and honors --agent / --json", () => {
  const d = mkdtempSync(join(tmpdir(), "rep-"));
  const f = join(d, "runs.jsonl");
  const now = new Date().toISOString();
  const rec = (agent, out) => JSON.stringify({ ts: now, agent, requests: 2, input: 10, output: out, cache_read: 1000, cache_write: 100, tool_calls: 3, duration_s: 20, models: ["m"] });
  writeFileSync(f, [rec("a", 100), rec("a", 300), rec("b", 50)].join("\n") + "\n");
  const run = (...a) => spawnSync(process.execPath, [join(ROOT, "scripts/report-agent-runs.mjs"), "--file", f, ...a], { encoding: "utf8" });
  const json = JSON.parse(run("--json").stdout);
  assert.equal(json.find((x) => x.agent === "a").runs, 2);
  assert.equal(json.find((x) => x.agent === "a").output, 400);
  assert.equal(JSON.parse(run("--json", "--agent", "b").stdout).length, 1);
  assert.match(run().stdout, /3 subagent run\(s\)/);
  assert.equal(run("--since", "junk").status === 0, false);
  rmSync(d, { recursive: true, force: true });
});

test("agent-run-log from a worktree writes to the main checkout and keeps the log out of git", () => {
  const root = mkdtempSync(join(tmpdir(), "arl-wt-"));
  const wt = join(root, ".claude", "worktrees", "w1");
  mkdirSync(wt, { recursive: true });
  const transcript = join(root, "t.jsonl");
  writeFileSync(transcript, JSON.stringify({ type: "assistant", message: { id: "m1", model: "x", usage: { input_tokens: 1, output_tokens: 2 }, content: [] } }) + "\n");
  const r = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/agent-run-log.mjs")], { input: JSON.stringify({ cwd: wt, agent_type: "qa-engineer", agent_transcript_path: transcript }), encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.ok(existsSync(join(root, ".ai", "logs", "agent-runs.jsonl")));
  assert.ok(!existsSync(join(wt, ".ai")));
  assert.match(readFileSync(join(root, ".ai", "logs", ".gitignore"), "utf8"), /agent-runs\.jsonl/);
});
