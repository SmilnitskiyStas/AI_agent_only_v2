import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadRoles, resolveRoles, parseRoleIds, parsePresets } from "../../scripts/lib/roles.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const node = (args, env = {}) => spawnSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, ...env } });
const tmp = (p) => mkdtempSync(join(tmpdir(), p));
const sync = (proj, ...a) => node([join(ROOT, "scripts/sync-agents.mjs"), "--project", proj, ...a]);
const agentsIn = (proj, runtime) => readdirSync(join(proj, runtime, "agents")).map((f) => f.replace(/\.(md|toml)$/, "")).sort();

test("loadRoles / resolveRoles: base + chosen, sorted, unique; unknown role errors", () => {
  const d = loadRoles();
  assert.equal(d.base.length, 7);
  assert.deepEqual(d.roles.map((r) => r.id), ["developer", "mobile", "designer", "marketer", "seo", "media", "gamedev", "vast"]);
  assert.deepEqual(resolveRoles([]), [...d.base].sort());
  const r = resolveRoles(["marketer", "seo"]);
  assert.deepEqual(r, [...new Set([...d.base, "copywriter", "cro-specialist", "seo-specialist"])].sort());
  assert.deepEqual(resolveRoles(["developer", "mobile"]), resolveRoles(["mobile", "developer"]));
  assert.throws(() => resolveRoles(["nope"]), /unknown role\(s\): nope/);
  assert.deepEqual(parseRoleIds("a, b\nc none"), ["a", "b", "c"]);
  assert.deepEqual(resolveRoles(["base"]), [...d.base].sort());
});

test("presets: one-click role sets, `all` expands, unknown role id errors", () => {
  const d = loadRoles();
  assert.deepEqual(d.presets.map((p) => p.roles), [["developer"], ["mobile"], ["developer", "designer"], ["marketer", "seo"], ["media"], ["gamedev"], d.roles.map((r) => r.id), []]);
  assert.ok(d.presets.every((p) => p.title));
  assert.throws(() => parsePresets({ x: { roles: ["wizard"] } }, ["seo"]), /preset "x" lists unknown role\(s\): wizard/);
});

test("sync --roles: only base + role agents for BOTH runtimes; remembered; dropping a role deletes stale files", () => {
  const proj = tmp("roles-sync-");
  try {
    assert.equal(sync(proj, "--roles", "marketer").status, 0);
    const want = resolveRoles(["marketer"]);
    assert.deepEqual(agentsIn(proj, ".claude"), want);
    assert.deepEqual(agentsIn(proj, ".codex"), want);
    assert.equal(readFileSync(join(proj, ".ai/agent-roles"), "utf8").trim(), "marketer");
    // a plain re-sync and --check keep the roster
    assert.equal(sync(proj).status, 0);
    assert.equal(sync(proj, "--check").status, 0);
    assert.deepEqual(agentsIn(proj, ".claude"), want);
    // add a role, then drop it: its agents disappear again
    assert.equal(sync(proj, "--roles", "marketer,seo").status, 0);
    assert.ok(existsSync(join(proj, ".claude/agents/seo-specialist.md")));
    assert.ok(existsSync(join(proj, ".codex/agents/seo-specialist.toml")));
    const r = sync(proj, "--roles", "marketer");
    assert.equal(r.status, 0);
    assert.ok(!existsSync(join(proj, ".claude/agents/seo-specialist.md")));
    assert.ok(!existsSync(join(proj, ".codex/agents/seo-specialist.toml")));
    assert.deepEqual(agentsIn(proj, ".claude"), want);
    // validate-config agrees
    assert.equal(node([join(ROOT, "scripts/validate-config.mjs"), "--project", proj]).status, 0);
    // unknown role: refused, nothing changed
    const bad = sync(proj, "--roles", "wizard");
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /unknown role/);
    assert.equal(readFileSync(join(proj, ".ai/agent-roles"), "utf8").trim(), "marketer");
    // an explicit --profile without --roles drops the remembered roles
    assert.equal(sync(proj, "--profile", "full").status, 0);
    assert.ok(!existsSync(join(proj, ".ai/agent-roles")));
    assert.ok(agentsIn(proj, ".claude").length > want.length);
    // --roles base = only the base set, and it is remembered
    assert.equal(sync(proj, "--roles", "base").status, 0);
    assert.deepEqual(agentsIn(proj, ".claude"), resolveRoles([]));
    assert.equal(sync(proj).status, 0);
    assert.deepEqual(agentsIn(proj, ".claude"), resolveRoles([]));
    // --roles none clears; roles take precedence over a remembered profile
    assert.equal(sync(proj, "--roles", "designer").status, 0);
    assert.equal(agentsIn(proj, ".claude").includes("ui-ux-designer"), true);
    assert.equal(sync(proj, "--roles", "none").status, 0);
    assert.ok(!existsSync(join(proj, ".ai/agent-roles")));
    assert.ok(agentsIn(proj, ".claude").length > want.length);
  } finally { rmSync(proj, { recursive: true, force: true }); }
});

test("roles never filter project-local agents", () => {
  const proj = tmp("roles-local-");
  try {
    mkdirSync(join(proj, ".ai/agents/engineering"), { recursive: true });
    writeFileSync(join(proj, ".ai/agents/engineering/my-local.md"), readFileSync(join(ROOT, "agents/engineering/qa-engineer.md"), "utf8").replace(/^id: .*$/m, "id: my-local").replace(/^name: .*$/m, "name: my-local"));
    const r = sync(proj, "--roles", "marketer");
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.ok(agentsIn(proj, ".claude").includes("my-local"));
    // an overlay exclusion of a role agent applies instead of failing the sync
    writeFileSync(join(proj, ".ai/agent-overlay.yaml"), "exclude_agents:\n  - cro-specialist\n");
    const x = sync(proj);
    assert.equal(x.status, 0, x.stderr + x.stdout);
    assert.ok(!agentsIn(proj, ".claude").includes("cro-specialist"));
  } finally { rmSync(proj, { recursive: true, force: true }); }
});

test("new-project --roles: only the chosen agents; unknown role refused", () => {
  const base = tmp("roles-new-");
  try {
    const bad = node([join(ROOT, "scripts/new-project.mjs"), join(base, "bad"), "--roles", "wizard", "--no-commit"]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /unknown role/);
    const dir = join(base, "p");
    const r = node([join(ROOT, "scripts/new-project.mjs"), dir, "--roles", "designer", "--no-commit"]);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.deepEqual(agentsIn(dir, ".claude"), resolveRoles(["designer"]));
    assert.equal(readFileSync(join(dir, ".ai/agent-roles"), "utf8").trim(), "designer");
  } finally { rmSync(base, { recursive: true, force: true }); }
});
