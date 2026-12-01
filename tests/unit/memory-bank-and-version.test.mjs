import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const node = (script, args = [], opts = {}) =>
  spawnSync(process.execPath, [join(ROOT, script), ...args], { encoding: "utf8", ...opts });
const mb = (cwd, ...args) => node("hooks/scripts/lib/memory-bank.mjs", [...args, "--cwd", cwd]);
const tmp = () => mkdtempSync(join(tmpdir(), "mb-"));
const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();

test("VERSION is semver, documented in the changelog, and stamped into generated output", () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.ok(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8").split("\n").some((l) => l.trim() === `## ${VERSION}`));
  for (const [dir, rt] of [[".claude", "claude"], [".codex", "codex"]]) {
    const stamp = JSON.parse(readFileSync(join(ROOT, dir, "agent-system.json"), "utf8"));
    assert.deepEqual(stamp, { agent_system: VERSION, runtime: rt });
  }
});

test("a project sync stamps the version and vendor-into records version + commit", () => {
  const d = tmp();
  assert.equal(node("scripts/vendor-into.mjs", [d]).status, 0);
  const vj = JSON.parse(readFileSync(join(d, ".agent-system/.vendor.json"), "utf8"));
  assert.equal(vj.version, VERSION);
  assert.match(readFileSync(join(d, ".agent-system/VENDOR.md"), "utf8"), new RegExp(`Version: \\*\\*${VERSION.replace(/\./g, "\\.")}\\*\\*`));
  const s = spawnSync(process.execPath, [join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d], { encoding: "utf8" });
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.equal(JSON.parse(readFileSync(join(d, ".claude/agent-system.json"), "utf8")).agent_system, VERSION);
  // version.mjs from the vendored copy reports the vendored version and agrees with the stamp
  const v = spawnSync(process.execPath, [join(d, ".agent-system/scripts/version.mjs"), "--project", d], { encoding: "utf8" });
  assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.match(v.stdout, new RegExp(`agent-system ${VERSION.replace(/\./g, "\\.")}.*vendored`));
  assert.match(v.stdout, /generated claude: .* ✓/);
  // a stale stamp is reported and --check flags it
  writeFileSync(join(d, ".claude/agent-system.json"), JSON.stringify({ agent_system: "1.0.0", runtime: "claude" }) + "\n");
  assert.notEqual(spawnSync(process.execPath, [join(d, ".agent-system/scripts/version.mjs"), "--project", d], { encoding: "utf8" }).status, 0);
  assert.equal(spawnSync(process.execPath, [join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, "--check"], { encoding: "utf8" }).status, 1);
  rmSync(d, { recursive: true, force: true });
});

test("memory-bank init creates only missing files and never overwrites", () => {
  const d = tmp();
  const r = mb(d, "init");
  assert.equal(r.status, 0, r.stderr);
  for (const f of ["activeContext.md", "inbox.md", "progress.md"]) assert.ok(existsSync(join(d, ".ai/memory", f)), f);
  writeFileSync(join(d, ".ai/memory/inbox.md"), "# Inbox\n- my idea\n");
  const again = mb(d, "init");
  assert.match(again.stdout, /nothing to create/);
  assert.match(readFileSync(join(d, ".ai/memory/inbox.md"), "utf8"), /my idea/);
  // existing long-term memory is untouched
  mkdirSync(join(d, ".ai/memory/architecture-decisions"), { recursive: true });
  writeFileSync(join(d, ".ai/memory/known-issues.md"), "# KI\n");
  mb(d, "init");
  assert.equal(readFileSync(join(d, ".ai/memory/known-issues.md"), "utf8"), "# KI\n");
  rmSync(d, { recursive: true, force: true });
});

test("status reports counts; an empty template is not 'active'", () => {
  const d = tmp();
  mb(d, "init");
  assert.match(mb(d, "status").stdout, /empty — nothing recorded yet/);
  const f = join(d, ".ai/memory/activeContext.md");
  writeFileSync(f, "# Active context\n\n## Current focus\nBooking flow\n\n## Next action\nWrite slot tests\n");
  writeFileSync(join(d, ".ai/memory/inbox.md"), "# Inbox\n- a\n- b\n");
  writeFileSync(join(d, ".ai/memory/progress.md"), "# Progress\n- 2026-11-19 — slots done — TASK-7\n");
  const s = mb(d, "status").stdout;
  assert.match(s, /Booking flow/);
  assert.match(s, /inbox: 2 item/);
  assert.match(s, /2026-11-19 — slots done/);
  rmSync(d, { recursive: true, force: true });
});

