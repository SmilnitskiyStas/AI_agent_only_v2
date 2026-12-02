// Registry of projects that have the orchestrator installed + the operations the UI/CLI run on them.
// The registry lives OUTSIDE every project (default ~/.agent-system/registry.json, override with
// AGENT_SYSTEM_HOME) so it survives a project being deleted or moved. Nothing here commits or pushes.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./core.mjs";
import { libraryInfo, compareSemver, latestRemoteVersion, REPO_URL } from "./version.mjs";
import { GENERATED_PATHS, changelogBetween } from "../update-agent-system.mjs";

export const registryFile = () => join(process.env.AGENT_SYSTEM_HOME || join(homedir(), ".agent-system"), "registry.json");
const norm = (p) => resolve(p);
const same = (a, b) => norm(a).toLowerCase() === norm(b).toLowerCase();

export function loadRegistry() {
  try {
    const j = JSON.parse(readFileSync(registryFile(), "utf8"));
    return { projects: Array.isArray(j.projects) ? j.projects : [] };
  } catch {
    return { projects: [] };
  }
}

function saveRegistry(reg) {
  mkdirSync(dirname(registryFile()), { recursive: true });
  writeFileSync(registryFile(), `${JSON.stringify(reg, null, 2)}\n`);
}

export function register(path) {
  const p = norm(path);
  const reg = loadRegistry();
  if (!reg.projects.some((x) => same(x.path, p))) {
    reg.projects.push({ path: p, name: basename(p), added: new Date().toISOString() });
    saveRegistry(reg);
    return true;
  }
  return false;
}

export function forget(path) {
  const reg = loadRegistry();
  const before = reg.projects.length;
  reg.projects = reg.projects.filter((x) => !same(x.path, path));
  saveRegistry(reg);
  return reg.projects.length !== before;
}

export const hasInstall = (p) => existsSync(join(p, ".agent-system", ".vendor.json"));

// Find installed projects under `dir` (depth-limited; skips dependency/build folders).
export function scan(dir, depth = 3) {
  const found = [];
  const skip = new Set(["node_modules", ".git", "bin", "obj", ".next", "dist", "build", ".agent-system", ".claude", ".codex"]);
  const walk = (d, left) => {
    if (hasInstall(d)) { found.push(d); return; }
    if (left <= 0) return;
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) if (e.isDirectory() && !skip.has(e.name) && !e.name.startsWith(".")) walk(join(d, e.name), left - 1);
  };
  walk(norm(dir), depth);
  return found;
}

const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

function protocolState(file) {
  if (!existsSync(file)) return "absent";
  const t = readFileSync(file, "utf8");
  if (t.includes("<!-- start-protocol:start -->")) return t.includes("## Rule: start protocol") ? "synced" : "markers";
  return "none";
}

function hookEnabled(p) {
  return ["settings.json", "settings.local.json"].some((f) => {
    try { return readFileSync(join(p, ".claude", f), "utf8").includes("session-context"); } catch { return false; }
  });
}

// Only the paths this project's runtimes generate (a Codex-only project owns .claude itself).
export function generatedPaths(runtimes) {
  return GENERATED_PATHS.filter((g) => !(runtimes.length === 1 && ((runtimes[0] === "codex" && g.startsWith(".claude")) || (runtimes[0] === "claude" && g.startsWith(".codex")))));
}

