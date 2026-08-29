#!/usr/bin/env node
// Regenerate runtime adapter files from the shared agents/ + skills/ source of truth.
//
//   node scripts/sync-agents.mjs                     # write .claude/* and .codex/* here
//   node scripts/sync-agents.mjs --check             # exit 1 if anything is out of date (CI)
//   node scripts/sync-agents.mjs --target claude
//   node scripts/sync-agents.mjs --project <dir>     # emit into a consuming project's .claude/
//
// Never overwrites project runtime state (.claude/docs, .claude/tasks, .claude/logs,
// .claude/commands, .claude/settings*.json, .codex/config.toml).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { p, pp, isProjectMode, loadAgents, loadModelMap, copySupportDirs } from "./lib/core.mjs";
import * as claude from "../adapters/claude/generate.mjs";
import { syncSkills } from "../adapters/claude/generate-skills.mjs";
import { syncCodex } from "../adapters/codex/generate.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
const only = args.includes("--target") ? args[args.indexOf("--target") + 1] : null;

const TARGETS = ["claude", "codex"];

const out = (...s) => (isProjectMode() ? pp(...s) : p(...s));

function syncClaude({ agents, modelMap }) {
  const dir = out(claude.TARGET_DIR);
  mkdirSync(dir, { recursive: true });
  const wanted = new Map();
  for (const a of agents) wanted.set(`${a.data.id}.md`, claude.generate(a, { modelMap }));

  let drift = 0;
  const changes = [];
  for (const [fname, content] of wanted) {
    const target = join(dir, fname);
    const cur = existsSync(target) ? readFileSync(target, "utf8") : null;
    if (cur !== content) {
      drift++;
      changes.push(`${cur === null ? "create" : "update"} ${claude.TARGET_DIR}/${fname}`);
      if (!check) writeFileSync(target, content);
    }
  }
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".md") || wanted.has(f)) continue;
    if (readFileSync(join(dir, f), "utf8").includes(claude.GEN_HEADER_MARK)) {
      drift++;
      changes.push(`delete ${claude.TARGET_DIR}/${f} (no source)`);
      if (!check) rmSync(join(dir, f));
    }
  }

  const sk = syncSkills({ check });
  const sup = copySupportDirs({ check });
  return {
    drift: drift + sk.drift + sup.drift,
    changes: [...changes, ...sk.changes, ...sup.changes],
    count: agents.length,
    skills: sk.count,
  };
}

let totalDrift = 0;
let totalErrors = 0;

for (const name of TARGETS) {
  if (only && only !== name) continue;

  const { agents, problems } = loadAgents();
  if (problems.length) {
    console.error(`✗ ${name}: shared definitions have ${problems.length} problem(s):`);
    for (const pr of problems) console.error(`  - ${pr}`);
    totalErrors += problems.length;
    continue;
  }

  let modelMap;
  try {
    modelMap = loadModelMap(name);
  } catch {
    console.log(`· ${name}: adapters/${name}/model-map.yaml missing — skipped`);
    continue;
  }

  const r = name === "claude" ? syncClaude({ agents, modelMap }) : syncCodex({ check, agents, modelMap });
  totalDrift += r.drift;

  if (r.drift === 0) {
    console.log(`✓ ${name}: up to date (${r.count} agents${r.skills != null ? `, ${r.skills} skills` : ""})`);
  } else {
    console.log(`${check ? "✗" : "✓"} ${name}: ${r.drift} file(s) ${check ? "out of date" : "written"}`);
    for (const c of r.changes) console.log(`  - ${c}`);
  }
}

if (totalErrors) process.exit(2);
if (check && totalDrift) {
  console.error(`\nRun: node scripts/sync-agents.mjs`);
  process.exit(1);
}
process.exit(0);
