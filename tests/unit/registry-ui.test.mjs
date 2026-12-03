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

test("commitGenerated: a staged change of line endings only is cleared, not reported as a failure", async () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home-eol-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj-eol-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const proj = join(base, "p");
  mkdirSync(proj);
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...a], { cwd: proj, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "core.autocrlf", "true");
  assert.ok(R.install(proj).ok);
  const file = ".agent-system/VERSION";
  const version = readFileSync(join(proj, file), "utf8").trim();
  writeFileSync(join(proj, file), version + "\r\n");
  git("add", "-A"); git("commit", "-q", "-m", "base with CRLF in the repository");
  // what a plain "git add" can leave behind: the index holds LF, the repository and the file hold CRLF
  writeFileSync(join(base, "lf"), version + "\n");
  const blob = git("hash-object", "-w", "--no-filters", join(base, "lf")).stdout.trim();
  git("update-index", "--cacheinfo", `100644,${blob},${file}`);
  assert.ok(git("diff", "--cached", "--name-only").stdout.includes(file), "precondition: staged");
  const head = git("rev-parse", "HEAD").stdout;
  for (const commit of [R.commitGenerated, R.commitGeneratedAsync]) {
    git("update-index", "--cacheinfo", `100644,${blob},${file}`);
    const r = await commit(proj);
    assert.ok(r.ok, r.log.join("\n"));
    assert.equal(git("diff", "--cached", "--name-only").stdout, "", "nothing left staged");
    assert.equal(git("rev-parse", "HEAD").stdout, head, "no empty commit");
  }
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("commitGenerated takes the generated Codex skills and hooks, never the user's own files next to them", async () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home-x-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj-x-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const proj = join(base, "p");
  mkdirSync(proj);
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...a], { cwd: proj, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  assert.ok(R.install(proj).ok);
  git("add", "-A"); git("commit", "-q", "-m", "base");

  const skills = git("ls-files", ".agents/skills").stdout.split("\n").filter(Boolean);
  const hook = git("ls-files", ".codex/hooks").stdout.split("\n").find((f) => f.endsWith(".mjs"));
  assert.ok(skills.length > 1 && hook, "install generates Codex skills and hooks");
  const [fresh, changed] = skills;
  git("rm", "-q", "--cached", fresh, hook); git("commit", "-q", "-m", "as if an update had just added them");
  writeFileSync(join(proj, changed), readFileSync(join(proj, changed), "utf8") + "\nnew line\n");
  mkdirSync(join(proj, ".agents/skills/mine"));
  writeFileSync(join(proj, ".agents/skills/mine/SKILL.md"), "---\nname: mine\n---\nmy own\n");
  writeFileSync(join(proj, ".agents/skills/notes.txt"), "my notes\n");
  writeFileSync(join(proj, ".codex/hooks.json"), "{}\n");

  const o = R.inspect(proj);
  assert.equal(o.dirtyGenerated, 1);
  assert.equal(o.newGenerated, 2);

  // a refused commit stays a failure, also when it holds only new files
  git("checkout", "-q", "--", changed);
  mkdirSync(join(proj, ".git/hooks"), { recursive: true });
  writeFileSync(join(proj, ".git/hooks/pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  assert.equal(R.commitGenerated(proj).ok, false);
  assert.equal((await R.commitGeneratedAsync(proj)).ok, false);
  rmSync(join(proj, ".git/hooks/pre-commit"));
  writeFileSync(join(proj, changed), readFileSync(join(proj, changed), "utf8") + "\nnew line\n");

  const r = R.commitGenerated(proj);
  assert.ok(r.ok, r.log.join("\n"));
  const committed = git("show", "--name-only", "--format=", "HEAD").stdout.split("\n").filter(Boolean).sort();
  assert.deepEqual(committed, [fresh, changed, hook].sort());
  const left = git("status", "--porcelain", "--untracked-files=all").stdout;
  for (const mine of [".agents/skills/mine/SKILL.md", ".agents/skills/notes.txt", ".codex/hooks.json"]) assert.ok(left.includes("?? " + mine), mine);
  assert.equal(R.inspect(proj).newGenerated, 0);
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

test("settings: defaults, save, validation, corrupt file", async () => {
  const home = mkdtempSync(join(tmpdir(), "set-home-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  assert.deepEqual(R.loadSettings(), { autoCommit: "manual" });
  assert.deepEqual(R.saveSettings({ autoCommit: "auto", bogus: 1 }), { autoCommit: "auto" });
  assert.equal(R.loadSettings().autoCommit, "auto");
  assert.throws(() => R.saveSettings({ autoCommit: "yes" }));
  assert.equal(R.loadSettings().autoCommit, "auto", "invalid input does not change anything");
  writeFileSync(R.settingsFile(), "{not json");
  assert.deepEqual(R.loadSettings(), { autoCommit: "manual" });
  rmSync(home, { recursive: true, force: true });
});

test("pluginsInfo never throws without ~/.claude and reads installed/enabled plugins when present", async () => {
  const fake = mkdtempSync(join(tmpdir(), "plug-home-"));
  const saved = { u: process.env.USERPROFILE, h: process.env.HOME };
  process.env.USERPROFILE = fake; process.env.HOME = fake;
  try {
    const R = await import("../../scripts/lib/registry.mjs");
    let p = R.pluginsInfo();
    assert.deepEqual(p.claude, { found: false, plugins: [] });
    assert.equal(p.orchestrator.version, version);
    assert.equal(p.orchestrator.buildScript, true);
    assert.equal(p.orchestrator.name, "ai-agent-library");
    mkdirSync(join(fake, ".claude", "plugins"), { recursive: true });
    writeFileSync(join(fake, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "a@m": [{ version: "1.2.3" }], "b@m": [{}] } }));
    writeFileSync(join(fake, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "a@m": true } }));
    p = R.pluginsInfo();
    assert.deepEqual(p.claude.plugins, [{ name: "a", version: "1.2.3", marketplace: "m", enabled: true }, { name: "b", version: null, marketplace: "m", enabled: null }]);
    writeFileSync(join(fake, ".claude", "plugins", "installed_plugins.json"), "garbage");
    assert.equal(R.pluginsInfo().claude.found, false);
  } finally {
    for (const [k, v] of [["USERPROFILE", saved.u], ["HOME", saved.h]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(fake, { recursive: true, force: true });
  }
});

test("ui server: GET/POST /api/settings with and without a host", async () => {
  const home = mkdtempSync(join(tmpdir(), "ui-home3-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const { startUi } = await import("../../scripts/ui-server.mjs");
  let auto = false, changes = 0;
  const host = { appVersion: "9.9.9", packaged: true, getAutostart: () => auto, setAutostart: (on) => { auto = on; } };
  const a = await startUi({ port: 5000 + Math.floor(Math.random() * 90), open: false, host, onChange: () => { changes++; } });
  const b = await startUi({ port: 5100 + Math.floor(Math.random() * 90), open: false });
  try {
    const call = async (u, method, body) => {
      const port = new URL(u.link).port;
      const r = await fetch(`http://127.0.0.1:${port}/api/settings`, { method, headers: { "x-token": new URL(u.link).searchParams.get("t"), "content-type": "application/json" }, body: body && JSON.stringify(body) });
      return { status: r.status, j: await r.json() };
    };
    let r = await call(a, "GET");
    assert.deepEqual(r.j.settings, { autoCommit: "manual" });
    assert.deepEqual({ version: r.j.app.version, packaged: r.j.app.packaged, autostart: r.j.app.autostart }, { version: "9.9.9", packaged: true, autostart: false });
    assert.equal(r.j.library.version, version);
    assert.ok(Array.isArray(r.j.plugins.claude.plugins) && r.j.plugins.orchestrator.buildScript);
    r = await call(a, "POST", { autoCommit: "auto", autostart: true });
    assert.equal(r.j.ok, true);
    assert.equal(r.j.settings.autoCommit, "auto");
    assert.equal(r.j.app.autostart, true);
    assert.equal(auto, true);
    r = await call(a, "POST", { autoCommit: "nope" });
    assert.equal(r.status, 400);
    assert.equal(r.j.ok, false);
    await new Promise((x) => setTimeout(x, 200));
    assert.ok(changes >= 1, "POST calls onChange");
    r = await call(b, "GET");
    assert.deepEqual({ version: r.j.app.version, packaged: r.j.app.packaged, autostart: r.j.app.autostart }, { version: null, packaged: false, autostart: null });
    r = await call(b, "POST", { autostart: true });
    assert.equal(r.j.ok, true, "no host.setAutostart is ignored");
  } finally {
    a.server.close(); b.server.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("upgrade auto-commits only generated files when autoCommit is auto, never when manual", async () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home5-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj5-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const setup = (name) => {
    const proj = join(base, name);
    mkdirSync(proj);
    const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: proj, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    assert.ok(R.install(proj).ok);
    git("add", "-A"); git("commit", "-q", "-m", "base");
    writeFileSync(join(proj, ".agent-system/VERSION"), "1.0.0\n");
    git("commit", "-qam", "old version");
    writeFileSync(join(proj, "my-work.txt"), "user file\n");
    return { proj, git };
  };
  R.saveSettings({ autoCommit: "manual" });
  let t = setup("manual");
  let r = R.upgrade(t.proj);
  assert.ok(r.ok && r.committed === false);
  assert.ok(R.inspect(t.proj).dirtyGenerated > 0, "manual leaves generated files dirty");
  R.saveSettings({ autoCommit: "auto" });
  t = setup("auto");
  r = R.upgrade(t.proj);
  assert.ok(r.ok && r.committed === true);
  assert.equal(R.inspect(t.proj).dirtyGenerated, 0);
  assert.ok(t.git("status", "--porcelain").stdout.includes("my-work.txt"), "user file untouched");
  assert.ok(!t.git("show", "--name-only", "--format=", "HEAD").stdout.includes("my-work.txt"));
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

test("settings reports the shell version in the checkout and whether the installed shell is older", async () => {
  const home = mkdtempSync(join(tmpdir(), "ui-home3-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const shell = JSON.parse(readFileSync(join(ROOT, "app/package.json"), "utf8")).version;
  const ask = async (appVersion) => {
    const port = 4990 + Math.floor(Math.random() * 9);
    const { server, link } = await startUi({ port, open: false, host: { appVersion, packaged: true } });
    try {
      const token = new URL(link).searchParams.get("t");
      return (await (await fetch(`http://127.0.0.1:${port}/api/settings`, { headers: { "x-token": token } })).json()).app;
    } finally { server.close(); }
  };
  const old = await ask("0.0.1");
  assert.equal(old.latest, shell);
  assert.equal(old.outdated, true);
  assert.equal((await ask(shell)).outdated, false);
  assert.equal((await ask(undefined)).outdated, false, "browser mode: nothing installed to compare");
  rmSync(home, { recursive: true, force: true });
});

// ---- background jobs (progress) ----
const jobEnv = async (prefix) => {
  const home = mkdtempSync(join(tmpdir(), `${prefix}-home-`));
  const base = mkdtempSync(join(tmpdir(), `${prefix}-proj-`));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const port = 5100 + Math.floor(Math.random() * 800);
  let finished = 0;
  const { server, link } = await startUi({ port, open: false, onChange: () => { finished++; } });
  const h = { "x-token": new URL(link).searchParams.get("t"), "content-type": "application/json" };
  const api = (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const poll = async (jobId) => {
    const seen = [];
    for (let i = 0; i < 2400; i++) {
      const j = await (await api("GET", `/api/jobs/${jobId}`)).json();
      seen.push(j);
      if (j.status !== "running") return seen;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("job did not finish");
  };
  const oldProject = (name) => {
    const proj = join(base, name);
    mkdirSync(proj);
    const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: proj, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    assert.ok(R.install(proj).ok);
    git("add", "-A"); git("commit", "-q", "-m", "base");
    writeFileSync(join(proj, ".agent-system/VERSION"), "1.0.0\n");
    git("commit", "-qam", "old version");
    return proj;
  };
  const done = () => { server.close(); rmSync(home, { recursive: true, force: true }); rmSync(base, { recursive: true, force: true }); };
  return { R, api, poll, oldProject, base, done, finished: () => finished };
};

test("job upgrade: steps, monotonic percent, N з M detail, result equals the sync upgrade", async () => {
  const t = await jobEnv("job1");
  try {
    const a = t.oldProject("alpha");
    const b = t.oldProject("beta");
    const sync = t.R.upgrade(b);
    const r = await t.api("POST", "/api/jobs", { kind: "upgrade", paths: [a] });
    assert.equal(r.status, 200);
    const seen = await t.poll((await r.json()).jobId);
    const job = seen[seen.length - 1];
    assert.equal(job.status, "done");
    assert.equal(job.percent, 100);
    assert.equal(job.current.label, "Готово");
    assert.ok(job.finishedAt);
    assert.deepEqual(job.steps.map((s) => s.label), [
      "Перевірка проєкту та незакомічених змін", "Видалення старих файлів оркестратора", "Встановлення нових файлів оркестратора",
      "Генерація агентів і навичок (Claude / Codex)", "Перевірка конфігурації",
    ]);
    assert.ok(job.steps.every((s) => s.status === "done" && s.project === "alpha"));
    assert.match(job.steps[2].detail, /^\d+ з \d+ файлів$/);
    const [n, m] = job.steps[2].detail.split(" ").filter((x) => x !== "з").slice(0, 2).map(Number);
    assert.equal(n, m);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i].percent >= seen[i - 1].percent, "percent never goes back");
    const res = job.results[0];
    assert.deepEqual({ ok: res.ok, from: res.from, to: res.to, committed: res.committed }, { ok: sync.ok, from: sync.from, to: sync.to, committed: sync.committed });
    assert.equal(res.path, resolve(a));
    assert.equal(t.R.inspect(a).version, version);
    await new Promise((r2) => setTimeout(r2, 100));
    assert.ok(t.finished() >= 1, "onChange fired");
  } finally { t.done(); }
});

test("job upgrade: a blocked project errors, its later steps are skipped, the next project still updates", async () => {
  const t = await jobEnv("job2");
  try {
    const a = t.oldProject("blocked");
    const b = t.oldProject("fine");
    writeFileSync(join(a, ".claude/agent-system.json"), "{}\n");
    const r = await t.api("POST", "/api/jobs", { kind: "upgrade", paths: [a, b] });
    const seen = await t.poll((await r.json()).jobId);
    const job = seen[seen.length - 1];
    assert.equal(job.status, "error");
    assert.equal(job.percent, 100);
    const blocked = job.steps.filter((s) => s.project === "blocked");
    assert.equal(blocked[0].status, "error");
    assert.ok(blocked[0].detail.includes("незакомічені"));
    assert.ok(blocked.slice(1).every((s) => s.status === "skipped"));
    assert.ok(job.steps.filter((s) => s.project === "fine").every((s) => s.status === "done"));
    assert.equal(job.results[0].ok, false);
    assert.equal(job.results[1].ok, true);
    assert.equal(t.R.inspect(b).version, version);
    assert.equal(t.R.inspect(a).version, "1.0.0");
  } finally { t.done(); }
});

test("job new and install produce steps and working projects", async () => {
  const t = await jobEnv("job3");
  try {
    const dir = join(t.base, "fresh");
    let r = await t.api("POST", "/api/jobs", { kind: "new", dir, name: "Fresh" });
    let job = (await t.poll((await r.json()).jobId)).pop();
    assert.equal(job.status, "done");
    assert.equal(job.percent, 100);
    assert.deepEqual(job.steps.map((s) => s.label), ["Створення папки та git init", "Встановлення файлів оркестратора", "Генерація агентів і навичок", "Перевірка конфігурації", "Перший коміт"]);
    assert.ok(job.steps.every((s) => s.status === "done" && s.project === "fresh"));
    assert.equal(t.R.inspect(dir).status, "current");
    assert.ok(existsSync(join(dir, ".claude/agents")));

    const ex = join(t.base, "existing");
    mkdirSync(ex);
    spawnSync("git", ["init", "-q", "-b", "main"], { cwd: ex });
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: ex });
    r = await t.api("POST", "/api/jobs", { kind: "install", path: ex });
    job = (await t.poll((await r.json()).jobId)).pop();
    assert.equal(job.status, "done");
    assert.equal(job.steps.length, 5);
    assert.equal(t.R.inspect(ex).status, "current");
    assert.ok(t.R.loadRegistry().projects.some((p) => p.name === "existing"));

    r = await t.api("POST", "/api/jobs", { kind: "commit", path: ex });
    job = (await t.poll((await r.json()).jobId)).pop();
    assert.equal(job.status, "done");
    assert.equal(job.steps.length, 1);
    assert.ok(job.results[0].ok && job.results[0].files > 0);

    r = await t.api("POST", "/api/jobs", { kind: "protocol", path: ex });
    job = (await t.poll((await r.json()).jobId)).pop();
    assert.equal(job.steps.length, 3);
    assert.ok(job.steps.every((s) => s.status === "done"), JSON.stringify(job.steps));
  } finally { t.done(); }
});

test("jobs api: unknown id is 404, bad input is 400", async () => {
  const t = await jobEnv("job4");
  try {
    assert.equal((await t.api("GET", "/api/jobs/nope")).status, 404);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "bogus" })).status, 400);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "upgrade", paths: [join(t.base, "unregistered")] })).status, 400);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "commit" })).status, 400);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "install" })).status, 400);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "new" })).status, 400);
  } finally { t.done(); }
});

