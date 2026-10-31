import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseFrontmatter } from "../../scripts/lib/yaml.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");

test("agent-stats skill is a user-only, cheap command", () => {
  const { data, body } = parseFrontmatter(readFileSync(join(ROOT, "skills/workflow/agent-stats/SKILL.md"), "utf8"));
  assert.equal(data.name, "agent-stats");
  assert.equal(data["disable-model-invocation"], true, "Claude must not auto-run it");
  // A model override re-caches the whole conversation on another model's cache (measured
  // 694k cache-write tokens for one /agent-stats run) — the command must stay on the session model.
  assert.equal(data.model, undefined);
  assert.equal(data.effort, undefined);
  assert.match(String(data["allowed-tools"]), /Bash\(node \.claude\/hooks\/lib\/report-agent-runs\.mjs/);
  assert.match(body, /report-agent-runs\.mjs \$ARGUMENTS/);
});

test("the generated project copy of the report script exists and runs against a log", () => {
  const script = join(ROOT, ".claude/hooks/lib/report-agent-runs.mjs");
  assert.ok(existsSync(script), "run node scripts/sync-agents.mjs");
  const d = mkdtempSync(join(tmpdir(), "stats-"));
  mkdirSync(join(d, ".ai/logs"), { recursive: true });
  const rec = (agent) => JSON.stringify({ ts: new Date().toISOString(), agent, requests: 2, input: 5, output: 100, cache_read: 900, cache_write: 50, tool_calls: 1, duration_s: 10, models: ["m"] });
  writeFileSync(join(d, ".ai/logs/agent-runs.jsonl"), [rec("a"), rec("a"), rec("b")].join("\n") + "\n");
  const r = spawnSync(process.execPath, [script, "--agent", "a"], { cwd: d, encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /a\s+2\s/);
  assert.doesNotMatch(r.stdout, /\bb\s+1\s/);
  // no log -> not a crash: text mode still reports the main session; --json says how to enable the hook
  const empty = mkdtempSync(join(tmpdir(), "stats-"));
  const e = spawnSync(process.execPath, [script], { cwd: empty, encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: empty } });
  assert.equal(e.status, 0);
  assert.match(e.stdout, /No runs in range/);
  assert.match(e.stdout, /Main session/);
  const ej = spawnSync(process.execPath, [script, "--json"], { cwd: empty, encoding: "utf8" });
  assert.equal(ej.status, 1);
  assert.match(ej.stderr, /No run log/);
  rmSync(d, { recursive: true, force: true });
  rmSync(empty, { recursive: true, force: true });
});

test("report adds a Main session section: per model, current context, switch warning", () => {
  const home = mkdtempSync(join(tmpdir(), "cfg-"));
  const proj = mkdtempSync(join(tmpdir(), "proj-"));
  const dir = join(home, "projects", resolve(proj).replace(/[^A-Za-z0-9]/g, "-"));
  mkdirSync(dir, { recursive: true });
  const call = (id, model, out, cr, cw, ts) =>
    JSON.stringify({ type: "assistant", timestamp: ts, message: { id, model, usage: { input_tokens: 3, output_tokens: out, cache_read_input_tokens: cr, cache_creation_input_tokens: cw } } });
  writeFileSync(
    join(dir, "s1.jsonl"),
    [
      call("m1", "sonnet-a", 5, 0, 0, "2026-10-31T10:00:00Z"), // partial snapshot
      call("m1", "sonnet-a", 400, 1000, 100, "2026-10-31T10:00:01Z"),
      call("m2", "sonnet-b", 50, 900000, 500, "2026-10-31T10:01:00Z"),
    ].join("\n") + "\n"
  );
  const script = join(ROOT, "hooks/scripts/lib/report-agent-runs.mjs");
  const r = spawnSync(process.execPath, [script], { cwd: proj, encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Main session/);
  assert.match(r.stdout, /sonnet-a\s+1\s+400\s/, "last snapshot per id, not the partial one");
  assert.match(r.stdout, /Context carried by the next message: ~900\.5k/);
  assert.match(r.stdout, /Large context/);
  assert.match(r.stdout, /2 models used/);
  // --no-session and --json leave it out
  assert.doesNotMatch(spawnSync(process.execPath, [script, "--no-session", "--file", join(proj, "none.jsonl")], { cwd: proj, encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: home } }).stdout, /Main session/);
  rmSync(home, { recursive: true, force: true });
  rmSync(proj, { recursive: true, force: true });
});

test("agent-run-log skips a stop with no model calls", () => {
  const d = mkdtempSync(join(tmpdir(), "arl0-"));
  const r = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/agent-run-log.mjs")], {
    input: JSON.stringify({ cwd: d, agent_id: "x", agent_transcript_path: join(d, "missing.jsonl") }),
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  assert.ok(!existsSync(join(d, ".ai/logs/agent-runs.jsonl")));
  rmSync(d, { recursive: true, force: true });
});

test("plugin build points the command at the plugin's own script copy", () => {
  const out = join(tmpdir(), `plugin-stats-${process.pid}`);
  execFileSync(process.execPath, [join(ROOT, "scripts/build-plugin.mjs"), "--out", out], { stdio: "pipe" });
  const skill = readFileSync(join(out, "skills/agent-stats/SKILL.md"), "utf8");
  assert.match(skill, /\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/scripts\/lib\/report-agent-runs\.mjs/);
  assert.doesNotMatch(skill, /\.claude\/hooks\/lib/);
  assert.ok(existsSync(join(out, "hooks/scripts/lib/report-agent-runs.mjs")));
  rmSync(out, { recursive: true, force: true });
});
