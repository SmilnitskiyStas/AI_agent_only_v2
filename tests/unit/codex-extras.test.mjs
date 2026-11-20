import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildHooksJson, codexSkillText, CLAUDE_ONLY_SKILLS } from "../../adapters/codex/generate-extras.mjs";
import { loadHookDefs } from "../../scripts/lib/core.mjs";
import { listSharedSkills } from "../../adapters/claude/generate-skills.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const node = (args, opts = {}) => spawnSync(process.execPath, args, { encoding: "utf8", ...opts });

test("hooks.available.json holds only hooks verified on Codex, with Codex-valid matchers", () => {
  const { defs } = loadHookDefs();
  const h = buildHooksJson(defs).hooks;
  assert.deepEqual(Object.keys(h).sort(), ["PreToolUse", "SessionStart", "Stop"]);
  assert.equal(h.SessionStart[0].matcher, "startup|resume", "Codex SessionStart matches startup|resume only");
  assert.equal(h.PreToolUse[0].matcher, "Bash");
  assert.equal(h.Stop[0].matcher, undefined, "Codex ignores matchers for Stop");
  const cmds = JSON.stringify(h);
  for (const unsupported of ["compact-snapshot", "compact-restore", "agent-run-log", "path-deny-list"]) assert.ok(!cmds.includes(unsupported), unsupported);
  assert.ok(cmds.includes("node .codex/hooks/session-context.mjs"));
  // generated, inert until the explicit opt-in
  assert.ok(existsSync(join(ROOT, ".codex/hooks.available.json")));
  assert.ok(!existsSync(join(ROOT, ".codex/hooks.json")), "sync must never wire hooks by itself");
});

test("Codex skills: Claude-only ones are left out, Claude-only frontmatter is stripped, script paths point at .codex", () => {
  const slugs = new Set(listSharedSkills().map((s) => s.slug));
  for (const s of CLAUDE_ONLY_SKILLS) {
    assert.ok(slugs.has(s), `${s} exists`);
    assert.ok(!existsSync(join(ROOT, ".agents/skills", s)), `${s} must not be generated for Codex`);
  }
  const mb = readFileSync(join(ROOT, ".agents/skills/memory-bank/SKILL.md"), "utf8");
  assert.doesNotMatch(mb, /allowed-tools|disable-model-invocation|argument-hint/);
  assert.match(mb, /node \.codex\/hooks\/lib\/memory-bank\.mjs init/);
  assert.doesNotMatch(mb, /\.claude\/hooks/);
  assert.match(mb, /^name: memory-bank/m);
  assert.ok(existsSync(join(ROOT, ".codex/hooks/lib/memory-bank.mjs")));
  const stats = listSharedSkills().find((s) => s.slug === "agent-stats");
  assert.doesNotMatch(codexSkillText(stats), /disable-model-invocation/);
});

test("block(): Claude gets stderr + exit 2, Codex (turn_id in the input) gets a JSON deny and exit 0", () => {
  const d = mkdtempSync(join(tmpdir(), "cxb-"));
  mkdirSync(join(d, ".ai"), { recursive: true });
  const gate = join(ROOT, "hooks/scripts/dependency-gate.mjs");
  const base = { cwd: d, tool_name: "Bash", tool_input: { command: "npm install left-pad" } };
  const claude = node([gate], { input: JSON.stringify({ ...base, hook_event_name: "PreToolUse" }) });
  assert.equal(claude.status, 2);
  assert.match(claude.stderr, /left-pad/);
  const codex = node([gate], { input: JSON.stringify({ ...base, hook_event_name: "PreToolUse", turn_id: "t1", model: "gpt-6.2-sol" }) });
  assert.equal(codex.status, 0);
  const out = JSON.parse(codex.stdout);
  assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
  assert.equal(out.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /left-pad/);
  rmSync(d, { recursive: true, force: true });
});

test("apply-hook-settings --codex writes .codex/hooks.json only on --apply and only the chosen hooks", () => {
  const d = mkdtempSync(join(tmpdir(), "cxa-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d]).status, 0);
  assert.ok(existsSync(join(d, ".codex/hooks.available.json")));
  assert.ok(!existsSync(join(d, ".codex/hooks.json")));
  const apply = (...a) => node([join(d, ".agent-system/scripts/apply-hook-settings.mjs"), "--codex", "--project", d, ...a]);
  assert.match(apply("--only", "session-context").stdout, /dry run/);
  assert.ok(!existsSync(join(d, ".codex/hooks.json")));
  assert.equal(apply("--apply", "--only", "session-context").status, 0);
  const h = JSON.parse(readFileSync(join(d, ".codex/hooks.json"), "utf8")).hooks;
  assert.deepEqual(Object.keys(h), ["SessionStart"]);
  assert.notEqual(apply("--only", "agent-run-log").status, 0, "a hook Codex cannot run is unknown to the Codex fragment");
  assert.notEqual(apply("--local", "--apply").status, 0);
  // the vendored sync is clean and the session-context hook reads the Codex stamp
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, "--check"]).status, 0);
  const ver = JSON.parse(readFileSync(join(d, ".codex/agent-system.json"), "utf8")).agent_system;
  rmSync(join(d, ".claude"), { recursive: true, force: true });
  const r = node([join(d, ".codex/hooks/session-context.mjs")], { input: JSON.stringify({ cwd: d }), env: { ...process.env, AGENT_SYSTEM_UPDATE_CHECK: "off" } });
  assert.equal(JSON.parse(r.stdout).systemMessage, `agent-system v${ver}`);
  rmSync(d, { recursive: true, force: true });
});