test("commitGenerated works in a repository that has no commits yet (and refuses when other files are staged)", async () => {
  const home = mkdtempSync(join(tmpdir(), "reg-home5-"));
  const base = mkdtempSync(join(tmpdir(), "reg-proj5-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8" });
  const fresh = join(base, "fresh");
  mkdirSync(fresh);
  git(fresh, "init", "-q", "-b", "main");
  assert.ok(R.install(fresh).ok);
  const r = R.commitGenerated(fresh);
  assert.ok(r.ok && r.files > 0, JSON.stringify(r.log));
  assert.equal(git(fresh, "status", "--porcelain", "--untracked-files=no").stdout.trim(), "");
  const other = join(base, "other");
  mkdirSync(other);
  git(other, "init", "-q", "-b", "main");
  assert.ok(R.install(other).ok);
  writeFileSync(join(other, "mine.txt"), "x\n");
  git(other, "add", "mine.txt");
  const refused = await R.commitGeneratedAsync(other);
  assert.equal(refused.ok, false);
  assert.ok(refused.log.join(" ").includes("no commits yet"));
  rmSync(home, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

// ---- roles ----
test("roles: GET /api/roles, install with roles, roles job (drop a role removes files), upgrade keeps roles, invalid refused", async () => {
  const t = await jobEnv("roles1");
  try {
    const cat = await (await t.api("GET", "/api/roles")).json();
    assert.equal(cat.base.length, 7);
    assert.ok(cat.roles.some((r) => r.id === "developer" && r.title && Array.isArray(r.agents)));
    assert.deepEqual(cat.presets.find((p) => p.id === "product").roles, ["developer", "designer"]);
    for (const id of [...cat.base, ...cat.roles.flatMap((r) => r.agents)]) assert.ok(cat.agents[id]?.description && Array.isArray(cat.agents[id].skills), id);
    assert.equal(cat.agents["project-architect"].effort, "medium");
    assert.ok(cat.agents["context-manager"].handoffs.includes("project-manager"));

    const proj = join(t.base, "rp");
    mkdirSync(proj);
    spawnSync("git", ["init", "-q", "-b", "main"], { cwd: proj });
    // install with roles takes precedence over the profile
    const inst = await (await t.api("POST", "/api/install", { path: proj, profile: "full", roles: ["marketer", "seo"] })).json();
    assert.ok(inst.ok, JSON.stringify(inst.log));
    assert.ok(existsSync(join(proj, ".claude/agents/seo-specialist.md")));
    assert.ok(!existsSync(join(proj, ".claude/agents/backend-developer.md")));
    const st1 = t.R.inspect(proj);
    assert.deepEqual(st1.roles, ["marketer", "seo"]);
    assert.equal((await (await t.api("GET", "/api/state")).json()).projects[0].roles.join(), "marketer,seo");
    assert.equal((await (await t.api("POST", "/api/install", { path: proj, roles: ["wizard"] })).json()).ok, false);

    // invalid roles / unregistered project are refused
    assert.equal((await t.api("POST", "/api/jobs", { kind: "roles", path: proj, roles: ["wizard"] })).status, 400);
    assert.equal((await t.api("POST", "/api/jobs", { kind: "roles", path: join(t.base, "stranger"), roles: ["seo"] })).status, 400, "not registered");

    // drop seo (generated files must be committed first, like for an upgrade)
    const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: proj, encoding: "utf8" });
    git("add", "-A"); git("commit", "-q", "-m", "installed");
    const r = await t.api("POST", "/api/jobs", { kind: "roles", path: proj, roles: ["marketer"] });
    assert.equal(r.status, 200);
    const job = (await t.poll((await r.json()).jobId)).pop();
    assert.equal(job.status, "done", JSON.stringify(job.log));
    assert.deepEqual(job.steps.map((s) => s.label), ["Перевірка проєкту та незакомічених змін", "Оновлення копії бібліотеки в проєкті", "Оновлення складу агентів", "Видалення зайвих файлів агентів", "Перевірка конфігурації"]);
    assert.ok(job.steps.every((s) => s.status === "done"));
    assert.match(job.steps[3].detail, /^\d+ файлів$/);
    assert.ok(!existsSync(join(proj, ".claude/agents/seo-specialist.md")));
    assert.ok(!existsSync(join(proj, ".codex/agents/seo-specialist.toml")));
    assert.deepEqual(t.R.inspect(proj).roles, ["marketer"]);

    // an upgrade re-syncs but keeps the roles
    git("add", "-A"); git("commit", "-q", "-m", "roles changed");
    const up = t.R.upgrade(proj, { force: true });
    assert.ok(up.ok, JSON.stringify(up.log));
    assert.ok(!existsSync(join(proj, ".claude/agents/seo-specialist.md")));
    assert.ok(existsSync(join(proj, ".claude/agents/copywriter.md")));
    assert.deepEqual(t.R.inspect(proj).roles, ["marketer"]);

    // clearing roles brings every agent back; with autoCommit the roles file is committed with the agents
    git("add", "-A"); git("commit", "-q", "-m", "base");
    t.R.saveSettings({ autoCommit: "auto" });
    const r2 = await t.api("POST", "/api/jobs", { kind: "roles", path: proj, roles: [] });
    const cleared = (await t.poll((await r2.json()).jobId)).pop();
    assert.equal(cleared.status, "done", JSON.stringify(cleared.log));
    assert.equal(cleared.steps.length, 6);
    assert.equal(t.R.inspect(proj).roles, null);
    assert.ok(existsSync(join(proj, ".claude/agents/backend-developer.md")));
    assert.equal(git("status", "--porcelain", "--", ".ai/agent-roles", ".claude/agents", ".codex/agents").stdout.trim(), "");
  } finally { t.done(); }
});

test("roles file counts as dirty and is committed with the generated files (untracked, modified, deleted); ignored or user files are left alone", async () => {
  const home = mkdtempSync(join(tmpdir(), "roles-commit-home-"));
  const proj = mkdtempSync(join(tmpdir(), "roles-commit-proj-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const R = await import("../../scripts/lib/registry.mjs");
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: proj, encoding: "utf8" });
  const rolesFile = join(proj, ".ai/agent-roles");
  const inHead = () => git("ls-tree", "--name-only", "HEAD", ".ai/agent-roles").stdout.trim() !== "";
  try {
    git("init", "-q", "-b", "main");
    assert.ok(R.install(proj, { roles: ["seo"] }).ok);
    git("add", "--", ".agent-system", ".claude", ".codex");
    git("commit", "-q", "-m", "generated only");
    writeFileSync(join(proj, ".ai/mine.txt"), "x\n");

    // untracked
    assert.equal(R.inspect(proj).dirtyGenerated, 1);
    assert.ok(R.commitGenerated(proj).ok);
    assert.ok(inHead());
    assert.equal(R.inspect(proj).dirtyGenerated, 0);
    assert.match(git("status", "--porcelain", "-uall").stdout, /\?\? \.ai\/mine\.txt/);

    // modified (async variant)
    writeFileSync(rolesFile, "marketer\n");
    assert.equal(R.inspect(proj).dirtyGenerated, 1);
    assert.ok((await R.commitGeneratedAsync(proj)).ok);
    assert.equal(git("show", "HEAD:.ai/agent-roles").stdout.trim(), "marketer");

    // deleted, unstaged and already staged
    for (const remove of [() => rmSync(rolesFile), () => git("rm", "-q", ".ai/agent-roles")]) {
      remove();
      assert.equal(R.inspect(proj).dirtyGenerated, 1);
      const r = R.commitGenerated(proj);
      assert.ok(r.ok && r.files === 1, JSON.stringify(r.log));
      assert.ok(!inHead());
      mkdirSync(join(proj, ".ai"), { recursive: true });
      writeFileSync(rolesFile, "seo\n");
      assert.ok(R.commitGenerated(proj).ok);
    }

    // ignored: neither dirty nor committed
    git("rm", "-q", "--cached", ".ai/agent-roles");
    writeFileSync(join(proj, ".gitignore"), ".ai/agent-roles\n");
    git("commit", "-q", "-m", "ignore roles");
    assert.equal(R.inspect(proj).dirtyGenerated, 0);
    assert.ok((await R.commitGeneratedAsync(proj)).ok);
    assert.ok(!inHead());
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
  }
});

// A vendored copy from before a role existed (its block and preset removed), same VERSION as the library.
function dropRole(proj, role) {
  const f = join(proj, ".agent-system/roles/roles.yaml");
  const lines = readFileSync(f, "utf8").split(/\r?\n/);
  let skipping = false;
  const next = lines.filter((l) => {
    if (l === `  ${role}:`) skipping = true;
    else if (!l.startsWith("    ")) skipping = false;
    return !skipping;
  });
  assert.ok(next.length < lines.length);
  writeFileSync(f, next.join("\n"));
}

test("stale vendored copy: roles job refreshes it, refuses dirty files, rolls back on failure; forced re-vendor keeps the dirty safety", async () => {
  const t = await jobEnv("stale1");
  try {
    const proj = join(t.base, "stale");
    mkdirSync(proj);
    const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...a], { cwd: proj, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    assert.ok(t.R.install(proj, { roles: ["seo"] }).ok);
    dropRole(proj, "media");
    git("add", "-A"); git("commit", "-q", "-m", "base");
    const vendoredRoles = () => readFileSync(join(proj, ".agent-system/roles/roles.yaml"), "utf8");
    const run = async (body) => (await t.poll((await (await t.api("POST", "/api/jobs", body)).json()).jobId)).pop();
    const old = node([join(proj, ".agent-system/scripts/sync-agents.mjs"), "--project", proj, "--roles", "media"]);
    assert.match(old.stderr, /unknown role\(s\): media/, "reproduces the bug");
    assert.equal(git("status", "--porcelain").stdout, "", "the old failure leaves nothing behind");

    // dirty generated files: both the roles job and a forced re-vendor refuse and touch nothing
    writeFileSync(join(proj, ".claude/agent-system.json"), readFileSync(join(proj, ".claude/agent-system.json"), "utf8") + "\n");
    for (const body of [{ kind: "roles", path: proj, roles: ["media"] }, { kind: "upgrade", paths: [proj], force: true }]) {
      const job = await run(body);
      assert.equal(job.status, "error");
      assert.ok(job.steps[0].detail.includes("незакомічені"), job.steps[0].detail);
      assert.ok(job.steps.slice(1).every((x) => x.status === "skipped"));
      assert.ok(!vendoredRoles().includes("media:"));
    }
    assert.equal(t.R.upgrade(proj, { force: true }).ok, false, "force alone does not override dirty files");
    git("checkout", "--", ".claude/agent-system.json");

    // sync fails after the copy was refreshed: everything is put back
    mkdirSync(join(proj, ".ai"), { recursive: true });
    writeFileSync(join(proj, ".ai/agent-overlay.yaml"), "exclude_agents:\n  - nobody\n");
    const failed = await run({ kind: "roles", path: proj, roles: ["media"] });
    assert.equal(failed.status, "error", JSON.stringify(failed.log));
    assert.ok(!vendoredRoles().includes("media:"));
    assert.equal(git("status", "--porcelain", "--untracked-files=all").stdout.trim(), "?? .ai/agent-overlay.yaml");
    rmSync(join(proj, ".ai/agent-overlay.yaml"));

    const ok = await run({ kind: "roles", path: proj, roles: ["media"] });
    assert.equal(ok.status, "done", JSON.stringify(ok.log));
    assert.ok(vendoredRoles().includes("media:"));
    assert.deepEqual(t.R.inspect(proj).roles, ["media"]);
    assert.ok(existsSync(join(proj, ".claude/agents/video-editor.md")));

    // forced re-vendor on the same version, with autoCommit
    dropRole(proj, "mobile");
    git("add", "-A"); git("commit", "-q", "-m", "stale again");
    t.R.saveSettings({ autoCommit: "auto" });
    assert.equal((await run({ kind: "upgrade", paths: [proj] })).steps[0].detail, "already up to date");
    const forced = await run({ kind: "upgrade", paths: [proj], force: true });
    assert.equal(forced.status, "done", JSON.stringify(forced.log));
    assert.ok(vendoredRoles().includes("mobile:"));
    assert.equal(forced.results[0].committed, true);
    assert.equal(t.R.inspect(proj).dirtyGenerated, 0);
  } finally { t.done(); }
});
