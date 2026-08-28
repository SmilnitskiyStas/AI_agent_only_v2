// Shared loading + resolution used by sync-agents / validate-config / doctor.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, parseYaml } from "./yaml.mjs";
import { validate } from "./jsonschema.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const p = (...s) => join(ROOT, ...s);
export const rel = (abs) => relative(ROOT, abs).replace(/\\/g, "/");

export function listFiles(dir, ext = ".md") {
  const abs = p(dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { recursive: true })
    .map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => f.endsWith(ext))
    .map((f) => `${dir}/${f}`);
}

export function loadJson(relPath) {
  return JSON.parse(readFileSync(p(relPath), "utf8"));
}

// --- agents ---

const CATEGORY_DIR = "agents";

export function loadAgents() {
  const schema = loadJson("schemas/agent.schema.json");
  const files = listFiles(CATEGORY_DIR).filter((f) => basename(f) !== "README.md");
  const agents = [];
  const problems = [];
  for (const f of files) {
    let fm;
    try {
      fm = parseFrontmatter(readFileSync(p(f), "utf8"));
    } catch (e) {
      problems.push(`${f}: frontmatter parse error — ${e.message}`);
      continue;
    }
    const { data, body } = fm;
    const schemaErrs = validate(data, schema);
    for (const e of schemaErrs) problems.push(`${f}: ${e}`);

    const expectedId = basename(f, ".md");
    if (data.id && data.id !== expectedId)
      problems.push(`${f}: id "${data.id}" does not match file name "${expectedId}"`);

    const expectedCat = f.split("/")[1];
    if (data.category && data.category !== expectedCat)
      problems.push(`${f}: category "${data.category}" does not match directory "${expectedCat}"`);

    if (!body || body.trim().length < 40)
      problems.push(`${f}: body is missing or too short`);

    agents.push({ file: f, data, body });
  }
  return { agents, problems };
}

// --- model map ---

export function loadModelMap(runtime) {
  const mm = parseYaml(readFileSync(p("adapters", runtime, "model-map.yaml"), "utf8"));
  return mm;
}

export function resolveModel(tier, modelMap) {
  const model = modelMap.tiers?.[tier];
  if (!model) throw new Error(`model-map has no entry for tier "${tier}"`);
  const effort = modelMap.effort?.[tier] || null;
  return { model, effort };
}

// --- skills ---

export function knownSkillIds() {
  // A skill id is a directory under skills/ that contains SKILL.md, expressed as
  // "<path-below-skills>" e.g. "workflow/create-adr" or "stacks/nextjs-marketing".
  const ids = new Set();
  const abs = p("skills");
  if (!existsSync(abs)) return ids;
  for (const f of readdirSync(abs, { recursive: true })) {
    const s = String(f).replace(/\\/g, "/");
    if (s.endsWith("/SKILL.md")) ids.add(s.slice(0, -"/SKILL.md".length));
  }
  return ids;
}

export function templateNames() {
  return new Set(listFiles("templates").map((f) => basename(f, ".md")));
}
