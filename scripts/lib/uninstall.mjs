// Remove the orchestrator from a project: only files that are provably ours (generated header,
// manifest, or a name from the library file lists); everything else stays and is reported.
// planUninstall only reads. Symlinks/junctions are never followed. Nothing is committed.
import { existsSync, lstatSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./core.mjs";

const VENDOR = ".agent-system";
const VENDOR_STAMP = `${VENDOR}/.vendor.json`;
const SUPPORT_MARK = "<!-- vendored from the agent library";
const GIT_ROOTS = [VENDOR, ".claude", ".codex", ".agents", ".ai", "CLAUDE.md", "AGENTS.md"];

const lstat = (f) => { try { return lstatSync(f); } catch { return null; } };
const read = (f) => readFileSync(f, "utf8");
const eol = (s) => s.replace(/\r\n/g, "\n");

// true if the path or any folder on the way to it (below the project) is a symlink/junction
function linked(p, rel) {
  let cur = p;
  for (const part of rel.split("/")) {
    cur = join(cur, part);
    if (lstat(cur)?.isSymbolicLink()) return true;
  }
  return false;
}

// Files below p/rel, "/"-separated and relative to p. Links are returned as entries, never entered.
function walk(p, rel) {
  const st = lstat(join(p, rel));
  if (!st) return [];
  if (st.isSymbolicLink() || !st.isDirectory()) return [rel];
  return readdirSync(join(p, rel)).flatMap((n) => walk(p, `${rel}/${n}`));
}

// Names the library ships under <dir>: the project's vendored copy (may be older) plus this library.
function shipped(p, dir) {
  const out = new Map();
  for (const base of [ROOT, join(p, VENDOR)]) {
    if (base !== ROOT && linked(p, VENDOR)) continue;
    for (const f of walk(base, dir)) {
      const rel = f.slice(dir.length + 1);
      try { out.set(rel, [...(out.get(rel) || []), eol(read(join(base, f)))]); } catch { /* unreadable: name unknown */ }
    }
  }
  return out;
}

const frontmatterMark = (text) => /^x-generated-from: /m.test(/^---\n([\s\S]*?)\n---\n/.exec(eol(text))?.[1] || "");

function ownership(p) {
  const hooks = shipped(p, "hooks/scripts");
  const support = Object.fromEntries(["workflow", "schemas", "templates"].map((d) => [d, shipped(p, d)]));
  const installed = (dir) => existsSync(join(p, dir, "agent-system.json"));
  const text = (rel) => read(join(p, rel));
  // unmarked files: the name must be ours AND (this runtime is installed here, or the content is the library's)
  const known = (map, name, rel, runtime) => map.has(name) && (installed(runtime) || map.get(name).includes(eol(text(rel))));
  const isOurs = (rel) => {
    let m;
    if (rel === ".ai/agent-roles" || rel === ".ai/agent-profile") return true;
    if (rel === ".claude/settings.hooks.json" || rel === ".codex/hooks.available.json") return true;
    if (rel === ".claude/agent-system.json" || rel === ".codex/agent-system.json") return /"agent_system"/.test(text(rel));
    if (/^\.claude\/agents\/[^/]+\.md$/.test(rel)) return /^<!-- GENERATED — DO NOT EDIT DIRECTLY\. Source: /m.test(eol(text(rel)));
    if (/^\.codex\/agents\/[^/]+\.toml$/.test(rel)) return text(rel).startsWith("# GENERATED — DO NOT EDIT");
    if (/^\.(claude|agents)\/skills\/[^/]+\/SKILL\.md$/.test(rel)) return frontmatterMark(text(rel));
    if ((m = /^(\.claude|\.codex)\/hooks\/(.+\.mjs)$/.exec(rel))) return known(hooks, m[2], rel, m[1]);
    if ((m = /^\.claude\/(workflow|schemas|templates)\/(.+)$/.exec(rel))) {
      if (m[2].endsWith(".md")) return text(rel).startsWith(SUPPORT_MARK);
      return m[2].endsWith(".json") && known(support[m[1]], m[2], rel, ".claude");
    }
    return false;
  };
  return { isOurs, hookRels: [...hooks.keys()] };
}

// Drop our hook commands from a Claude settings / Codex hooks.json file. null = nothing to change.
function editSettings(p, rel, hookRels) {
  const raw = read(join(p, rel));
  const json = JSON.parse(raw.replace(/^﻿/, ""));
  const codex = rel.startsWith(".codex/");
  const ours = new Set(hookRels.map((h) => (codex ? `node .codex/hooks/${h}` : `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${h}"`)));
  const removed = [];
  for (const [event, entries] of Object.entries(json?.hooks || {})) {
    if (!Array.isArray(entries)) continue;
    const kept = entries.flatMap((entry) => {
      if (!Array.isArray(entry?.hooks)) return [entry];
      const rest = entry.hooks.filter((h) => !ours.has(h?.command));
      if (rest.length === entry.hooks.length) return [entry];
      for (const h of entry.hooks) if (ours.has(h?.command)) removed.push(`${event}: ${basename(h.command.replace(/"$/, ""))}`);
      return rest.length ? [{ ...entry, hooks: rest }] : [];
    });
    if (kept.length) json.hooks[event] = kept;
    else if (entries.length) delete json.hooks[event];
  }
  if (!removed.length) return null;
  if (!Object.keys(json.hooks).length) delete json.hooks;
  const nl = raw.includes("\r\n") ? "\r\n" : "\n";
  const next = Object.keys(json).length ? `${JSON.stringify(json, null, 2)}\n`.replace(/\n/g, nl) : null;
  return { next, removed, leftover: json };
}

// Remove the marker blocks (markers on their own lines); all other text stays byte for byte.
function editInstructions(raw) {
  let next = raw;
  const removed = [];
  for (const id of ["start-protocol", "model-budget", "roster"]) {
    const re = new RegExp(`^<!-- ${id}:start -->[ \\t]*\\r?\\n(?:(?!<!-- ${id}:start -->)[\\s\\S])*?^<!-- ${id}:end -->[ \\t]*(?:\\r?\\n|$)`, "gm");
    const t = next.replace(re, "");
    if (t !== next) { removed.push(`блок ${id}`); next = t; }
  }
  return removed.length ? { next, removed } : null;
}

function gitState(p) {
  const git = (...a) => spawnSync("git", a, { cwd: p, encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  if (git("rev-parse", "--is-inside-work-tree").stdout?.trim() !== "true") return { git: false, changed: new Set(), committed: new Set() };
  const prefix = git("rev-parse", "--show-prefix").stdout.trim(); // porcelain paths are relative to the repository root
  const status = git("status", "--porcelain", "-z", "--no-renames", "--untracked-files=no", "--", ...GIT_ROOTS);
  if (status.status !== 0) throw new Error(`Не вдалося перевірити стан git: ${String(status.stderr || status.error?.message || "").trim()}`);
  const changed = new Set(status.stdout.split("\0").filter(Boolean).map((l) => l.slice(3).slice(prefix.length)));
  const hasHead = git("rev-parse", "--verify", "-q", "HEAD").status === 0;
  const committed = new Set(hasHead ? git("ls-tree", "-r", "-z", "--name-only", "HEAD", "--", ...GIT_ROOTS).stdout.split("\0").filter(Boolean) : []);
  return { git: true, changed, committed };
}

// What uninstalling would do. Reads only.
export function planUninstall(path) {
  const p = resolve(path);
  if (!existsSync(join(p, VENDOR_STAMP))) throw new Error("У цій папці оркестратор не встановлено.");
  const remove = [], edit = [], keep = [];
  const stays = (file, why) => keep.push({ file, why });
  const LINK = "посилання (symlink/junction) — не чіпаємо";
  const NOT_OURS = "не доведено, що це файл оркестратора";
  const { isOurs, hookRels } = ownership(p);

  if (linked(p, VENDOR)) stays(VENDOR, LINK);
  else for (const f of walk(p, VENDOR)) lstat(join(p, f)).isSymbolicLink() ? stays(f, LINK) : remove.push(f);

  const SETTINGS = [".claude/settings.json", ".claude/settings.local.json", ".codex/hooks.json"];
  const GENERATED = { ".claude": ["agents", "skills", "hooks", "workflow", "schemas", "templates", "settings.hooks.json", "agent-system.json"], ".codex": ["agents", "hooks", "hooks.available.json", "agent-system.json"], ".agents": ["skills"] };
  const consider = (f) => {
    if (linked(p, f)) stays(f, LINK);
    else if (isOurs(f)) remove.push(f);
    else stays(f, NOT_OURS);
  };
  for (const [top, names] of Object.entries(GENERATED)) {
    const st = lstat(join(p, top));
    if (!st) continue;
    if (st.isSymbolicLink() || !st.isDirectory()) { stays(top, st.isSymbolicLink() ? LINK : NOT_OURS); continue; }
    for (const name of readdirSync(join(p, top))) {
      const rel = `${top}/${name}`;
      if (SETTINGS.includes(rel)) continue;
      if (names.includes(name)) walk(p, rel).forEach(consider);
      else stays(lstat(join(p, rel)).isDirectory() ? `${rel}/` : rel, "ваше, не чіпаємо");
    }
  }

  for (const f of SETTINGS) {
    if (!lstat(join(p, f))) continue;
    if (linked(p, f)) { stays(f, LINK); continue; }
    let e;
    try { e = editSettings(p, f, hookRels); } catch { stays(f, "не вдалося прочитати JSON — перевірте хуки вручну"); continue; }
    if (!e) { stays(f, "записів оркестратора не знайдено"); continue; }
    edit.push({ file: f, what: [...e.removed.map((r) => `хук ${r}`), ...(e.next === null ? ["файл стане порожнім і буде видалений"] : [])], next: e.next });
    if (e.leftover.worktree?.baseRef === "head") stays(`${f}: worktree.baseRef`, "невідомо, хто додав це налаштування");
  }

  for (const f of ["CLAUDE.md", "AGENTS.md"]) {
    if (!lstat(join(p, f))) continue;
    if (linked(p, f)) { stays(f, LINK); continue; }
    const e = editInstructions(read(join(p, f)));
    if (e) edit.push({ file: f, what: e.removed, next: e.next });
    else stays(f, "блоків оркестратора не знайдено");
  }

  for (const f of [".ai/agent-roles", ".ai/agent-profile"]) if (lstat(join(p, f))) consider(f);
  if (lstat(join(p, ".ai"))?.isDirectory()) {
    for (const name of readdirSync(join(p, ".ai"))) {
      if (name === "agent-roles" || name === "agent-profile") continue;
      stays(lstat(join(p, ".ai", name)).isDirectory() ? `.ai/${name}/` : `.ai/${name}`, "дані проєкту");
    }
  }

  const g = gitState(p);
  return {
    path: p, name: basename(p), git: g.git, remove, edit, keep,
    dirty: remove.filter((f) => g.changed.has(f)),
    // not in the last commit, or changed since: git cannot bring these back as they are now
    unrestorable: [...remove, ...edit.map((e) => e.file)].filter((f) => !g.committed.has(f) || g.changed.has(f)),
  };
}

export const publicPlan = (plan) => ({ ...plan, edit: plan.edit.map(({ file, what }) => ({ file, what })) });

// Remove now-empty folders from the file's folder up to (not including) the project root.
function prune(p, rel) {
  for (let d = dirname(rel); d !== "."; d = dirname(d)) {
    try { rmdirSync(join(p, d)); } catch { return; } // not empty
  }
}

const attempt = (errors, file, fn) => { try { fn(); } catch (e) { errors.push(`${file}: ${e.message}`); } };

export function applyEdits(plan) {
  const errors = [];
  for (const { file, next } of plan.edit) {
    attempt(errors, file, () => {
      if (next === null) { unlinkSync(join(plan.path, file)); prune(plan.path, file); } else writeFileSync(join(plan.path, file), next);
    });
  }
  return errors;
}

// .vendor.json goes last and only after a clean run, so a failed uninstall can be repeated.
export function applyRemovals(plan, earlierErrors = []) {
  const errors = [];
  const drop = (f) => attempt(errors, f, () => {
    if (linked(plan.path, f)) throw new Error("стало посиланням");
    unlinkSync(join(plan.path, f));
    prune(plan.path, f);
  });
  for (const f of plan.remove) if (f !== VENDOR_STAMP) drop(f);
  if (!errors.length && !earlierErrors.length && plan.remove.includes(VENDOR_STAMP)) drop(VENDOR_STAMP);
  return errors;
}
