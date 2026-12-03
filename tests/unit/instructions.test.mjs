import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = mkdtempSync(join(tmpdir(), "docs-"));
process.env.AGENT_SYSTEM_HOME = join(base, "home");
const R = await import("../../scripts/lib/registry.mjs");

const read = (...p) => readFileSync(join(...p), "utf8");
const run = async (kind, params) => {
  const id = R.startJob(kind, params);
  while (R.getJob(id).status === "running") await new Promise((r) => setTimeout(r, 50));
  return R.getJob(id);
};
const project = (name) => {
  const p = join(base, name);
  mkdirSync(p, { recursive: true });
  return p;
};

test.after(() => rmSync(base, { recursive: true, force: true }));

test("docs job: creates only the absent file, filled and with the hook; the existing one keeps its text", async () => {
  const p = project("alpha");
  assert.ok(R.install(p).ok);
  const own = "# Mine\n\n## Rules\n- keep me\n";
  writeFileSync(join(p, "CLAUDE.md"), own);
  const job = await run("docs", { path: p });
  assert.equal(job.status, "done", job.log.join("\n"));
  const agents = read(p, "AGENTS.md");
  assert.match(agents, /^# alpha/);
  assert.ok(agents.includes("## Економія лімітів") && agents.includes("## Rule: start protocol") && agents.includes("## Rule: model budget") && agents.includes("### engineering"));
  const claude = read(p, "CLAUDE.md");
  assert.ok(claude.startsWith("# Mine\n") && claude.includes("- keep me") && !claude.includes("Економія"));
  assert.ok(claude.includes("## Rule: start protocol"), "existing protocol-marker behaviour");
  assert.ok(read(p, ".claude/settings.json").includes("session-context"));
});

test("docs job: a Claude-only project with a too old copy is refreshed and gets filled blocks", async () => {
  const p = project("claude-only");
  const ROOT = join(import.meta.dirname, "..", "..");
  const node = (...a) => assert.equal(spawnSync(process.execPath, a).status, 0);
  node(join(ROOT, "scripts/vendor-into.mjs"), p);
  node(join(p, ".agent-system/scripts/sync-agents.mjs"), "--project", p, "--target", "claude");
  writeFileSync(join(p, ".agent-system/scripts/sync-agents.mjs"), "process.exit(0); // old copy\n");
  const job = await run("docs", { path: p });
  assert.equal(job.status, "done", job.log.join("\n"));
  assert.equal(job.steps[1].status, "done", "copy refreshed");
  assert.ok(read(p, "CLAUDE.md").includes("## Rule: start protocol"));
  assert.ok(!existsSync(join(p, ".codex")));
});

test("install: createDocs creates the files and leaves existing ones untouched; off by default", async () => {
  const p = project("beta");
  writeFileSync(join(p, "AGENTS.md"), "# Own agents\n");
  const job = await run("install", { path: p, createDocs: true });
  assert.equal(job.status, "done", job.log.join("\n"));
  assert.equal(job.steps.length, 6);
  assert.equal(read(p, "AGENTS.md"), "# Own agents\n");
  assert.ok(read(p, "CLAUDE.md").includes("## Rule: start protocol"));
  assert.ok(read(p, ".claude/settings.json").includes("session-context"));
  assert.equal(job.warning, undefined);

  const plain = project("gamma");
  assert.equal((await run("install", { path: plain })).steps.length, 5);
  assert.ok(!existsSync(join(plain, "CLAUDE.md")) && !existsSync(join(plain, "AGENTS.md")));
});

test("install into a subfolder of a git repository warns", async () => {
  const repo = project("repo");
  spawnSync("git", ["init", "-q"], { cwd: repo });
  const sub = project("repo/sub");
  const job = await run("install", { path: sub });
  assert.equal(job.status, "done", job.log.join("\n"));
  assert.match(job.warning, /підпапка репозиторію git/);
  assert.ok(job.results[0].log[0] === job.warning);
});
