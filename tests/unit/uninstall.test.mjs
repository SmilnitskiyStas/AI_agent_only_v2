import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const home = mkdtempSync(join(tmpdir(), "un-home-"));
process.env.AGENT_SYSTEM_HOME = home; // never the user's real registry
const R = await import("../../scripts/lib/registry.mjs");

const node = (args) => spawnSync(process.execPath, args, { encoding: "utf8" });
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...a], { cwd, encoding: "utf8" });
const read = (p, f) => readFileSync(join(p, f), "utf8");
const put = (p, f, text) => { mkdirSync(dirname(join(p, f)), { recursive: true }); writeFileSync(join(p, f), text); };
const tree = (d) => readdirSync(d, { recursive: true }).map(String).filter((f) => !/^\.git([\\/]|$)/.test(f)).sort()
  .map((f) => { try { return `${f}\n${readFileSync(join(d, f), "utf8")}`; } catch { return f; } }).join("\n");

async function job(params) {
  const id = R.startJob("uninstall", params);
  while (R.getJob(id).status === "running") await new Promise((r) => setTimeout(r, 20));
  return R.getJob(id);
}

const OWN = {
  ".claude/agents/mine.md": "---\nname: mine\n---\nmy agent\n",
  ".claude/skills/mine/SKILL.md": "---\nname: mine\n---\nbody\n",
  ".claude/skills/context-loader/notes.txt": "mine inside a generated skill folder\n",
  ".claude/hooks/mine.mjs": "// mine\n",
  ".claude/workflow/mine.md": "# mine\n",
  ".claude/commands/go.md": "go\n",
  ".codex/agents/mine.toml": 'name = "mine"\n',
  ".codex/config.toml": 'model = "x"\n',
  ".agents/skills/mine/SKILL.md": "---\nname: mine\n---\nbody\n",
  ".ai/memory/activeContext.md": "context\n",
  ".ai/agent-overlay.yaml": "agents: {}\n",
};

// repository with the project in a subfolder, installed for both runtimes, user's files mixed in
function setup() {
  const repo = mkdtempSync(join(tmpdir(), "un-repo-"));
  const p = join(repo, "app");
  const outside = mkdtempSync(join(tmpdir(), "un-outside-"));
  mkdirSync(p);
  git(repo, "init", "-q", "-b", "main");
  put(p, "AGENTS.md", "# Codex\n\n<!-- roster:start -->\n<!-- roster:end -->\n<!-- model-budget:start -->\n<!-- model-budget:end -->\nkeep me too\n");
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), p]).status, 0);
  const s = join(p, ".agent-system", "scripts");
  assert.equal(node([join(s, "sync-agents.mjs"), "--project", p, "--roles", "developer"]).status, 0);
  for (const [f, text] of Object.entries(OWN)) put(p, f, text);
  // after sync, which rewrites marker blocks with LF
  put(p, "CLAUDE.md", "# Mine\r\n\r\n<!-- start-protocol:start -->\r\n<!-- start-protocol:end -->\r\n\r\nkeep me\r\n");
  put(p, ".claude/settings.json", JSON.stringify({ model: "opus", hooks: { Stop: [{ hooks: [{ type: "command", command: "node mine.mjs" }] }] } }));
  for (const extra of [[], ["--codex"]]) assert.equal(node([join(s, "apply-hook-settings.mjs"), "--project", p, ...extra, "--apply", "--only", "session-context"]).status, 0);
  put(outside, "SKILL.md", "---\nx-generated-from: skills/x\n---\n");
  symlinkSync(outside, join(p, ".claude/skills/linked"), "junction");
  git(repo, "add", "--", "app/.agent-system", "app/.claude/agents", "app/.codex", "app/.ai", "app/CLAUDE.md", "app/AGENTS.md");
  assert.equal(git(repo, "commit", "-q", "-m", "x").status, 0);
  R.register(p);
  return { repo, p, outside, clean: () => { rmSync(join(p, ".claude/skills/linked"), { recursive: true, force: true }); rmSync(repo, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); } };
}

test.after(() => rmSync(home, { recursive: true, force: true }));

test("uninstall: dry run changes nothing; only orchestrator files go, the user's stay", async () => {
  const { repo, p, outside, clean } = setup();
  try {
    const before = tree(p);
    const plan = R.uninstallPlan(p);
    assert.equal(tree(p), before, "the plan only reads");
    assert.deepEqual(plan.dirty, []);
    assert.ok(plan.remove.includes(".claude/agents/project-manager.md"));
    assert.ok(plan.unrestorable.some((f) => f.startsWith(".agents/skills/")), "untracked files are reported");
    assert.ok(!plan.unrestorable.includes(".claude/agents/project-manager.md"), "committed in a subfolder install");
    for (const f of Object.keys(OWN)) assert.ok(!plan.remove.includes(f), f);
    const head = git(repo, "rev-parse", "HEAD").stdout;

    const j = await job({ path: p });
    assert.equal(j.status, "done", j.log.join("\n"));
    for (const [f, text] of Object.entries(OWN)) assert.equal(read(p, f), text, f);
    for (const f of [".agent-system", ".claude/agents/project-manager.md", ".claude/schemas", ".claude/templates", ".claude/settings.hooks.json", ".claude/agent-system.json", ".codex/agent-system.json", ".codex/hooks", ".codex/hooks.json", ".codex/hooks.available.json", ".ai/agent-roles", ".agents/skills/context-loader"]) assert.ok(!existsSync(join(p, f)), f);
    const settings = JSON.parse(read(p, ".claude/settings.json"));
    assert.equal(settings.model, "opus");
    assert.deepEqual(settings.hooks, { Stop: [{ hooks: [{ type: "command", command: "node mine.mjs" }] }] });
    assert.equal(read(p, "CLAUDE.md"), "# Mine\r\n\r\n\r\nkeep me\r\n");
    assert.equal(read(p, "AGENTS.md"), "# Codex\n\nkeep me too\n");
    assert.ok(existsSync(join(outside, "SKILL.md")), "junction target untouched");
    assert.equal(git(repo, "rev-parse", "HEAD").stdout, head, "nothing committed");
    assert.ok(!R.loadRegistry().projects.some((x) => x.path === p));
  } finally { clean(); }
});

test("uninstall: uncommitted edits in generated files are refused without the override", async () => {
  const { p, clean } = setup();
  try {
    const f = ".claude/agents/project-manager.md";
    put(p, f, `${read(p, f)}my edit\n`);
    assert.deepEqual(R.uninstallPlan(p).dirty, [f]);
    const before = tree(p);
    const refused = await job({ path: p });
    assert.equal(refused.status, "error");
    assert.match(refused.current.label, /незакомічені/);
    assert.equal(tree(p), before);
    assert.ok(R.loadRegistry().projects.some((x) => x.path === p));
    assert.equal((await job({ path: p, allowDirty: true })).status, "done");
    assert.ok(!existsSync(join(p, f)));
  } finally { clean(); }
});
