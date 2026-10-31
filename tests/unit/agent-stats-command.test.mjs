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
  // no log -> a clear message, not a crash (the skill appends `|| true`)
  const empty = mkdtempSync(join(tmpdir(), "stats-"));
  const e = spawnSync(process.execPath, [script], { cwd: empty, encoding: "utf8" });
  assert.match(e.stderr, /No run log/);
  rmSync(d, { recursive: true, force: true });
  rmSync(empty, { recursive: true, force: true });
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
