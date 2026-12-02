#!/usr/bin/env node
// Copy (or update) the library into a project's .agent-system/ — the "pull" for a project that
// vendors it. Copies only what the generator needs, never this repo's own generated output
// (.claude/, .codex/), tests, or docs: nested .claude/ dirs could be discovered by Claude Code
// as duplicate skills/agents.
//
//   node scripts/vendor-into.mjs <project-dir> [--dry-run]
//
// Everything under <project>/.agent-system/ is replaced (files the library no longer has are
// removed). Project-specific content must live in <project>/.ai/ (agents, skills, overlay),
// never inside .agent-system/ — see MIGRATION.md. The copy logic lives in lib/vendor.mjs.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { vendorInto } from "./lib/vendor.mjs";

const argv = process.argv.slice(2);
const dry = argv.includes("--dry-run");
const target = argv.find((a) => !a.startsWith("--"));
if (!target) {
  console.error("usage: node scripts/vendor-into.mjs <project-dir> [--dry-run]");
  process.exit(2);
}
const proj = resolve(target);
if (!existsSync(proj)) { console.error(`✗ ${proj} does not exist`); process.exit(2); }

await vendorInto(proj, { dry, log: (m, level) => (level === "warn" ? console.warn(m) : console.log(m)) });
