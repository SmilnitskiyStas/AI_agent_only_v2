import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const run = (script, input) =>
  spawnSync(process.execPath, [join(ROOT, "hooks/scripts", script)], { input: JSON.stringify(input), encoding: "utf8" });

function tmpProject() {
  const d = mkdtempSync(join(tmpdir(), "hooktest-"));
  execFileSync("git", ["init", "-q"], { cwd: d });
  return d;
}
const cleanup = (d) => rmSync(d, { recursive: true, force: true });

test("compact-snapshot writes state and never blocks", () => {
  const d = tmpProject();
  mkdirSync(join(d, ".claude/tasks"), { recursive: true });
  writeFileSync(join(d, ".claude/tasks/current.md"), "TASK-042 in_progress\n");
  writeFileSync(join(d, "a.txt"), "x");
  const r = run("compact-snapshot.mjs", { cwd: d, trigger: "auto" });
  assert.equal(r.status, 0);
  const snap = readFileSync(join(d, ".ai/state/session-snapshot.md"), "utf8");
  assert.match(snap, /TASK-042/);
  assert.match(snap, /a\.txt/);
  cleanup(d);
});

test("compact-snapshot is silent with a missing dir or bad input", () => {
  assert.equal(run("compact-snapshot.mjs", { cwd: join(tmpdir(), "does-not-exist-xyz") }).status, 0);
  const bad = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/compact-snapshot.mjs")], { input: "not json", encoding: "utf8" });
  assert.equal(bad.status, 0);
});

test("compact-restore: context for a fresh snapshot, nothing for stale or missing", () => {
  const d = tmpProject();
  assert.equal(run("compact-restore.mjs", { cwd: d }).stdout, "");
  mkdirSync(join(d, ".ai/state"), { recursive: true });
  const f = join(d, ".ai/state/session-snapshot.md");
  writeFileSync(f, "# snap\nbranch: main\n");
  const out = JSON.parse(run("compact-restore.mjs", { cwd: d }).stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(out.hookSpecificOutput.additionalContext, /branch: main/);
  const old = new Date(Date.now() - 7 * 3600 * 1000);
  utimesSync(f, old, old);
  assert.equal(run("compact-restore.mjs", { cwd: d }).stdout, "");
  cleanup(d);
});

test("compact-restore caps its output", () => {
  const d = tmpProject();
  mkdirSync(join(d, ".ai/state"), { recursive: true });
  writeFileSync(join(d, ".ai/state/session-snapshot.md"), "x".repeat(10000));
  const ctx = JSON.parse(run("compact-restore.mjs", { cwd: d }).stdout).hookSpecificOutput.additionalContext;
  assert.ok(ctx.length < 3300);
  cleanup(d);
});

test("path-deny-list blocks a configured path and allows others", () => {
  const d = tmpProject();
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "deny_paths:\n  - .claude/**\n");
  const blocked = run("path-deny-list.mjs", { cwd: d, tool_input: { file_path: join(d, ".claude/agents/x.md") } });
  assert.equal(blocked.status, 2);
  assert.equal(run("path-deny-list.mjs", { cwd: d, tool_input: { file_path: join(d, "src/a.ts") } }).status, 0);
  cleanup(d);
});

test("plugin build has the documented layout and no dangling refs", () => {
  const out = join(tmpdir(), `plugin-${process.pid}`);
  execFileSync(process.execPath, [join(ROOT, "scripts/build-plugin.mjs"), "--out", out, "--profile", "backend-service"], { stdio: "pipe" });
  const manifest = JSON.parse(readFileSync(join(out, ".claude-plugin/plugin.json"), "utf8"));
  assert.equal(manifest.name, "ai-agent-library");
  assert.ok(existsSync(join(out, "agents/backend-developer.md")));
  assert.ok(!existsSync(join(out, "agents/copywriter.md")), "profile must exclude marketing roles");
  const hooks = JSON.parse(readFileSync(join(out, "hooks/hooks.json"), "utf8")).hooks;
  assert.ok(hooks.PreCompact && hooks.SessionStart && hooks.PreToolUse);
  const agent = readFileSync(join(out, "agents/backend-developer.md"), "utf8");
  assert.match(agent, /\$\{CLAUDE_PLUGIN_ROOT\}\/workflow\//);
  assert.doesNotMatch(agent, /^skills:/m, "plugin build must not preload namespaced skills");
  for (const m of agent.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/(workflow|templates|schemas)\/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:md|json))/g)) {
    assert.ok(existsSync(join(out, m[1], m[2])), `dangling ref ${m[0]}`);
  }
  cleanup(out);
});
