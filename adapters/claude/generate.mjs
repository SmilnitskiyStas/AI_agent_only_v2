// Claude Code adapter: shared agent definition -> .claude/agents/<id>.md
// Verified field set against Claude Code 2.1.197 sub-agent docs (2026-08-28):
//   name, description, tools, disallowedTools, model, skills, effort.
import { resolveModel, isProjectMode } from "../../scripts/lib/core.mjs";
import { dumpYaml } from "../../scripts/lib/yaml.mjs";
import { rewriteRefs } from "../../scripts/lib/refs.mjs";

export const TARGET_DIR = ".claude/agents";
export const GEN_HEADER_MARK = "<!-- GENERATED";

const CAP_TO_TOOLS = {
  read: ["Read"],
  search: ["Grep", "Glob"],
  edit: ["Write", "Edit"],
  shell: ["Bash"],
  "run-tests": ["Bash"],
  web: ["WebFetch", "WebSearch"],
  "spawn-subagent": ["Agent"],
  "git-write": ["Bash"],
};

function toolList(caps) {
  if (!caps || caps.length === 0) return null; // inherit all
  const set = [];
  for (const c of caps) for (const t of CAP_TO_TOOLS[c] || []) if (!set.includes(t)) set.push(t);
  return set;
}

function description(data) {
  let d = data.summary.trim();
  if (data.when_to_use) d += ` ${data.when_to_use.trim()}`;
  return d.replace(/\s+/g, " ").trim();
}

export function generate(agent, { modelMap }) {
  const { data, body } = agent;
  const { model, effort } = resolveModel(data.default_model_tier, modelMap);

  const fm = { name: data.id, description: description(data), model };
  if (effort) fm.effort = effort;
  const tools = toolList(data.tools);
  if (tools) fm.tools = tools.join(", ");
  if (data.read_only) fm.disallowedTools = "Write, Edit";
  if (Array.isArray(data.skills) && data.skills.length) {
    fm.skills = data.skills.map((s) => s.split("/").pop());
  }

  const header =
    `<!-- GENERATED — DO NOT EDIT DIRECTLY. Source: ${agent.file}\n` +
    `     Regenerate with: node scripts/sync-agents.mjs -->\n`;

  const tierNote =
    `\n> Model tier: **${data.default_model_tier}** ` +
    `(allowed: ${data.allowed_model_tiers.join(", ")}). ` +
    `Escalation and downgrade rules: workflow/model-routing.md.\n`;

  const out = `---\n${dumpYaml(fm)}\n---\n\n${header}${tierNote}\n${body.trim()}\n`;
  return rewriteRefs(out, { projectMode: isProjectMode() });
}