export function inspect(path, latest = libraryInfo().version) {
  const p = norm(path);
  const o = { path: p, name: basename(p), exists: existsSync(p), version: null, latest, status: "missing" };
  if (!o.exists) return o;
  if (!hasInstall(p)) return { ...o, status: "not-installed" };
  const info = libraryInfo(join(p, ".agent-system"));
  o.version = info.version;
  o.vendoredAt = info.vendoredAt;
  const c = compareSemver(info.version, latest);
  o.status = c < 0 ? "outdated" : c > 0 ? "ahead" : "current";
  o.runtimes = [existsSync(join(p, ".claude", "agent-system.json")) && "claude", existsSync(join(p, ".codex", "agent-system.json")) && "codex"].filter(Boolean);
  const g = git(p, "rev-parse", "--abbrev-ref", "HEAD");
  o.git = g.status === 0;
  if (o.git) {
    o.branch = g.stdout.trim();
    o.dirtyGenerated = git(p, "status", "--porcelain", "--untracked-files=no", "--", ...generatedPaths(o.runtimes)).stdout.split("\n").filter(Boolean).length;
    o.dirtyTotal = git(p, "status", "--porcelain").stdout.split("\n").filter(Boolean).length;
  }
  o.protocol = { claude: protocolState(join(p, "CLAUDE.md")), codex: protocolState(join(p, "AGENTS.md")) };
  o.sessionHook = hookEnabled(p) || existsSync(join(p, ".codex", "hooks.json"));
  return o;
}

export const settingsFile = () => join(process.env.AGENT_SYSTEM_HOME || join(homedir(), ".agent-system"), "settings.json");
const DEFAULT_SETTINGS = { autoCommit: "manual" };

export function loadSettings() {
  try {
    const j = JSON.parse(readFileSync(settingsFile(), "utf8"));
    return { autoCommit: ["manual", "auto"].includes(j?.autoCommit) ? j.autoCommit : DEFAULT_SETTINGS.autoCommit };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

// Unknown keys are ignored; an invalid autoCommit throws.
export function saveSettings(patch = {}) {
  const next = loadSettings();
  if (patch.autoCommit !== undefined) {
    if (!["manual", "auto"].includes(patch.autoCommit)) throw new Error('autoCommit must be "manual" or "auto"');
    next.autoCommit = patch.autoCommit;
  }
  mkdirSync(dirname(settingsFile()), { recursive: true });
  writeFileSync(settingsFile(), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

// Read-only, every file optional; never throws.
export function pluginsInfo() {
  const claudeDir = join(homedir(), ".claude");
  const installed = readJson(join(claudeDir, "plugins", "installed_plugins.json"));
  const enabled = readJson(join(claudeDir, "settings.json"))?.enabledPlugins;
  const entries = installed && typeof installed.plugins === "object" && installed.plugins ? Object.entries(installed.plugins) : [];
  const plugins = entries.map(([key, v]) => {
    const [name, marketplace] = key.split("@");
    const first = Array.isArray(v) ? v[0] : v;
    return {
      name,
      version: typeof first?.version === "string" ? first.version : null,
      marketplace: marketplace || null,
      enabled: enabled && typeof enabled === "object" && key in enabled ? !!enabled[key] : null,
    };
  });
  let name = null;
  try { name = /const NAME = "([^"]+)"/.exec(readFileSync(join(ROOT, "scripts", "build-plugin.mjs"), "utf8"))?.[1] || null; } catch { /* optional */ }
  return {
    claude: { found: !!installed, plugins },
    orchestrator: { buildScript: existsSync(join(ROOT, "scripts", "build-plugin.mjs")), command: "node scripts/build-plugin.mjs", name, version: libraryInfo().version },
  };
}

export function state() {
  const lib = libraryInfo();
  const projects = loadRegistry().projects.map((r) => ({ ...inspect(r.path, lib.version), added: r.added }));
  return { library: { version: lib.version, commit: lib.commit, root: ROOT }, registry: registryFile(), projects };
}

export function changelogFor(path) {
  const p = norm(path);
  const from = hasInstall(p) ? libraryInfo(join(p, ".agent-system")).version : "0.0.0";
  const to = libraryInfo().version;
  const f = join(ROOT, "CHANGELOG.md");
  return { from, to, notes: existsSync(f) ? changelogBetween(readFileSync(f, "utf8"), from, to) : "" };
}

// Inside Electron, process.execPath is the Electron binary: children must run it as plain Node.
export const childEnv = () => ({ ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) });

// A project that uses only one runtime must only get that runtime regenerated (e.g. Codex-only projects keep their own .claude/).
const targetArgs = (p) => {
  const r = inspect(p).runtimes || [];
  return r.length === 1 ? ["--target", r[0]] : [];
};

function run(label, script, args, log) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: childEnv(), windowsHide: true });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  log.push(`$ ${label}${out ? `\n${out}` : ""}`);
  return r.status === 0;
}