test("archive moves the active context away, resets it, and refuses an empty one", () => {
  const d = tmp();
  mb(d, "init");
  assert.notEqual(mb(d, "archive", "x").status, 0, "empty template cannot be archived");
  writeFileSync(join(d, ".ai/memory/activeContext.md"), "# Active context\n\n## Current focus\nPhase 1\n");
  assert.notEqual(mb(d, "archive").status, 0, "slug required");
  const r = mb(d, "archive", "Phase 1 / booking");
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(join(d, ".ai/memory/archive"));
  assert.equal(files.length, 1);
  assert.match(files[0], /^\d{4}-\d{2}-\d{2}-phase-1-booking\.md$/);
  assert.match(readFileSync(join(d, ".ai/memory/archive", files[0]), "utf8"), /Phase 1/);
  assert.match(readFileSync(join(d, ".ai/memory/activeContext.md"), "utf8"), /memory-bank: unset/);
  rmSync(d, { recursive: true, force: true });
});

test("session-context shows the version to the user and injects only a filled-in active context", () => {
  const d = tmp();
  const run = (input = {}, env = {}) =>
    spawnSync(process.execPath, [join(ROOT, "hooks/scripts/session-context.mjs")], { input: JSON.stringify({ cwd: d, ...input }), encoding: "utf8", env: { ...process.env, AGENT_SYSTEM_UPDATE_CHECK: "off", ...env } });
  assert.match(JSON.parse(run().stdout).hookSpecificOutput.additionalContext, /Rule: start protocol/, "start protocol is injected by default");
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "start_protocol: off\n");
  assert.equal(run().stdout, "", "nothing to say → silent");
  mkdirSync(join(d, ".claude"), { recursive: true });
  writeFileSync(join(d, ".claude/agent-system.json"), JSON.stringify({ agent_system: "9.9.9", runtime: "claude" }));
  let out = JSON.parse(run().stdout);
  assert.equal(out.systemMessage, "agent-system v9.9.9");
  assert.equal(out.hookSpecificOutput, undefined, "no active context → no model context");
  mb(d, "init");
  assert.equal(JSON.parse(run().stdout).hookSpecificOutput, undefined, "empty template is not injected");
  writeFileSync(join(d, ".ai/memory/activeContext.md"), "# Active context\n\n## Next action\nWrite slot tests\n");
  out = JSON.parse(run().stdout);
  assert.match(out.systemMessage, /v9\.9\.9 · memory bank/);
  assert.match(out.hookSpecificOutput.additionalContext, /Write slot tests/);
  assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
  // cap
  writeFileSync(join(d, ".ai/memory/activeContext.md"), "# A\n" + "x".repeat(9000));
  assert.ok(JSON.parse(run().stdout).hookSpecificOutput.additionalContext.length < 2400);
  // off switch
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "session_context: off\n");
  assert.equal(run().stdout, "");
  // plugin manifest wins over the project stamp
  rmSync(join(d, ".ai/hooks.config.yaml"));
  mkdirSync(join(d, "plug/.claude-plugin"), { recursive: true });
  writeFileSync(join(d, "plug/.claude-plugin/plugin.json"), JSON.stringify({ name: "x", version: "3.0.0" }));
  assert.match(JSON.parse(run({}, { CLAUDE_PLUGIN_ROOT: join(d, "plug") }).stdout).systemMessage, /v3\.0\.0 \(plugin\)/);
  assert.equal(run({}, { CLAUDE_PLUGIN_ROOT: "" }).status, 0);
  rmSync(d, { recursive: true, force: true });
});

test("compact-restore re-injects the active context even without a snapshot", () => {
  const d = tmp();
  mb(d, "init");
  const run = () => spawnSync(process.execPath, [join(ROOT, "hooks/scripts/compact-restore.mjs")], { input: JSON.stringify({ cwd: d }), encoding: "utf8" });
  assert.equal(run().stdout, "");
  writeFileSync(join(d, ".ai/memory/activeContext.md"), "# Active context\n## Next action\nShip it\n");
  assert.match(JSON.parse(run().stdout).hookSpecificOutput.additionalContext, /Ship it/);
  rmSync(d, { recursive: true, force: true });
});

test("the memory-bank skill ships with the claude output and references the shipped script", () => {
  const skill = readFileSync(join(ROOT, ".claude/skills/memory-bank/SKILL.md"), "utf8");
  assert.match(skill, /allowed-tools: Bash\(node \.claude\/hooks\/lib\/memory-bank\.mjs \*\)/);
  assert.ok(existsSync(join(ROOT, ".claude/hooks/lib/memory-bank.mjs")));
  // the skill must be model-invocable (natural-language commands), unlike /agent-stats
  assert.doesNotMatch(skill, /disable-model-invocation/);
});
