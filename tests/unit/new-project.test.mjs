import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts/new-project.mjs");
const node = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8" });
const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" }).stdout.trim();

test("new-project: creates a committed project with the orchestrator, start-protocol blocks and only the session-context and agent-run-log hooks", () => {
  const base = mkdtempSync(join(tmpdir(), "np-"));
  const d = join(base, "demo");
  const r = node(d, "--profile", "backend-service", "--name", "Demo App", "--summary", "Тестовий продукт.");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const version = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
  assert.equal(JSON.parse(readFileSync(join(d, ".agent-system/.vendor.json"), "utf8")).version, version);
  assert.equal(JSON.parse(readFileSync(join(d, ".claude/agent-system.json"), "utf8")).agent_system, version);
  assert.match(readFileSync(join(d, "CLAUDE.md"), "utf8"), /^# Demo App/);
  const agentsMd = readFileSync(join(d, "AGENTS.md"), "utf8");
  assert.ok(agentsMd.includes("## Rule: model budget") && agentsMd.includes("backend-developer"), "roster + model-budget synced");
  assert.ok(!agentsMd.includes("fullstack-developer"), "profile backend-service has no fullstack-developer");
  assert.ok(existsSync(join(d, ".claude/agents/backend-developer.md")) && existsSync(join(d, ".codex/agents/backend-developer.toml")));
  assert.ok(existsSync(join(d, ".ai/memory/activeContext.md")));
  const settings = readFileSync(join(d, ".claude/settings.json"), "utf8");
  assert.ok(settings.includes("session-context") && settings.includes("agent-run-log") && !settings.includes("dependency-gate"), "only session-context and the run log are enabled");
  assert.ok(readFileSync(join(d, ".codex/hooks.json"), "utf8").includes("session-context"));
  assert.ok(agentsMd.includes("## Rule: start protocol") && readFileSync(join(d, "CLAUDE.md"), "utf8").includes("## Rule: start protocol"), "start protocol synced into both files");
  assert.equal(git(d, "rev-parse", "--abbrev-ref", "HEAD"), "main");
  assert.equal(git(d, "status", "--porcelain"), "", "everything is committed");
  assert.match(git(d, "log", "--format=%s"), /initial project with agent-system v/);
  assert.match(r.stdout, /Not published/);
  rmSync(base, { recursive: true, force: true });
});

test("new-project: refuses a non-empty dir and bad options; --no-commit leaves no commit", () => {
  const base = mkdtempSync(join(tmpdir(), "np2-"));
  mkdirSync(join(base, "busy"));
  writeFileSync(join(base, "busy/x.txt"), "x");
  const busy = node(join(base, "busy"));
  assert.notEqual(busy.status, 0);
  assert.match(busy.stderr, /not empty/);
  assert.notEqual(node(join(base, "a"), "--profile", "nope").status, 0);
  assert.notEqual(node(join(base, "b"), "--github", "internal").status, 0);
  const d = join(base, "c");
  assert.equal(node(d, "--no-commit").status, 0);
  assert.equal(spawnSync("git", ["rev-parse", "HEAD"], { cwd: d, encoding: "utf8" }).status !== 0, true, "no commit yet");
  rmSync(base, { recursive: true, force: true });
});