// Install the library into an existing project (and remember it). Never commits.
export function install(path, { profile } = {}) {
  const p = norm(path);
  const log = [];
  if (!existsSync(p)) return { ok: false, log: [`${p} does not exist`] };
  const sync = join(p, ".agent-system", "scripts");
  const ok = run("vendor-into", join(ROOT, "scripts", "vendor-into.mjs"), [p], log)
    && run("sync-agents", join(sync, "sync-agents.mjs"), ["--project", p, ...(profile ? ["--profile", profile] : [])], log)
    && run("validate-config", join(sync, "validate-config.mjs"), ["--project", p, ...targetArgs(p)], log);
  if (ok) register(p);
  return { ok, log };
}

// Update one project to this library's version. Refuses when generated files have local edits.
export function upgrade(path, { force = false } = {}) {
  const p = norm(path);
  const log = [];
  const before = inspect(p);
  if (before.status === "missing" || before.status === "not-installed") return { ok: false, path: p, log: [`not an installed project (${before.status})`] };
  if (before.status === "current" && !force) return { ok: true, path: p, from: before.version, to: before.version, log: ["already up to date"] };
  if (before.dirtyGenerated && !force) return { ok: false, path: p, from: before.version, log: [`generated files have uncommitted changes (${before.dirtyGenerated}) — commit or restore them first`] };
  const sync = join(p, ".agent-system", "scripts");
  const ok = run("vendor-into", join(ROOT, "scripts", "vendor-into.mjs"), [p], log)
    && run("sync-agents", join(sync, "sync-agents.mjs"), ["--project", p, ...targetArgs(p)], log)
    && run("validate-config", join(sync, "validate-config.mjs"), ["--project", p, ...targetArgs(p)], log);
  const after = inspect(p);
  let committed = false;
  // Opt-in: commits ONLY the generated orchestrator paths (commitGenerated), never anything else, never pushes.
  if (ok && after.version !== before.version && after.git && loadSettings().autoCommit === "auto") {
    const c = commitGenerated(p);
    log.push("auto-commit generated files", ...c.log);
    committed = !!c.ok && !!c.files;
  }
  return { ok, path: p, from: before.version, to: after.version, committed, log };
}

// Add the start-protocol blocks to CLAUDE.md / AGENTS.md (if present) and enable the session-context hook.
export function enableStartProtocol(path) {
  const p = norm(path);
  const log = [];
  if (!hasInstall(p)) return { ok: false, log: ["not an installed project"] };
  const block = "## Старт кожної сесії / гілки\n<!-- start-protocol:start -->\n<!-- start-protocol:end -->\n\n";
  for (const f of ["CLAUDE.md", "AGENTS.md"]) {
    const file = join(p, f);
    if (!existsSync(file)) { log.push(`${f}: absent — skipped`); continue; }
    const t = readFileSync(file, "utf8");
    if (t.includes("<!-- start-protocol:start -->")) { log.push(`${f}: markers already present`); continue; }
    const crlf = t.includes("\r\n");
    const text = t.replace(/\r\n/g, "\n");
    const m = /\n## /.exec(text);
    const next = m ? `${text.slice(0, m.index + 1)}${block}${text.slice(m.index + 1)}` : `${text.trimEnd()}\n\n${block}`;
    writeFileSync(file, crlf ? next.replace(/\n/g, "\r\n") : next);
    log.push(`${f}: markers added`);
  }
  const s = join(p, ".agent-system", "scripts");
  let ok = run("sync-agents", join(s, "sync-agents.mjs"), ["--project", p, ...targetArgs(p)], log);
  ok = ok && run("enable session-context (Claude)", join(s, "apply-hook-settings.mjs"), ["--project", p, "--apply", "--only", "session-context"], log);
  if (existsSync(join(p, ".codex"))) ok = ok && run("enable session-context (Codex)", join(s, "apply-hook-settings.mjs"), ["--project", p, "--codex", "--apply", "--only", "session-context"], log);
  return { ok, log };
}

