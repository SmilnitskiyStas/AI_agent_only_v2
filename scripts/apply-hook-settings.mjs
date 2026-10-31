#!/usr/bin/env node
// Explicit, opt-in merge of the generated `hooks` settings fragment into the real
// .claude/settings.json. sync-agents.mjs never touches settings.json (it's project
// runtime state, workflow/hooks-policy.md) — this script is the one place that does,
// and only when asked.
//   node scripts/apply-hook-settings.mjs           # dry run — print what would change
//   node scripts/apply-hook-settings.mjs --apply   # write it
//   node scripts/apply-hook-settings.mjs --apply --project <dir>
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { p, pp, isProjectMode } from "./lib/core.mjs";
import { SETTINGS_FRAGMENT } from "../adapters/claude/generate-hooks.mjs";

const apply = process.argv.includes("--apply");
const out = (...s) => (isProjectMode() ? pp(...s) : p(...s));
const fragmentPath = out(SETTINGS_FRAGMENT);
const settingsPath = out(".claude/settings.json");

if (!existsSync(fragmentPath)) {
  console.error(`✗ ${SETTINGS_FRAGMENT} not found — run \`node scripts/sync-agents.mjs\` first`);
  process.exit(1);
}

const fragment = JSON.parse(readFileSync(fragmentPath, "utf8"));
const settings = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, "utf8")) : {};

const baseRefDiffers = fragment.worktree?.baseRef && settings.worktree?.baseRef === undefined;
if (JSON.stringify(settings.hooks || null) === JSON.stringify(fragment.hooks || null) && !baseRefDiffers) {
  console.log(`✓ .claude/settings.json already has the current hooks fragment`);
  process.exit(0);
}

console.log(
  apply
    ? "Merging hooks into .claude/settings.json:"
    : "Would merge hooks into .claude/settings.json (dry run — pass --apply to write):"
);
console.log(JSON.stringify(fragment.hooks, null, 2));
if (baseRefDiffers) console.log(`+ worktree.baseRef = "${fragment.worktree.baseRef}" (only set when you have not chosen a value yourself)`);

if (apply) {
  settings.hooks = fragment.hooks;
  if (baseRefDiffers) settings.worktree = { ...(settings.worktree || {}), baseRef: fragment.worktree.baseRef };
  writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  console.log(`✓ wrote ${settingsPath}`);
}
