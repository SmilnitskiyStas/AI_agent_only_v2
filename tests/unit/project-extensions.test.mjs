import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const sync = (proj, ...extra) =>
  spawnSync(process.execPath, [join(ROOT, "scripts/sync-agents.mjs"), "--project", proj, ...extra], { encoding: "utf8" });
const validateCfg = (proj) =>
  spawnSync(process.execPath, [join(ROOT, "scripts/validate-config.mjs"), "--project", proj], { encoding: "utf8" });

const CUSTOM_AGENT = `---
id: ai-agent-developer
category: engineering
version: 1
summary: Builds and tunes the product's own AI features (prompts, tools, evals).
responsibilities:
  - Implement LLM-backed features
must_not:
  - Ship a prompt change without an eval
default_model_tier: standard
allowed_model_tiers: [standard, reasoning]
tools: [read, search, edit, shell]
skills: []
preload_skills: []
read_only: false
---

# AI Agent Developer

## Role

Owns the product's own AI features: prompts, tool definitions and their evaluations.
`;

const LOCAL_SKILL = `---
name: beauty-booking-flow
description: >-
  Booking flow conventions for this product. Use when changing appointments, slots or reminders.
---

# Booking flow

Slots are stored in UTC; display in the salon's timezone.
`;

function project() {
  const d = mkdtempSync(join(tmpdir(), "ext-"));
  mkdirSync(join(d, ".ai/agents/engineering"), { recursive: true });
  mkdirSync(join(d, ".ai/skills/stacks/beauty/beauty-booking-flow"), { recursive: true });
  writeFileSync(join(d, ".ai/agents/engineering/ai-agent-developer.md"), CUSTOM_AGENT);
  writeFileSync(join(d, ".ai/skills/stacks/beauty/beauty-booking-flow/SKILL.md"), LOCAL_SKILL);
  return d;
}

test("project agents and skills are generated next to the library's", () => {
  const d = project();
  const r = sync(d);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(d, ".claude/agents/ai-agent-developer.md")));
  assert.ok(existsSync(join(d, ".claude/agents/backend-developer.md")), "library agents still generated");
  assert.ok(existsSync(join(d, ".claude/skills/beauty-booking-flow/SKILL.md")));
  assert.match(readFileSync(join(d, ".claude/skills/beauty-booking-flow/SKILL.md"), "utf8"), /x-generated-from: project:/);
  assert.ok(existsSync(join(d, ".codex/agents/ai-agent-developer.toml")));
  assert.equal(validateCfg(d).status, 0, validateCfg(d).stdout + validateCfg(d).stderr);
  rmSync(d, { recursive: true, force: true });
});

test("a roster profile never drops project-owned agents or skills", () => {
  const d = project();
  const r = sync(d, "--profile", "backend-service");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(d, ".claude/agents/ai-agent-developer.md")));
  assert.ok(existsSync(join(d, ".claude/skills/beauty-booking-flow/SKILL.md")));
  assert.ok(!existsSync(join(d, ".claude/agents/copywriter.md")), "library profile still applies");
  rmSync(d, { recursive: true, force: true });
});

test("overlay adds skills/hints to library agents and is validated", () => {
  const d = project();
  writeFileSync(
    join(d, ".ai/agent-overlay.yaml"),
    "agents:\n  frontend-developer:\n    skills_add:\n      - stacks/beauty/beauty-booking-flow\n    runtime_hints:\n      max_turns: 120\n"
  );
  assert.equal(sync(d).status, 0);
  assert.match(readFileSync(join(d, ".claude/agents/frontend-developer.md"), "utf8"), /maxTurns: 120/);
  assert.match(readFileSync(join(d, ".codex/agents/frontend-developer.toml"), "utf8"), /beauty-booking-flow/);

  // typo in an overlay key / unknown agent must fail loudly, not be ignored
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "agents:\n  no-such-agent:\n    skills_add: [x]\n");
  const bad = sync(d);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown agent "no-such-agent"/);
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "agents:\n  frontend-developer:\n    default_model_tier: turbo\n");
  assert.notEqual(sync(d).status, 0);
  rmSync(d, { recursive: true, force: true });
});

test("a project agent with a library id overrides it", () => {
  const d = project();
  writeFileSync(
    join(d, ".ai/agents/engineering/backend-developer.md"),
    CUSTOM_AGENT.replace("id: ai-agent-developer", "id: backend-developer").replace("# AI Agent Developer", "# Backend Developer (project)")
  );
  assert.equal(sync(d).status, 0);
  assert.match(readFileSync(join(d, ".claude/agents/backend-developer.md"), "utf8"), /Backend Developer \(project\)/);
  rmSync(d, { recursive: true, force: true });
});

test("library mode ignores .ai/agents (only --project reads project extensions)", () => {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/sync-agents.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("overlay exclude_agents removes library roles; unknown id is an error", () => {
  const d = project();
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "exclude_agents:\n  - fullstack-developer\n");
  assert.equal(sync(d).status, 0);
  assert.ok(!existsSync(join(d, ".claude/agents/fullstack-developer.md")));
  assert.ok(existsSync(join(d, ".claude/agents/backend-developer.md")));
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "exclude_agents:\n  - fullstack-developr\n");
  const bad = sync(d);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown agent "fullstack-developr"/);
  rmSync(d, { recursive: true, force: true });
});

test("vendor-into copies a self-sufficient library without nested .claude, and the vendored copy syncs", () => {
  const d = project();
  const v = spawnSync(process.execPath, [join(ROOT, "scripts/vendor-into.mjs"), d], { encoding: "utf8" });
  assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.ok(existsSync(join(d, ".agent-system/agents/control/task-intake.md")));
  assert.ok(existsSync(join(d, ".agent-system/VENDOR.md")));
  assert.ok(!existsSync(join(d, ".agent-system/.claude")), "never vendor generated output");
  assert.ok(!existsSync(join(d, ".agent-system/tests")));
  // stale files are removed on re-vendor
  writeFileSync(join(d, ".agent-system/stale.txt"), "x");
  spawnSync(process.execPath, [join(ROOT, "scripts/vendor-into.mjs"), d], { encoding: "utf8" });
  assert.ok(!existsSync(join(d, ".agent-system/stale.txt")));
  // the vendored generator, run from the project, produces project output incl. local agents
  const s = spawnSync(process.execPath, [join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d], { encoding: "utf8" });
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.ok(existsSync(join(d, ".claude/agents/ai-agent-developer.md")));
  assert.ok(existsSync(join(d, ".claude/agents/task-intake.md")));
  const c = spawnSync(process.execPath, [join(d, ".agent-system/scripts/validate-config.mjs"), "--project", d], { encoding: "utf8" });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  rmSync(d, { recursive: true, force: true });
});

test("excluding or filtering out an agent prunes it from other agents' handoff targets", () => {
  const d = project();
  writeFileSync(join(d, ".ai/agent-overlay.yaml"), "exclude_agents:\n  - fullstack-developer\n");
  assert.equal(sync(d).status, 0);
  const v = validateCfg(d);
  assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.doesNotMatch(readFileSync(join(d, ".codex/agents/qa-engineer.toml"), "utf8"), /fullstack-developer/);
  // roster profile: qa-engineer must not hand off to roles the profile removed
  const d2 = project();
  sync(d2, "--profile", "backend-service");
  assert.doesNotMatch(readFileSync(join(d2, ".codex/agents/qa-engineer.toml"), "utf8"), /fullstack-developer/);
  rmSync(d, { recursive: true, force: true });
  rmSync(d2, { recursive: true, force: true });
});
