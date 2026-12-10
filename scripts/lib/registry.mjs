// Registry of projects that have the orchestrator installed + the operations the UI/CLI run on them.
// The registry lives OUTSIDE every project (default ~/.agent-system/registry.json, override with
// AGENT_SYSTEM_HOME) so it survives a project being deleted or moved. Nothing here commits or pushes.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { ROOT, loadAgents } from "./core.mjs";
import { vendorInto } from "./vendor.mjs";
import { createMissingInstructions } from "./instructions.mjs";
import { planUninstall, publicPlan, applyEdits, applyRemovals } from "./uninstall.mjs";
import { loadRoles, resolveRoles, projectRoles } from "./roles.mjs";
import { homeDir, homeSet, catalogRoles } from "./custom.mjs";
import { libraryInfo, compareSemver, latestRemoteVersion, REPO_URL } from "./version.mjs";
import { GENERATED_PATHS, changelogBetween } from "../update-agent-system.mjs";

export const registryFile = () => join(homeDir(), "registry.json");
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

// Dry run of uninstalling the orchestrator: reads only.
export const uninstallPlan = (path) => publicPlan(planUninstall(path));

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

// The roles choice is project config that must travel with the generated agents, so the dirty check and commits include it.
const ROLES_FILE = ".ai/agent-roles";
// "" = unchanged, absent or ignored; else its porcelain line (untracked, modified or deleted).
const rolesStatus = (p) => git(p, "status", "--porcelain", "--untracked-files=all", "--", ROLES_FILE).stdout || "";

// Codex output that shares its folders with the user's own files (.agents/skills may hold their skills),
// so it is picked file by file and stays out of GENERATED_PATHS, whose folders may be rolled back whole.
const EXTRA_PATHS = [".agents/skills", ".codex/hooks", ".codex/hooks.available.json"];
const GEN_MARK = "x-generated-from:"; // written into every generated Codex skill

