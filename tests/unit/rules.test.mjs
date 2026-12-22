import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ruleText, loadAgents } from "../../scripts/lib/core.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const IMPLEMENTERS = ["backend-developer", "frontend-developer", "database-engineer", "mobile-developer", "fullstack-developer"];
const node = (args) => spawnSync(process.execPath, args, { encoding: "utf8" });

test("minimal-change is injected into the implementers only, in both runtimes", () => {
  const rule = ruleText("minimal-change");
  assert.match(rule, /^## Rule: minimal change/);
  const { agents } = loadAgents();
  const withRule = agents.filter((a) => (a.data.include_rules || []).includes("minimal-change")).map((a) => a.data.id).sort();
  assert.deepEqual(withRule, [...IMPLEMENTERS].sort());
  for (const id of IMPLEMENTERS) {
    assert.ok(readFileSync(join(ROOT, `.claude/agents/${id}.md`), "utf8").includes("## Rule: minimal change"), `claude ${id}`);
    assert.ok(readFileSync(join(ROOT, `.codex/agents/${id}.toml`), "utf8").includes("Rule: minimal change"), `codex ${id}`);
  }
  for (const id of ["qa-engineer", "security-reviewer", "project-architect", "documentation-writer"]) {
    assert.ok(!readFileSync(join(ROOT, `.claude/agents/${id}.md`), "utf8").includes("minimal change"), `${id} must not get the rule`);
  }
});

test("the rule keeps its safety exclusions and stays short (it is paid for on every spawn)", () => {
  const rule = ruleText("minimal-change");
  for (const must of ["validation", "security", "accessibility", "required tests", "human gates", "contract/ADR"]) assert.ok(rule.includes(must), must);
  assert.ok(rule.length < 2600, `rule is ${rule.length} chars — keep it compact`);
  assert.doesNotMatch(rule, /<!--/);
});

test("an unknown rule fails validation loudly; a project overlay can turn the rule off", () => {
  assert.throws(() => ruleText("no-such-rule"), /unknown rule/);
  const d = mkdtempSync(join(tmpdir(), "rules-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  const sync = (...a) => node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, ...a]);
  assert.equal(sync().status, 0);
  assert.ok(readFileSync(join(d, ".claude/agents/backend-developer.md"), "utf8").includes("Rule: minimal change"));
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "agents:\n  backend-developer:\n    include_rules: []\n");
  assert.equal(sync().status, 0);
  assert.ok(!readFileSync(join(d, ".claude/agents/backend-developer.md"), "utf8").includes("minimal change"));
  assert.ok(readFileSync(join(d, ".claude/agents/frontend-developer.md"), "utf8").includes("Rule: minimal change"), "other agents keep it");
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "agents:\n  backend-developer:\n    include_rules: [typo-rule]\n");
  const bad = node([join(d, ".agent-system/scripts/validate-config.mjs"), "--project", d]);
  assert.notEqual(bad.status, 0);
  rmSync(d, { recursive: true, force: true });
});

test("runtime_hints.effort overrides the tier effort in both runtimes; other agents keep the tier default", () => {
  const rd = (f) => readFileSync(join(ROOT, f), "utf8");
  assert.match(rd(".claude/agents/project-architect.md"), /^effort: medium$/m);
  assert.match(rd(".codex/agents/project-architect.toml"), /model_reasoning_effort = "medium"/);
  assert.match(rd(".claude/agents/security-reviewer.md"), /^effort: high$/m);
});

test("claude model map: aliases per tier, frontier effort is high", () => {
  const mm = readFileSync(join(ROOT, "adapters/claude/model-map.yaml"), "utf8");
  assert.match(mm, /frontier: fable/);
  assert.match(mm, /frontier: high/);
});

test("model-budget: frontier is not xhigh on Codex, and the AGENTS.md block is synced between markers", () => {
  const mm = readFileSync(join(ROOT, "adapters/codex/model-map.yaml"), "utf8");
  assert.match(mm, /frontier: medium/);
  const rule = ruleText("model-budget");
  for (const must of ["astra", "ONE step at a time", "never self-chosen", "one `astra` agent"]) assert.ok(rule.includes(must), must);
  const d = mkdtempSync(join(tmpdir(), "mb-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  writeFileSync(join(d, "AGENTS.md"), "# X\n<!-- model-budget:start -->\nold\n<!-- model-budget:end -->\n");
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, "--target", "codex"]).status, 0);
  const md = readFileSync(join(d, "AGENTS.md"), "utf8");
  assert.ok(md.includes("## Rule: model budget") && !md.includes("\nold\n"));
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, "--target", "codex", "--check"]).status, 0);
  rmSync(d, { recursive: true, force: true });
});

