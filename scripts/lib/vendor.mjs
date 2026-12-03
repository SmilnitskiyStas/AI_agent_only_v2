// Copy (or update) the library into a project's .agent-system/. Used by scripts/vendor-into.mjs (CLI)
// and by the background jobs in registry.mjs. Copies only what the generator needs, never this repo's own
// generated output (.claude/, .codex/), tests, or docs. Everything under <project>/.agent-system/ is replaced.
import { copyFileSync, mkdirSync, rmSync, existsSync, readdirSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT } from "./core.mjs";
import { libraryInfo } from "./version.mjs";
import { collectForVendor, writeVendored } from "./custom.mjs";

const DIRS = ["agents", "skills", "workflow", "schemas", "templates", "adapters", "scripts", "profiles", "roles", "hooks", "modules"];
const FILES = ["VERSION", "CHANGELOG.md", "MIGRATION.md", "AGENTS.template.md", "CLAUDE.template.md"];

const sha = () => { try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).toString().trim(); } catch { return "unknown"; } };
const dirty = () => { try { return execFileSync("git", ["status", "--porcelain"], { cwd: ROOT }).toString().trim().length > 0; } catch { return false; } };
const filesIn = (d) => readdirSync(d, { recursive: true }).map((f) => String(f)).filter((f) => statSync(join(d, f)).isFile());
const tick = () => new Promise((r) => setImmediate(r));

// onProgress({ phase: "remove"|"copy"|"stamp", label, done, total }); log(message, "warn"?) for human output.
export async function vendorInto(proj, { dry = false, onProgress = () => {}, log = () => {} } = {}) {
  const dest = join(proj, ".agent-system");
  const list = [];
  let n = 0;
  for (const d of DIRS) {
    if (!existsSync(join(ROOT, d))) continue;
    // custom agents come from collectForVendor, never from whatever copy we are vendoring from
    const fs = filesIn(join(ROOT, d)).filter((f) => !((d === "agents" && /^custom[\\/]/.test(f)) || (d === "roles" && f === "custom.yaml")));
    n += fs.length;
    for (const f of fs) list.push(join(d, f));
  }
  for (const f of FILES) if (existsSync(join(ROOT, f))) list.push(f);
  const total = list.length;
  const version = libraryInfo().version;
  const isDirty = dirty();
  log(`${dry ? "Would vendor" : "Vendoring"} ${n} file(s) from ${ROOT}\n  into ${dest}`);
  if (isDirty) log("⚠ the library working tree has uncommitted changes — the vendored copy will not match any commit", "warn");
  if (dry) return { dry: true, total, dest };
  // read before anything is removed: a broken custom file must leave the project untouched
  const custom = collectForVendor(proj, (m) => log(`⚠ ${m}`, "warn"));

  onProgress({ phase: "remove", label: "Видалення старих файлів", done: 0, total });
  await tick();
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (let i = 0; i < total; i++) {
    const to = join(dest, list[i]);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(ROOT, list[i]), to);
    onProgress({ phase: "copy", label: "Копіювання файлів", done: i + 1, total });
    if (i % 10 === 9) await tick();
  }
  if (!total) onProgress({ phase: "copy", label: "Копіювання файлів", done: 0, total });

  writeVendored(dest, custom);
  if (custom.agents.length) log(`+ ${custom.agents.length} custom agent(s): ${custom.agents.map((a) => a.id).join(", ")}`);

  onProgress({ phase: "stamp", label: "Запис версії", done: total, total });
  const vendoredOn = new Date().toISOString().slice(0, 10);
  const commit = sha();
  writeFileSync(join(dest, ".vendor.json"), JSON.stringify({ version, commit: commit.slice(0, 7), dirty: isDirty, vendored: vendoredOn }, null, 2) + "\n");
  writeFileSync(
    join(dest, "VENDOR.md"),
    `# Vendored agent library\n\nVersion: **${version}**\nSource: github.com/SmilnitskiyStas/AI_agent_only_v2 @ \`${commit}\`${isDirty ? " (+uncommitted changes)" : ""}\nVendored: ${vendoredOn}\n\n` +
      "Do not edit anything in this directory — it is replaced on every update.\n" +
      "Project agents, skills and overrides live in `.ai/agents/`, `.ai/skills/`, `.ai/agent-overlay.yaml`.\n\n" +
      "Update:\n\n```\nnode <path-to-library>/scripts/vendor-into.mjs .\nnode .agent-system/scripts/sync-agents.mjs --project .\nnode .agent-system/scripts/validate-config.mjs --project .\n```\n"
  );
  log(`✓ vendored v${version} @ ${commit.slice(0, 7)}. Next: node .agent-system/scripts/sync-agents.mjs --project <project>`);
  return { dry: false, total, dest, version, commit: commit.slice(0, 7) };
}
