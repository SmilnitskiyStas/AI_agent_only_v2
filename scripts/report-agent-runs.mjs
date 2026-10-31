#!/usr/bin/env node
// Agent run analytics from .ai/logs/agent-runs.jsonl (written by the agent-run-log hook).
//
//   node scripts/report-agent-runs.mjs [--file <path>] [--since 7d|24h|2026-10-01] [--agent <id>] [--json]
//   (also reachable as: node scripts/report-agent-usage.mjs --runs ...)
//
// Prints per agent: runs, model calls, total and average tokens, cache share, tool calls,
// average duration. Token counts are API-reported; no dollar figure on purpose.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const argv = process.argv.slice(2);
const opt = (n, d = null) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const file = resolve(opt("--file", ".ai/logs/agent-runs.jsonl"));

if (!existsSync(file)) {
  console.error(`No run log at ${file}. Enable the agent-run-log hook (node scripts/apply-hook-settings.mjs --apply) and run some subagents.`);
  process.exit(1);
}

function sinceMs(v) {
  if (!v) return 0;
  const m = v.match(/^(\d+)([hd])$/);
  if (m) return Date.now() - Number(m[1]) * (m[2] === "h" ? 3600e3 : 86400e3);
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new Error(`bad --since "${v}" (use 7d, 24h or a date)`);
  return t;
}

const since = sinceMs(opt("--since"));
const only = opt("--agent");
const rows = readFileSync(file, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => { try { return JSON.parse(l); } catch { return null; } })
  .filter((r) => r && Date.parse(r.ts) >= since && (!only || r.agent === only));

const by = new Map();
for (const r of rows) {
  const a = by.get(r.agent) || { agent: r.agent, runs: 0, requests: 0, input: 0, output: 0, thinking: 0, cache_read: 0, cache_write: 0, tools: 0, dur: 0, models: new Set() };
  a.runs++;
  a.requests += r.requests || 0;
  a.input += r.input || 0;
  a.output += r.output || 0;
  a.thinking += r.thinking || 0;
  a.cache_read += r.cache_read || 0;
  a.cache_write += r.cache_write || 0;
  a.tools += r.tool_calls || 0;
  a.dur += r.duration_s || 0;
  for (const m of r.models || []) a.models.add(m);
  by.set(r.agent, a);
}

// "total" = everything the model processed: fresh input + cache reads + cache writes + output
const total = (a) => a.input + a.cache_read + a.cache_write + a.output;
const list = [...by.values()].sort((x, y) => total(y) - total(x));

if (argv.includes("--json")) {
  console.log(JSON.stringify(list.map((a) => ({ ...a, models: [...a.models], total_tokens: total(a) })), null, 2));
  process.exit(0);
}
if (!list.length) { console.log("No runs in range."); process.exit(0); }

const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const pad = (s, n, r = false) => (r ? String(s).padStart(n) : String(s).padEnd(n));
console.log(pad("Agent", 24), pad("Runs", 5, true), pad("Calls", 6, true), pad("Output", 8, true), pad("Total", 8, true), pad("Avg/run", 8, true), pad("Cache%", 7, true), pad("Tools", 6, true), pad("Avg s", 6, true), " Model");
console.log("-".repeat(104));
let g = 0, gr = 0;
for (const a of list) {
  const t = total(a);
  g += t; gr += a.runs;
  const cachePct = t ? Math.round((100 * a.cache_read) / t) : 0;
  console.log(pad(a.agent, 24), pad(a.runs, 5, true), pad(a.requests, 6, true), pad(k(a.output), 8, true), pad(k(t), 8, true), pad(k(Math.round(t / a.runs)), 8, true), pad(`${cachePct}%`, 7, true), pad(a.tools, 6, true), pad(Math.round(a.dur / a.runs), 6, true), " " + [...a.models].join(","));
}
console.log("-".repeat(104));
console.log(`${gr} subagent run(s), ${k(g)} tokens processed (Total = input + cache + output; Cache% = share served from prompt cache).`);
console.log("Main-session usage is not included — see /usage. Rarely-used agents with big Avg/run are the first tuning targets.");
process.exit(0);