test("CRLF checkouts (Windows autocrlf): a project skill with CRLF syncs, and --check stays clean", () => {
  const d = mkdtempSync(join(tmpdir(), "crlf-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  mkdirSync(join(d, ".ai/skills/stacks/x/demo"), { recursive: true });
  writeFileSync(join(d, ".ai/skills/stacks/x/demo/SKILL.md"), "---\r\nname: demo\r\ndescription: Demo skill.\r\n---\r\n# Demo\r\n");
  const sync = (...a) => node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, ...a]);
  assert.equal(sync().status, 0, "sync must not choke on CRLF frontmatter");
  assert.match(readFileSync(join(d, ".claude/skills/demo/SKILL.md"), "utf8"), /^name: demo$/m);
  // simulate git converting generated files to CRLF on checkout
  const f = join(d, ".claude/skills/demo/SKILL.md");
  writeFileSync(f, readFileSync(f, "utf8").replace(/\n/g, "\r\n"));
  assert.equal(sync("--check").status, 0, "CRLF generated files are not drift");
  rmSync(d, { recursive: true, force: true });
});

test("start-protocol: injected by the session-context hook and synced into CLAUDE.md / AGENTS.md blocks", () => {
  const rule = ruleText("start-protocol");
  for (const must of ["activeContext.md", "task-intake", "qa-engineer", "model-budget", "do not ask"]) assert.ok(rule.toLowerCase().includes(must.toLowerCase()), must);
  assert.ok(rule.length < 1600, `rule is ${rule.length} chars — it is injected at every session start`);
  const hook = spawnSync(process.execPath, [join(ROOT, "hooks/scripts/session-context.mjs")], { input: JSON.stringify({ cwd: ROOT }), encoding: "utf8" });
  assert.match(JSON.parse(hook.stdout).hookSpecificOutput.additionalContext, /Rule: start protocol/);
  const d = mkdtempSync(join(tmpdir(), "sp-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  const blocks = "<!-- start-protocol:start -->\nold\n<!-- start-protocol:end -->\n";
  writeFileSync(join(d, "AGENTS.md"), `# X\n${blocks}`);
  writeFileSync(join(d, "CLAUDE.md"), `# X\r\n${blocks.replace(/\n/g, "\r\n")}`);
  const sync = (...a) => node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d, ...a]);
  assert.equal(sync().status, 0);
  for (const f of ["AGENTS.md", "CLAUDE.md"]) {
    const md = readFileSync(join(d, f), "utf8");
    assert.ok(md.includes("## Rule: start protocol") && !/^old\s*$/m.test(md), f);
  }
  assert.equal(sync("--check").status, 0);
  // off switch
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "start_protocol: off\n");
  const off = spawnSync(process.execPath, [join(d, ".agent-system/hooks/scripts/session-context.mjs")], { input: JSON.stringify({ cwd: d }), encoding: "utf8" });
  assert.ok(!off.stdout.includes("start protocol"));
  rmSync(d, { recursive: true, force: true });
});

test("start-protocol-codex: short economy variant for AGENTS.md and the Codex hook", () => {
  const rule = ruleText("start-protocol-codex");
  for (const must of ["## Rule: start protocol", "activeContext.md", "lessons.md", "qa-engineer", "model-budget", "do not ask", "economy"]) assert.ok(rule.toLowerCase().includes(must.toLowerCase()), must);
  assert.ok(rule.length < 1600, `rule is ${rule.length} chars`);
  const d = mkdtempSync(join(tmpdir(), "spc-"));
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  const blocks = "<!-- start-protocol:start -->\nold\n<!-- start-protocol:end -->\n";
  writeFileSync(join(d, "AGENTS.md"), blocks);
  writeFileSync(join(d, "CLAUDE.md"), blocks);
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d]).status, 0);
  assert.match(readFileSync(join(d, "AGENTS.md"), "utf8"), /economy mode/);
  assert.doesNotMatch(readFileSync(join(d, "CLAUDE.md"), "utf8"), /economy mode/);
  const hook = spawnSync(process.execPath, [join(d, ".codex/hooks/session-context.mjs")], { input: JSON.stringify({ cwd: d }), encoding: "utf8" });
  assert.match(JSON.parse(hook.stdout).hookSpecificOutput.additionalContext, /economy mode/);
});