function codexExtras(p, runtimes) {
  if (!runtimes.includes("codex")) return [];
  const r = git(p, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", ...EXTRA_PATHS);
  const generated = (file) => {
    if (file === ".codex/hooks.available.json" || /^\.codex\/hooks\/.+\.mjs$/.test(file)) return true;
    if (!/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(file)) return false;
    // a deleted skill is judged by what was committed
    const text = existsSync(join(p, file)) ? readFileSync(join(p, file), "utf8") : git(p, "show", `HEAD:${file}`).stdout || "";
    return text.includes(GEN_MARK);
  };
  return (r.stdout || "").split("\0").filter(Boolean).map((l) => ({ state: l.slice(0, 2), file: l.slice(3) })).filter((x) => generated(x.file));
}

// What commitGenerated(Async) commits. A deletion that is already staged cannot be `git add`ed again.
function commitPaths(p, runtimes) {
  const paths = generatedPaths(runtimes).filter((g) => existsSync(join(p, g)));
  const extras = codexExtras(p, runtimes);
  const s = rolesStatus(p);
  const roles = s ? [ROLES_FILE] : [];
  const settings = runtimes.includes("claude") && onlyOurHooksChanged(p) ? [SETTINGS_FILE] : [];
  return {
    paths: [...paths, ...extras.map((x) => x.file), ...roles, ...settings],
    addPaths: [...paths, ...extras.filter((x) => x.state !== "D ").map((x) => x.file), ...(s.startsWith("D ") ? [] : roles), ...settings],
  };
}

// .claude/settings.json is the user's file: it goes into our commit only when nothing but the hooks this app wires differs from HEAD.
const SETTINGS_FILE = ".claude/settings.json";
const OUR_HOOK = /\.claude\/hooks\/(session-context|agent-run-log)\.mjs/;
function withoutOurHooks(text) {
  const o = JSON.parse(text);
  for (const [event, entries] of Object.entries(o.hooks || {})) {
    o.hooks[event] = entries.filter((e) => !(e.hooks || []).every((h) => OUR_HOOK.test(h.command || "")));
    if (!o.hooks[event].length) delete o.hooks[event];
  }
  if (o.hooks && !Object.keys(o.hooks).length) delete o.hooks;
  if (o.worktree) delete o.worktree.baseRef;
  if (o.worktree && !Object.keys(o.worktree).length) delete o.worktree;
  return JSON.stringify(o);
}
function onlyOurHooksChanged(p) {
  if (!(git(p, "status", "--porcelain", "--untracked-files=all", "--", SETTINGS_FILE).stdout || "").trim()) return false;
  try {
    const head = git(p, "show", `HEAD:./${SETTINGS_FILE}`);
    return withoutOurHooks(head.status === 0 ? head.stdout : "{}") === withoutOurHooks(readFileSync(join(p, SETTINGS_FILE), "utf8"));
  } catch { return false; }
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
  // works for a repository with no commits yet too (HEAD is unborn there, so rev-parse HEAD would fail)
  o.git = git(p, "rev-parse", "--is-inside-work-tree").stdout.trim() === "true";
  if (o.git) {
    const br = git(p, "symbolic-ref", "--short", "-q", "HEAD");
    o.branch = br.status === 0 ? br.stdout.trim() : "(detached)";
    o.dirtyGenerated = git(p, "status", "--porcelain", "--untracked-files=no", "--", ...generatedPaths(o.runtimes)).stdout.split("\n").filter(Boolean).length + (rolesStatus(p) ? 1 : 0);
    const extras = codexExtras(p, o.runtimes);
    o.dirtyGenerated += extras.filter((x) => x.state !== "??").length;
    o.newGenerated = extras.length - extras.filter((x) => x.state !== "??").length;
    o.dirtyTotal = git(p, "status", "--porcelain").stdout.split("\n").filter(Boolean).length;
  }
  o.protocol = { claude: protocolState(join(p, "CLAUDE.md")), codex: protocolState(join(p, "AGENTS.md")) };
  o.sessionHook = hookEnabled(p) || existsSync(join(p, ".codex", "hooks.json"));
  o.roles = projectRoles(p);
  try { o.profile = readFileSync(join(p, ".ai", "agent-profile"), "utf8").trim() || null; } catch { o.profile = null; }
  return o;
}

// Roles + presets + what each library agent brings, read from the same sources sync-agents uses.
export function rolesCatalog() {
  let custom = { agents: [], roles: {} }, customError;
  try { custom = homeSet(); } catch (e) { customError = e.message; } // built-ins stay usable
  const own = new Set(custom.agents.map((a) => a.id));
  const agents = {};
  for (const { data: d } of [...loadAgents().agents, ...custom.agents]) {
    agents[d.id] = {
      description: d.summary,
      skills: [...new Set([...(d.skills || []), ...(d.preload_skills || [])])],
      model: d.default_model_tier,
      ...(d.runtime_hints?.effort && { effort: d.runtime_hints.effort }),
      ...(d.handoff_targets?.length && { handoffs: d.handoff_targets }),
      ...(own.has(d.id) && { custom: true }),
    };
  }
  return { ...loadRoles(custom), agents, ...(customError && { customError }) };
}

// Validates a roles param (array of ids). Returns the cleaned array; throws on unknown ids.
function checkRoles(roles) {
  if (roles === undefined || roles === null) return [];
  if (!Array.isArray(roles) || !roles.every(isStr)) throw new Error("roles must be an array of role ids");
  resolveRoles(roles, catalogRoles());
  return roles;
}

// sync-agents roster args: roles (if any) take precedence over the profile.
const rosterArgs = (roles, profile) => (roles.length ? ["--roles", roles.join(",")] : profile ? ["--profile", profile] : []);

export const settingsFile = () => join(homeDir(), "settings.json");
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
export function install(path, { profile, roles } = {}) {
  const p = norm(path);
  const log = [];
  if (!existsSync(p)) return { ok: false, log: [`${p} does not exist`] };
  let rs;
  try { rs = checkRoles(roles); } catch (e) { return { ok: false, log: [String(e.message)] }; }
  const sync = join(p, ".agent-system", "scripts");
  const ok = run("vendor-into", join(ROOT, "scripts", "vendor-into.mjs"), [p], log)
    && run("sync-agents", join(sync, "sync-agents.mjs"), ["--project", p, ...rosterArgs(rs, profile)], log)
    && run("validate-config", join(sync, "validate-config.mjs"), ["--project", p, ...targetArgs(p)], log);
  if (ok) register(p);
  return { ok, log };
}

// Update one project to this library's version. force = re-copy even when the version is the same;
// overwriteDirty = also overwrite uncommitted edits in generated files (otherwise refused).
export function upgrade(path, { force = false, overwriteDirty = false } = {}) {
  const p = norm(path);
  const log = [];
  const before = inspect(p);
  if (before.status === "missing" || before.status === "not-installed") return { ok: false, path: p, log: [`not an installed project (${before.status})`] };
  if (before.status === "current" && !force) return { ok: true, path: p, from: before.version, to: before.version, log: ["already up to date"] };
  if (before.dirtyGenerated && !overwriteDirty) return { ok: false, path: p, from: before.version, log: [`generated files have uncommitted changes (${before.dirtyGenerated}) — commit or restore them first`] };
  const sync = join(p, ".agent-system", "scripts");
  const ok = run("vendor-into", join(ROOT, "scripts", "vendor-into.mjs"), [p], log)
    && run("sync-agents", join(sync, "sync-agents.mjs"), ["--project", p, ...targetArgs(p)], log)
    && run("validate-config", join(sync, "validate-config.mjs"), ["--project", p, ...targetArgs(p)], log);
  const after = inspect(p);
  let committed = false;
  // Opt-in: commits ONLY the generated orchestrator paths (commitGenerated), never anything else, never pushes.
  if (ok && (after.version !== before.version || force) && after.git && loadSettings().autoCommit === "auto") {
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
  addProtocolMarkers(p, log);
  const s = join(p, ".agent-system", "scripts");
  let ok = run("sync-agents", join(s, "sync-agents.mjs"), ["--project", p, ...targetArgs(p)], log);
  ok = ok && run("enable hooks (Claude)", join(s, "apply-hook-settings.mjs"), ["--project", p, "--apply", "--only", "session-context,agent-run-log"], log);
  if (existsSync(join(p, ".codex"))) ok = ok && run("enable session-context (Codex)", join(s, "apply-hook-settings.mjs"), ["--project", p, "--codex", "--apply", "--only", "session-context"], log);
  return { ok, log };
}

function addProtocolMarkers(p, log) {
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
}

export function newProject(dir, { name, profile = "full", summary, roles } = {}) {
  let rs;
  try { rs = checkRoles(roles); } catch (e) { return { ok: false, log: [String(e.message)] }; }
  const args = [join(ROOT, "scripts", "new-project.mjs"), norm(dir), "--profile", profile, ...(rs.length ? ["--roles", rs.join(",")] : [])];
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

const EOL_ONLY = "nothing to commit in generated files: only line endings differed";

// Commit only the generated orchestrator files (e.g. the result of a previous update) so the next update can run.
export function commitGenerated(path) {
  const p = norm(path);
  const o = inspect(p);
  if (!o.git) return { ok: false, log: ["not a git repository"] };
  const { paths, addPaths } = commitPaths(p, o.runtimes);
  const log = [];
  const g = (...a) => { const r = git(p, ...a); const out = (r.stdout || r.stderr || "").trim(); log.push(`$ git ${a.slice(0, 3).join(" ")}${out ? `\n${out}` : ""}`); return r; };
  g("add", "--", ...addPaths);
  const staged = git(p, "diff", "--cached", "--name-only", "--", ...paths).stdout.split("\n").filter(Boolean);
  if (!staged.length) return { ok: true, log: ["nothing to commit in generated files"] };
  const ident = git(p, "config", "user.email").stdout.trim() ? [] : ["-c", "user.name=agent-system", "-c", "user.email=agent-system@localhost"];
  // A repository with no commits yet cannot do a partial (pathspec) commit: commit the index, but only if it holds nothing but our files.
  const hasHead = git(p, "rev-parse", "--verify", "-q", "HEAD").status === 0;
  if (!hasHead && !git(p, "diff", "--cached", "--name-only").stdout.split("\n").filter(Boolean).every((x) => staged.includes(x))) return { ok: false, log: [...log, "the repository has no commits yet and other files are staged — commit them first"] };
  const r = g(...ident, "-c", "core.autocrlf=false", "commit", "-q", "-m", `chore: agent-system v${o.version}`, ...(hasHead ? ["--", ...paths] : []));
  // "git add" follows the project's line-ending settings, the commit does not: what was staged may differ
  // from the last commit in line endings only. Then there is nothing to commit, only a stale index.
  if (r.status !== 0 && hasHead) {
    g("reset", "-q", "--", ...paths);
    if (!git(p, "status", "--porcelain", "--untracked-files=all", "--", ...paths).stdout.trim()) return { ok: true, log: [...log, EOL_ONLY] };
    g("add", "--", ...addPaths);
  }
  return { ok: r.status === 0, files: staged.length, log };
}

// ---------------------------------------------------------------------------------------------
// Background jobs: the same operations as above, but non-blocking and with step-by-step progress.
// Kept in memory (last 20). Children run via async spawn; vendoring yields between files.
// ---------------------------------------------------------------------------------------------
const jobs = new Map();
const fracs = new WeakMap(); // running step -> 0..1 credit toward `percent`
let jobSeq = 0;

function spawnA(cmd, args, { cwd, onLine } = {}) {
  return new Promise((done) => {
    let stdout = "", stderr = "", buf = "";
    let c;
    try { c = spawn(cmd, args, { cwd, env: childEnv(), windowsHide: true }); } catch (e) { return done({ status: 1, stdout, stderr: String(e.message), out: String(e.message) }); }
    c.stdout.on("data", (d) => {
      const s = d.toString();
      stdout += s;
      if (!onLine) return;
      buf += s;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    });
    c.stderr.on("data", (d) => { stderr += d.toString(); });
    c.on("error", (e) => done({ status: 1, stdout, stderr: stderr + e.message, out: `${stdout}${stderr}${e.message}` }));
    c.on("close", (code) => { if (onLine && buf) onLine(buf); done({ status: code, stdout, stderr, out: `${stdout}${stderr}` }); });
  });
}
const gitA = (cwd, ...args) => spawnA("git", args, { cwd });
const lastLine = (t) => String(t || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "";

export async function commitGeneratedAsync(path) {
  const p = norm(path);
  const o = inspect(p);
  if (!o.git) return { ok: false, log: ["not a git repository"] };
  const { paths, addPaths } = commitPaths(p, o.runtimes);
  const log = [];
  const g = async (...a) => { const r = await gitA(p, ...a); const out = (r.stdout || r.stderr || "").trim(); log.push(`$ git ${a.slice(0, 3).join(" ")}${out ? `\n${out}` : ""}`); return r; };
  await g("add", "--", ...addPaths);
  const staged = (await gitA(p, "diff", "--cached", "--name-only", "--", ...paths)).stdout.split("\n").filter(Boolean);
  if (!staged.length) return { ok: true, log: ["nothing to commit in generated files"] };
  const ident = (await gitA(p, "config", "user.email")).stdout.trim() ? [] : ["-c", "user.name=agent-system", "-c", "user.email=agent-system@localhost"];
  const hasHead = (await gitA(p, "rev-parse", "--verify", "-q", "HEAD")).status === 0;
  if (!hasHead && !(await gitA(p, "diff", "--cached", "--name-only")).stdout.split("\n").filter(Boolean).every((x) => staged.includes(x))) return { ok: false, log: [...log, "the repository has no commits yet and other files are staged — commit them first"] };
  const r = await g(...ident, "-c", "core.autocrlf=false", "commit", "-q", "-m", `chore: agent-system v${o.version}`, ...(hasHead ? ["--", ...paths] : []));
  if (r.status !== 0 && hasHead) { // see commitGenerated
    await g("reset", "-q", "--", ...paths);
    if (!(await gitA(p, "status", "--porcelain", "--untracked-files=all", "--", ...paths)).stdout.trim()) return { ok: true, log: [...log, EOL_ONLY] };
    await g("add", "--", ...addPaths);
  }
  return { ok: r.status === 0, files: staged.length, log };
}

const GEN = "Генерація агентів і навичок";
const VENDOR_LABELS = ["Перевірка проєкту та незакомічених змін", "Видалення старих файлів оркестратора", "Встановлення нових файлів оркестратора", `${GEN} (Claude / Codex)`, "Перевірка конфігурації"];
const COMMIT_STEP = "Автокоміт згенерованих файлів";
const NEW_LABELS = ["Створення папки та git init", "Встановлення файлів оркестратора", GEN, "Перевірка конфігурації", "Перший коміт"];
const PROTOCOL_LABELS = ["Додавання маркерів у CLAUDE.md / AGENTS.md", GEN, "Увімкнення хука session-context"];
const ROLES_LABELS = [VENDOR_LABELS[0], "Оновлення копії бібліотеки в проєкті", "Оновлення складу агентів", "Видалення зайвих файлів агентів", "Перевірка конфігурації"];
const DOCS_STEP = "Створення CLAUDE.md та AGENTS.md";
const DOCS_LABELS = [VENDOR_LABELS[0], "Оновлення копії бібліотеки в проєкті", DOCS_STEP, GEN, "Увімкнення хука session-context"];
const UNINSTALL_LABELS = ["Перевірка проєкту та незакомічених змін", "Прибирання записів оркестратора з налаштувань і CLAUDE.md / AGENTS.md", "Видалення файлів оркестратора", "Прибирання проєкту зі списку"];
const COMMIT_LABELS =["Коміт згенерованих файлів оркестратора"];

function touch(job) {
  let n = 0;
  for (const s of job.steps) n += s.status === "done" || s.status === "skipped" ? 1 : s.status === "running" ? fracs.get(s) || 0 : 0;
  job.percent = job.status === "running" ? Math.min(99, Math.floor((100 * n) / (job.steps.length || 1))) : 100;
  const r = job.steps.find((s) => s.status === "running");
  if (r) job.current = { project: r.project, label: r.label };
}
function st(job, i, status, detail) {
  const s = job.steps[i];
  s.status = status;
  if (detail !== undefined) s.detail = detail;
  touch(job);
}
function skip(job, from, to) {
  for (let i = from; i <= to; i++) if (job.steps[i].status === "pending") job.steps[i].status = "skipped";
  touch(job);
}

// Runs one child step: marks it running/done/error (detail = last output line on failure), skips the rest of the project on failure.
async function stepRun(job, i, last, label, script, args, emit) {
  st(job, i, "running");
  const r = await spawnA(process.execPath, [script, ...args]);
  const out = r.out.trim();
  emit(`$ ${label}${out ? `\n${out}` : ""}`);
  if (r.status === 0) { st(job, i, "done"); return true; }
  st(job, i, "error", lastLine(out) || `${label} failed`);
  skip(job, i + 1, last);
  return false;
}

const dirtyMessage = (n) => `є незакомічені зміни в згенерованих файлах (${n}) — спершу закомітьте їх («Дії» → «Закомітити оновлення») або відкотіть`;

function copyTree(from, to) {
  if (!statSync(from).isDirectory()) { mkdirSync(dirname(to), { recursive: true }); return copyFileSync(from, to); }
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) copyTree(join(from, f), join(to, f));
}

// Copy of everything vendoring + sync-agents may write, so a failed job can put the project back.
function snapshot(p, runtimes) {
  const dir = mkdtempSync(join(tmpdir(), "agent-system-backup-"));
  const paths = [...generatedPaths(runtimes), ".codex/hooks", ".codex/hooks.available.json", ".agents/skills", "AGENTS.md", "CLAUDE.md", ROLES_FILE];
  for (const x of paths) if (existsSync(join(p, x))) copyTree(join(p, x), join(dir, x));
  const drop = () => rmSync(dir, { recursive: true, force: true });
  const restore = () => {
    const errors = [];
    for (const x of paths) {
      try {
        rmSync(join(p, x), { recursive: true, force: true });
        if (existsSync(join(dir, x))) copyTree(join(dir, x), join(p, x));
      } catch (e) { errors.push(`${x}: ${e.message}`); }
    }
    if (errors.length) return `не вдалося повністю відновити файли (копія збережена: ${dir})\n${errors.join("\n")}`;
    drop();
    return "зміни відкочено, проєкт лишився як був";
  };
  return { restore, drop };
}

// install (profile) / upgrade (force, autoCommit) of ONE project; steps base..base+4 (+5 with the auto-commit step).
async function vendorFlow(job, base, p, { install = false, profile, roles = [], force = false, autoCommit = false }) {
  const last = base + (autoCommit ? 5 : 4);
  const log = [];
  const emit = (m) => { log.push(m); job.log.push(m); };
  const finish = (res) => { job.results.push({ ...res, log }); return res.ok; };
  const fail = (i, reason, res) => { st(job, i, "error", reason); skip(job, i + 1, last); emit(reason); return finish({ ok: false, ...res }); };
  st(job, base, "running");
  let before = null;
  if (install) {
    if (!existsSync(p)) return fail(base, `${p} does not exist`, {});
  } else {
    before = inspect(p);
    if (before.status === "missing" || before.status === "not-installed") return fail(base, `not an installed project (${before.status})`, { path: p });
    if (before.status === "current" && !force) {
      st(job, base, "done", "already up to date");
      skip(job, base + 1, last);
      emit("already up to date");
      return finish({ ok: true, path: p, from: before.version, to: before.version });
    }
    if (before.dirtyGenerated) return fail(base, dirtyMessage(before.dirtyGenerated), { path: p, from: before.version });
  }
  st(job, base, "done");

  st(job, base + 1, "running");
  const vlog = [];
  try {
    await vendorInto(p, {
      log: (m) => vlog.push(m),
      onProgress: ({ phase, done, total }) => {
        if (phase === "remove") return;
        const s = job.steps[base + 2];
        if (job.steps[base + 1].status === "running") { st(job, base + 1, "done"); st(job, base + 2, "running"); }
        s.detail = `${done} з ${total} файлів`;
        fracs.set(s, total ? done / total : 1);
        touch(job);
      },
    });
  } catch (e) {
    const i = job.steps[base + 2].status === "running" ? base + 2 : base + 1;
    return fail(i, String(e.message || e), install ? {} : { path: p, from: before.version });
  }
  if (job.steps[base + 1].status === "running") st(job, base + 1, "done");
  st(job, base + 2, "done");
  emit(`$ vendor-into\n${vlog.join("\n")}`);

  const sync = join(p, ".agent-system", "scripts");
  let ok = await stepRun(job, base + 3, last, "sync-agents", join(sync, "sync-agents.mjs"), ["--project", p, ...(install ? rosterArgs(roles, profile) : targetArgs(p))], emit);
  ok = ok && await stepRun(job, base + 4, last, "validate-config", join(sync, "validate-config.mjs"), ["--project", p, ...targetArgs(p)], emit);
  if (ok) await enableRunLog(p, emit);
  if (install) {
    if (ok) register(p);
    return finish({ ok });
  }
  const after = inspect(p);
  let committed = false;
  if (autoCommit) {
    if (ok && (after.version !== before.version || force) && after.git) {
      st(job, last, "running");
      const c = await commitGeneratedAsync(p);
      emit(["auto-commit generated files", ...c.log].join("\n"));
      committed = !!c.ok && !!c.files;
      if (c.ok) st(job, last, "done", c.files ? `${c.files} файлів` : "нічого комітити");
      else st(job, last, "error", lastLine(c.log.join("\n")) || "commit failed");
    } else skip(job, last, last);
  }
  return finish({ ok, path: p, from: before.version, to: after.version, committed });
}

async function protocolFlow(job, p) {
  const log = [];
  const emit = (m) => { log.push(m); job.log.push(m); };
  if (!hasInstall(p)) {
    st(job, 0, "error", "not an installed project");
    skip(job, 1, 2);
    emit("not an installed project");
    return job.results.push({ ok: false, log });
  }
  st(job, 0, "running");
  const mlog = [];
  addProtocolMarkers(p, mlog);
  mlog.forEach(emit);
  st(job, 0, "done");
  const s = join(p, ".agent-system", "scripts");
  let ok = await stepRun(job, 1, 2, "sync-agents", join(s, "sync-agents.mjs"), ["--project", p, ...targetArgs(p)], emit);
  if (ok) {
    st(job, 2, "running");
    const error = await enableSessionHook(p, emit);
    ok = !error;
    st(job, 2, ok ? "done" : "error", error || undefined);
  }
  job.results.push({ ok, log });
}

// Enables the session-context hook; returns an error line, or null.
async function enableSessionHook(p, emit) {
  const script = join(p, ".agent-system", "scripts", "apply-hook-settings.mjs");
  const runs = [["enable hooks (Claude)", ["--project", p, "--apply", "--only", "session-context,agent-run-log"]]];
  if (existsSync(join(p, ".codex"))) runs.push(["enable session-context (Codex)", ["--project", p, "--codex", "--apply", "--only", "session-context"]]);
  for (const [label, args] of runs) {
    const r = await spawnA(process.execPath, [script, ...args]);
    const out = r.out.trim();
    emit(`$ ${label}${out ? `\n${out}` : ""}`);
    if (r.status !== 0) return lastLine(out) || `${label} failed`;
  }
  return null;
}

// Turns on the agent run log (.ai/logs/agent-runs.jsonl) in a Claude project; a failure is reported but never fails the job.
async function enableRunLog(p, emit) {
  if (!existsSync(join(p, ".claude", "agent-system.json"))) return;
  const r = await spawnA(process.execPath, [join(p, ".agent-system", "scripts", "apply-hook-settings.mjs"), "--project", p, "--apply", "--only", "agent-run-log"]);
  const out = r.out.trim();
  emit(`$ enable agent-run-log${out ? `\n${out}` : ""}`);
}

// Creates the absent CLAUDE.md / AGENTS.md; existing files are left alone.
function createDocs(p, emit) {
  const created = createMissingInstructions(p, { name: basename(p), version: libraryInfo(join(p, ".agent-system")).version });
  emit(created.length ? `Створено: ${created.join(", ")}` : "CLAUDE.md та AGENTS.md уже є — не змінюються");
  return created;
}

// Can the vendored copy fill the start-protocol blocks and enable the hook for these runtimes?
function tooOldForDocs(p, runtimes) {
  const has = (file, text) => { try { return readFileSync(join(p, ".agent-system", file), "utf8").includes(text); } catch { return false; } };
  return !has("workflow/rules/start-protocol.md", "") || !has("adapters/codex/generate.mjs", "start-protocol") || !has("scripts/apply-hook-settings.mjs", "--only")
    || (runtimes.join() === "claude" && !has("scripts/sync-agents.mjs", "syncRuleBlocks"));
}

// «Створити CLAUDE.md та AGENTS.md»: refresh a too old copy, create, add protocol markers, sync, enable the hook.
async function docsFlow(job, p) {
  const log = [];
  const emit = (m) => { log.push(m); job.log.push(m); };
  const last = DOCS_LABELS.length - 1;
  const fail = (i, reason) => { st(job, i, "error", reason); skip(job, i + 1, last); emit(reason); job.results.push({ ok: false, path: p, log }); };
  if (!hasInstall(p)) return fail(0, "not an installed project");
  st(job, 0, "running");
  const before = inspect(p);
  if (before.dirtyGenerated) return fail(0, dirtyMessage(before.dirtyGenerated)); // sync would overwrite those edits
  const refresh = before.status !== "ahead" && tooOldForDocs(p, before.runtimes);
  const backup = snapshot(p, before.runtimes);
  st(job, 0, "done");
  let at = 1;
  try {
    if (refresh) {
      st(job, 1, "running");
      const vlog = [];
      await vendorInto(p, { log: (m) => vlog.push(m) });
      emit(`$ vendor-into\n${vlog.join("\n")}`);
      st(job, 1, "done");
    } else st(job, 1, "skipped", "не потрібно");
    st(job, at = 2, "running");
    const created = createDocs(p, emit);
    addProtocolMarkers(p, { push: emit });
    st(job, 2, "done", created.join(", ") || "файли вже є");
    const scripts = join(p, ".agent-system", "scripts");
    const targets = targetArgs(p);
    const ok = await stepRun(job, at = 3, last, "sync-agents", join(scripts, "sync-agents.mjs"), ["--project", p, ...targets], emit)
      && (!refresh || await stepRun(job, 3, last, "validate-config", join(scripts, "validate-config.mjs"), ["--project", p, ...targets], emit));
    if (!ok) {
      emit(backup.restore());
      return job.results.push({ ok: false, path: p, log });
    }
  } catch (e) {
    emit(backup.restore());
    return fail(at, String(e.message || e));
  }
  backup.drop();
  st(job, last, "running");
  const error = await enableSessionHook(p, emit);
  st(job, last, error ? "error" : "done", error || undefined);
  job.results.push({ ok: !error, path: p, log });
}

// The optional last step of "install": only when something was created is there anything to sync or enable.
async function installDocs(job, i, p) {
  const res = job.results[0];
  const emit = (m) => { res.log.push(m); job.log.push(m); };
  st(job, i, "running");
  let error = null, created = [];
  try {
    created = createDocs(p, emit);
    if (created.length) {
      const r = await spawnA(process.execPath, [join(p, ".agent-system", "scripts", "sync-agents.mjs"), "--project", p, ...targetArgs(p)]);
      emit(`$ sync-agents\n${r.out.trim()}`);
      error = r.status === 0 ? await enableSessionHook(p, emit) : lastLine(r.out) || "sync-agents failed";
    }
  } catch (e) { error = String(e.message || e); }
  if (error) res.ok = false;
  st(job, i, error ? "error" : "done", error || created.join(", ") || "файли вже є");
}

// A warning when p is a subfolder of a git repository, else null.
function subfolderWarning(p) {
  const r = git(p, "rev-parse", "--show-toplevel", "--show-prefix");
  if (r.status !== 0) return null;
  const [root, prefix] = r.stdout.split("\n");
  return prefix ? `Увага: ${p} — підпапка репозиторію git (${norm(root)}). Codex чи Claude, відкриті в корені репозиторію, не побачать агентів: відкривайте саме цю папку.` : null;
}

async function newFlow(job, dir, { name, profile = "full", summary, roles = [] }) {
  const args = [join(ROOT, "scripts", "new-project.mjs"), dir, "--profile", profile, ...(roles.length ? ["--roles", roles.join(",")] : [])];
  if (name) args.push("--name", name);
  if (summary) args.push("--summary", summary);
  const marks = [/^• git init/, /^• vendoring/, /^• sync/, /^• validating/, /^• first commit/];
  st(job, 0, "running");
  const r = await spawnA(process.execPath, args, {
    onLine: (line) => {
      const k = marks.findIndex((m) => m.test(line));
      if (k < 0) return;
      for (let i = 0; i < k; i++) if (job.steps[i].status !== "done") st(job, i, "done");
      st(job, k, "running");
    },
  });
  const out = r.out.trim();
  job.log.push(out);
  if (r.status === 0) {
    job.steps.forEach((s, i) => { if (s.status !== "done") st(job, i, "done"); });
    register(dir);
  } else {
    const i = job.steps.findIndex((s) => s.status === "running");
    const msg = out.split("\n").find((l) => l.startsWith("✗")) || lastLine(out) || "new-project failed";
    st(job, i < 0 ? 0 : i, "error", msg);
    skip(job, 0, job.steps.length - 1);
  }
  job.results.push({ ok: r.status === 0, log: [out] });
}

// Change a project's roles: refresh the vendored library (an old copy may not know the chosen role, even with
// an unchanged VERSION), sync-agents --roles (removes stale generated files), validate. All or nothing.
async function rolesFlow(job, p, roles, autoCommit) {
  const log = [];
  const emit = (m) => { log.push(m); job.log.push(m); };
  const last = autoCommit ? 5 : 4;
  const fail = (i, reason) => { st(job, i, "error", reason); skip(job, i + 1, last); emit(reason); job.results.push({ ok: false, path: p, log }); };
  if (!hasInstall(p)) return fail(0, "not an installed project");
  st(job, 0, "running");
  const before = inspect(p);
  if (before.dirtyGenerated) return fail(0, dirtyMessage(before.dirtyGenerated));
  const targets = targetArgs(p);
  const backup = snapshot(p, before.runtimes);
  st(job, 0, "done");
  const rollback = (i, reason) => { emit(backup.restore()); fail(i, reason); };
  let at = 1;
  try {
    // a copy newer than this library is left alone: refreshing would downgrade it
    if (before.status === "ahead") st(job, 1, "skipped", "копія в проєкті новіша за бібліотеку");
    else {
      st(job, 1, "running");
      const vlog = [];
      await vendorInto(p, { log: (m) => vlog.push(m) });
      emit(`$ vendor-into\n${vlog.join("\n")}`);
      st(job, 1, "done");
    }
    const scripts = join(p, ".agent-system", "scripts");
    st(job, at = 2, "running");
    const r = await spawnA(process.execPath, [join(scripts, "sync-agents.mjs"), "--project", p, "--roles", roles.length ? roles.join(",") : "none", ...targets]);
    const out = r.out.trim();
    emit(`$ sync-agents${out ? `\n${out}` : ""}`);
    if (r.status !== 0) return rollback(2, lastLine(out) || "sync-agents failed");
    st(job, 2, "done");
    const removed = out.split("\n").filter((l) => /^\s*- delete /.test(l)).length;
    st(job, 3, "done", removed ? `${removed} файлів` : "нічого видаляти");
    at = 4;
    if (!await stepRun(job, 4, last, "validate-config", join(scripts, "validate-config.mjs"), ["--project", p, ...targets], emit)) {
      emit(backup.restore());
      return job.results.push({ ok: false, path: p, log });
    }
  } catch (e) {
    return rollback(at, String(e.message || e));
  }
  backup.drop();
  await enableRunLog(p, emit);
  let committed = false;
  if (autoCommit) {
    if (inspect(p).git) {
      st(job, last, "running");
      const c = await commitGeneratedAsync(p);
      emit(["auto-commit generated files", ...c.log].join("\n"));
      committed = !!c.ok && !!c.files;
      if (c.ok) st(job, last, "done", c.files ? `${c.files} файлів` : "нічого комітити");
      else st(job, last, "error", lastLine(c.log.join("\n")) || "commit failed");
    } else skip(job, last, last);
  }
  job.results.push({ ok: true, path: p, roles: roles.length ? roles : null, committed, log });
}

async function commitFlow(job, p) {
  st(job, 0, "running");
  const res = await commitGeneratedAsync(p);
  job.log.push(...res.log);
  job.results.push(res);
  if (res.ok) st(job, 0, "done", res.files ? `${res.files} файлів` : "нічого комітити");
  else st(job, 0, "error", lastLine(res.log.join("\n")) || "commit failed");
}

// Remove the orchestrator from a project and forget it. The plan is rebuilt here; nothing is committed.
async function uninstallFlow(job, p, allowDirty) {
  const log = [];
  const emit = (m) => { log.push(m); job.log.push(m); };
  const fail = (i, reason) => { st(job, i, "error", reason); skip(job, i + 1, 3); emit(reason); job.results.push({ ok: false, path: p, log }); };
  st(job, 0, "running");
  let plan;
  try { plan = planUninstall(p); } catch (e) { return fail(0, String(e.message || e)); }
  if (plan.dirty.length && !allowDirty) return fail(0, `Є незакомічені зміни в згенерованих файлах (${plan.dirty.length}): ${plan.dirty.slice(0, 5).join(", ")}. Закомітьте або відкотіть їх, чи позначте «Видалити попри незакомічені зміни».`);
  st(job, 0, "done");
  st(job, 1, "running");
  const editErrors = applyEdits(plan);
  for (const e of plan.edit) emit(`Змінено ${e.file}: ${e.what.join(", ")}`);
  if (editErrors.length) return fail(1, `Не вдалося змінити: ${editErrors.join("; ")}`);
  st(job, 1, "done", `${plan.edit.length} файлів`);
  st(job, 2, "running");
  const errors = applyRemovals(plan);
  if (errors.length) return fail(2, `Не вдалося видалити: ${errors.join("; ")}`);
  st(job, 2, "done", `${plan.remove.length} файлів`);
  emit(`Видалено файлів: ${plan.remove.length}. Нічого не закомічено.`);
  if (plan.keep.length) emit(`Залишено:\n${plan.keep.map((k) => `  ${k.file} — ${k.why}`).join("\n")}`);
  st(job, 3, "running");
  forget(p);
  st(job, 3, "done");
  job.results.push({ ok: true, path: p, log });
}

const isStr = (v) => typeof v === "string" && v.trim() !== "";

// kind: uninstall {path, allowDirty?} | upgrade {paths, force?} | docs {path} | install {path, profile?, roles?, createDocs?} | new {dir, name?, profile?, roles?, summary?} | roles {path, roles} | protocol {path} | commit {path}
// Throws on invalid input. onDone (optional) runs once when the job has finished.
export function startJob(kind, params = {}, { onDone } = {}) {
  const proj = (p) => basename(norm(p));
  let defs, run;
  if (kind === "upgrade") {
    if (!Array.isArray(params.paths) || !params.paths.length || !params.paths.every(isStr)) throw new Error("paths must be a non-empty array of strings");
    const paths = params.paths.map(norm);
    const autoCommit = loadSettings().autoCommit === "auto";
    const labels = autoCommit ? [...VENDOR_LABELS, COMMIT_STEP] : VENDOR_LABELS;
    defs = paths.flatMap((p) => labels.map((label) => ({ project: proj(p), label })));
    run = async (job) => { for (let k = 0; k < paths.length; k++) await vendorFlow(job, k * labels.length, paths[k], { force: !!params.force, autoCommit }); };
  } else if (kind === "install") {
    if (!isStr(params.path)) throw new Error("path is required");
    const p = norm(params.path);
    const docs = params.createDocs === true;
    defs = (docs ? [...VENDOR_LABELS, DOCS_STEP] : VENDOR_LABELS).map((label) => ({ project: proj(p), label }));
    const roles = checkRoles(params.roles);
    run = async (job) => {
      const warning = existsSync(p) ? subfolderWarning(p) : null;
      if (warning) { job.warning = warning; job.log.push(warning); }
      const ok = await vendorFlow(job, 0, p, { install: true, profile: params.profile, roles });
      if (warning) job.results[0].log.unshift(warning);
      if (ok && docs) await installDocs(job, VENDOR_LABELS.length, p);
    };
  } else if (kind === "new") {
    if (!isStr(params.dir)) throw new Error("dir is required");
    const d = norm(params.dir);
    const roles = checkRoles(params.roles);
    defs = NEW_LABELS.map((label) => ({ project: proj(d), label }));
    run = (job) => newFlow(job, d, { ...params, roles });
  } else if (kind === "roles") {
    if (!isStr(params.path)) throw new Error("path is required");
    if (!Array.isArray(params.roles)) throw new Error("roles must be an array of role ids");
    const p = norm(params.path);
    const roles = checkRoles(params.roles);
    const autoCommit = loadSettings().autoCommit === "auto";
    defs = (autoCommit ? [...ROLES_LABELS, COMMIT_STEP] : ROLES_LABELS).map((label) => ({ project: proj(p), label }));
    run = (job) => rolesFlow(job, p, roles, autoCommit);
  } else if (kind === "docs") {
    if (!isStr(params.path)) throw new Error("path is required");
    const p = norm(params.path);
    defs = DOCS_LABELS.map((label) => ({ project: proj(p), label }));
    run = (job) => docsFlow(job, p);
  } else if (kind === "protocol" || kind === "commit") {
    if (!isStr(params.path)) throw new Error("path is required");
    const p = norm(params.path);
    defs = (kind === "protocol" ? PROTOCOL_LABELS : COMMIT_LABELS).map((label) => ({ project: proj(p), label }));
    run = (job) => (kind === "protocol" ? protocolFlow(job, p) : commitFlow(job, p));
  } else if (kind === "uninstall") {
    if (!isStr(params.path)) throw new Error("path is required");
    const p = norm(params.path);
    defs = UNINSTALL_LABELS.map((label) => ({ project: proj(p), label }));
    run = (job) => uninstallFlow(job, p, params.allowDirty === true);
  } else throw new Error(`unknown job kind "${kind}"`);

  const job = {
    id: `${Date.now().toString(36)}${(++jobSeq).toString(36)}${randomBytes(3).toString("hex")}`,
    kind, status: "running", percent: 0, current: { project: null, label: "" },
    steps: defs.map((d) => ({ project: d.project, label: d.label, status: "pending" })),
    results: [], log: [], startedAt: new Date().toISOString(),
  };
  jobs.set(job.id, job);
  while (jobs.size > 20) jobs.delete(jobs.keys().next().value);
  touch(job);
  setImmediate(async () => {
    let err = null;
    try { await run(job); } catch (e) { err = e; }
    for (const s of job.steps) {
      if (s.status === "running") { s.status = "error"; s.detail = String(err?.message || err || "interrupted"); } else if (s.status === "pending") s.status = "skipped";
    }
    const failed = job.steps.find((s) => s.status === "error");
    job.status = failed || err ? "error" : "done";
    job.current = { project: null, label: job.status === "done" ? "Готово" : String(failed?.detail || err?.message || err || "Помилка") };
    job.finishedAt = new Date().toISOString();
    touch(job);
    if (err) job.log.push(String(err.stack || err));
    try { onDone?.(job); } catch { /* host callback must never break the runner */ }
  });
  return job.id;
}

export const getJob = (id) => jobs.get(id) || null;
export const hasRunningJob = () => [...jobs.values()].some((j) => j.status === "running");
