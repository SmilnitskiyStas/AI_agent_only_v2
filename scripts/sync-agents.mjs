#!/usr/bin/env node
// Regenerate runtime adapter files from the shared agents/ source of truth.
//
//   node scripts/sync-agents.mjs            # write .claude/agents/* (and .codex/ when enabled)
//   node scripts/sync-agents.mjs --check    # exit 1 if anything is out of date (CI)
//   node scripts/sync-agents.mjs --target claude
//
// Never overwrites project runtime state (.claude/docs, .claude/tasks, .claude/logs).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, basename } from "node:path";
import { ROOT, p, loadAgents, loadModelMap } from "./lib/core.mjs";
import * as claude from "../adapters/claude/generate.mjs";
import { syncSkills } from "../adapters/claude/generate-skills.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
const only = args.includes("--target") ? args[args.indexOf("--target") + 1] : null;

const TARGETS = {
  claude: { mod: claude, enabled: true },
  // codex: enabled in Phase 6
};

function syncTarget(name, { mod }) {
  const modelMap = loadModelMap(name);
  const { agents, problems } = loadAgents();
  if (problems.length) {
    console.error(`✗ ${name}: shared definitions have ${problems.length} problem(s):`);
    for (const pr of problems) console.error(`  - ${pr}`);
    return { drift: 0, errors: problems.length };
  }

  const dir = p(mod.TARGET_DIR);
  mkdirSync(dir, { recursive: true });

  const wanted = new Map(); // filename -> content
  for (const a of agents) {
    wanted.set(`${a.data.id}.md`, mod.generate(a, { modelMap }));
  }

  let drift = 0;
  const changes = [];

  for (const [fname, content] of wanted) {
    const target = join(dir, fname);
    const current = existsSync(target) ? readFileSync(target, "utf8") : null;
    if (current !== content) {
      drift++;
      changes.push(`${current === null ? "create" : "update"} ${mod.TARGET_DIR}/${fname}`);
      if (!check) writeFileSync(target, content);
    }
  }

  // remove generated files whose source is gone
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".md") || wanted.has(f)) continue;
    const body = readFileSync(join(dir, f), "utf8");
    if (body.includes(claude.GEN_HEADER_MARK)) {
      drift++;
      changes.push(`delete ${mod.TARGET_DIR}/${f} (no source)`);
      if (!check) rmSync(join(dir, f));
    }
  }

  // skills (claude only for now)
  let skillInfo = { drift: 0, changes: [], count: 0 };
  if (name === "claude") {
    skillInfo = syncSkills({ check });
    drift += skillInfo.drift;
    changes.push(...skillInfo.changes);
  }

  const verb = check ? "out of date" : "written";
  if (drift === 0)
    console.log(`✓ ${name}: up to date (${agents.length} agents, ${skillInfo.count} skills)`);
  else {
    console.log(`${check ? "✗" : "✓"} ${name}: ${drift} file(s) ${verb}`);
    for (const c of changes) console.log(`  - ${c}`);
  }
  return { drift, errors: 0 };
}

let totalDrift = 0;
let totalErrors = 0;
for (const [name, cfg] of Object.entries(TARGETS)) {
  if (!cfg.enabled) continue;
  if (only && only !== name) continue;
  const r = syncTarget(name, cfg);
  totalDrift += r.drift;
  totalErrors += r.errors;
}

if (totalErrors) process.exit(2);
if (check && totalDrift) {
  console.error(`\nRun: node scripts/sync-agents.mjs`);
  process.exit(1);
}
process.exit(0);