export function newProject(dir, { name, profile = "full", summary } = {}) {
  const args = [join(ROOT, "scripts", "new-project.mjs"), norm(dir), "--profile", profile];
  if (name) args.push("--name", name);
  if (summary) args.push("--summary", summary);
  const r = spawnSync(process.execPath, args, { encoding: "utf8", env: childEnv(), windowsHide: true });
  const log = [`${r.stdout || ""}${r.stderr || ""}`.trim()];
  if (r.status === 0) register(dir);
  return { ok: r.status === 0, log };
}

// What the tray app / UI banner needs: outdated projects and whether a newer library release exists.
// Version of the desktop shell as built from this checkout (app/package.json) — the installed one may be older.
export function appShellVersion() {
  try { return JSON.parse(readFileSync(join(ROOT, "app", "package.json"), "utf8")).version || null; } catch { return null; }
}

export function check({ remote = true } = {}) {
  const lib = libraryInfo().version;
  const latestRemote = remote ? latestRemoteVersion() : null;
  const projects = loadRegistry().projects.map((r) => inspect(r.path, lib));
  return {
    library: lib,
    latestRemote,
    appUpdate: !!latestRemote && compareSemver(latestRemote, lib) > 0,
    appShell: appShellVersion(),
    total: projects.length,
    outdated: projects.filter((p) => p.status === "outdated").map((p) => ({ name: p.name, path: p.path, version: p.version })),
  };
}

// Update the library checkout itself (fast-forward only, clean tree only). Projects then show as outdated.
export function selfUpdate() {
  const log = [];
  const g = (...a) => { const r = spawnSync("git", a, { cwd: ROOT, encoding: "utf8" }); log.push(`$ git ${a.join(" ")}
${(r.stdout || "") + (r.stderr || "")}`.trim()); return r; };
  if (g("rev-parse", "--is-inside-work-tree").status !== 0) return { ok: false, log: [...log, "the library is not a git checkout"] };
  if (g("status", "--porcelain").stdout.trim()) return { ok: false, log: [...log, "the library folder has uncommitted changes — commit or stash them first"] };
  const before = libraryInfo().version;
  const r = g("pull", "--ff-only", REPO_URL, "main");
  return { ok: r.status === 0, from: before, to: libraryInfo().version, log };
}

// Commit only the generated orchestrator files (e.g. the result of a previous update) so the next update can run.
export function commitGenerated(path) {
  const p = norm(path);
  const o = inspect(p);
  if (!o.git) return { ok: false, log: ["not a git repository"] };
  const paths = generatedPaths(o.runtimes).filter((g) => existsSync(join(p, g)));
  const log = [];
  const g = (...a) => { const r = git(p, ...a); const out = (r.stdout || r.stderr || "").trim(); log.push(`$ git ${a.slice(0, 3).join(" ")}${out ? `\n${out}` : ""}`); return r; };
  g("add", "--", ...paths);
  const staged = git(p, "diff", "--cached", "--name-only", "--", ...paths).stdout.split("\n").filter(Boolean);
  if (!staged.length) return { ok: true, log: ["nothing to commit in generated files"] };
  const ident = git(p, "config", "user.email").stdout.trim() ? [] : ["-c", "user.name=agent-system", "-c", "user.email=agent-system@localhost"];
  const r = g(...ident, "-c", "core.autocrlf=false", "commit", "-q", "-m", `chore: agent-system v${o.version}`, "--", ...paths);
  return { ok: r.status === 0, files: staged.length, log };
}
