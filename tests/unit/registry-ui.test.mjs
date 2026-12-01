import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const node = (args, env = {}) => spawnSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, ...env } });
const rowOf = (out, status, v) => out.split("\n").some((l) => { const c = l.trim().split(" ").filter(Boolean); return c[0] === status && c[1] === v; });
const version = readFileSync(join(ROOT, "VERSION"), "utf8").trim();

test("registry: add installs + registers, upgrade refuses dirty generated files, scan/forget work", () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj-"));
  const env = { AGENT_SYSTEM_HOME: home };
  const cli = (...a) => node([join(ROOT, "scripts/agent-system.mjs"), ...a], env);
  const proj = join(base, "alpha");
  mkdirSync(proj);
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: proj });
  assert.equal(cli("add", proj).status, 0);
  const reg = JSON.parse(readFileSync(join(home, "registry.json"), "utf8"));
  assert.equal(reg.projects.length, 1);
  assert.ok(rowOf(cli("list").stdout, "current", version));
  // an older vendored version shows as outdated and upgrades
  const vj = join(proj, ".agent-system/VERSION");
  writeFileSync(vj, "1.0.0\n");
  spawnSync("git", ["add", "-A"], { cwd: proj });
  spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x"], { cwd: proj });
  assert.ok(rowOf(cli("list").stdout, "outdated", "1.0.0"));
  // local edit in a generated file blocks the upgrade
  writeFileSync(join(proj, ".claude/agent-system.json"), "{}\n");
  const blocked = cli("upgrade", proj);
  assert.notEqual(blocked.status, 0);
  assert.ok(blocked.stdout.includes("uncommitted changes"));
  spawnSync("git", ["checkout", "--", ".claude/agent-system.json"], { cwd: proj });
  assert.equal(cli("upgrade", proj).status, 0);
  assert.ok(rowOf(cli("list").stdout, "current", version));
  // scan finds it again after forget
  assert.ok(cli("forget", proj).stdout.includes("removed"));
  assert.ok(cli("scan", base).stdout.includes("+ "));
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("ui server: needs the token and a localhost host; serves state and the page", async () => {
  const home = mkdtempSync(join(tmpdir(), "ui-home-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const port = 4800 + Math.floor(Math.random() * 100);
  const { server, link } = await startUi({ port, open: false });
  try {
    const token = new URL(link).searchParams.get("t");
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 403, "page needs the token");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 403, "api needs the token");
    const page = await (await fetch(link)).text();
    assert.ok(page.includes(token) && !page.includes("__TOKEN__"));
    const s = await (await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { "x-token": token } })).json();
    assert.equal(s.library.version, version);
    assert.deepEqual(s.projects, []);
    const bad = await new Promise((ok) => http.get({ host: "127.0.0.1", port, path: "/api/state", headers: { "x-token": token, host: "evil.example" } }, (r) => { r.resume(); ok(r.statusCode); }));
    assert.equal(bad, 403, "foreign Host is refused");
  } finally {
    server.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("upgrade of a Codex-only project regenerates only .codex and never creates .claude/agents", () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home2-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj2-"));
  const env = { AGENT_SYSTEM_HOME: home };
  const proj = join(base, "codexonly");
  mkdirSync(proj);
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), proj]).status, 0);
  assert.equal(node([join(proj, ".agent-system/scripts/sync-agents.mjs"), "--project", proj, "--target", "codex"]).status, 0);
  writeFileSync(join(proj, ".agent-system/VERSION"), "1.0.0\n");
  const cli = (...a) => node([join(ROOT, "scripts/agent-system.mjs"), ...a], env);
  assert.ok(cli("scan", base).stdout.includes("+ "));
  assert.equal(cli("upgrade", proj).status, 0);
  assert.ok(readFileSync(join(proj, ".agent-system/VERSION"), "utf8").trim() === version);
  assert.ok(!existsSync(join(proj, ".claude/agents")), "no .claude/agents created");
  assert.ok(existsSync(join(proj, ".codex/agents/backend-developer.toml")));
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("check --json reports outdated projects without touching the network when --offline", () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home3-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj3-"));
  const env = { AGENT_SYSTEM_HOME: home };
  const proj = join(base, "p");
  mkdirSync(proj);
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), proj]).status, 0);
  const cli = (...a) => node([join(ROOT, "scripts/agent-system.mjs"), ...a], env);
  cli("scan", base);
  let c = JSON.parse(cli("check", "--json", "--offline").stdout);
  assert.equal(c.total, 1);
  assert.equal(c.outdated.length, 0);
  assert.equal(c.appUpdate, false);
  writeFileSync(join(proj, ".agent-system/VERSION"), "1.0.0\n");
  c = JSON.parse(cli("check", "--json", "--offline").stdout);
  assert.deepEqual(c.outdated.map((p) => p.version), ["1.0.0"]);
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("commitGenerated commits only generated files, unblocks the next update, and leaves other work alone", async () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home4-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj4-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const proj = join(base, "p");
  mkdirSync(proj);
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: proj, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  assert.ok(R.install(proj).ok);
  git("add", "-A"); git("commit", "-q", "-m", "base");
  writeFileSync(join(proj, ".agent-system/VERSION"), "1.0.0\n");
  git("commit", "-qam", "old version");
  assert.ok(R.upgrade(proj).ok);
  assert.ok(R.inspect(proj).dirtyGenerated > 0, "update leaves generated files uncommitted");
  writeFileSync(join(proj, "my-work.txt"), "user file\n");
  writeFileSync(join(proj, "README.md"), "user edit\n");
  assert.ok(R.commitGenerated(proj).ok);
  assert.equal(R.inspect(proj).dirtyGenerated, 0);
  assert.ok(git("status", "--porcelain").stdout.includes("my-work.txt"), "user's untracked file untouched");
  assert.ok(!git("show", "--name-only", "--format=", "HEAD").stdout.includes("my-work.txt"));
  assert.ok(R.commitGenerated(proj).log[0].includes("nothing to commit"));
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("ui server calls onChange after a POST action (the tray refreshes its status from it)", async () => {
  const home = mkdtempSync(join(tmpdir(), "ui-home2-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const port = 4900 + Math.floor(Math.random() * 90);
  let calls = 0;
  const { server, link } = await startUi({ port, open: false, onChange: () => { calls++; } });
  try {
    const token = new URL(link).searchParams.get("t");
    const h = { "x-token": token, "content-type": "application/json" };
    await fetch(`http://127.0.0.1:${port}/api/state`, { headers: h });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(calls, 0, "reads do not trigger it");
    await fetch(`http://127.0.0.1:${port}/api/forget`, { method: "POST", headers: h, body: JSON.stringify({ path: "nowhere" }) });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(calls, 1);
  } finally {
    server.close();
    rmSync(home, { recursive: true, force: true });
  }
});
