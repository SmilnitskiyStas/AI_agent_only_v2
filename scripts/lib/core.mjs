// Shared loading + resolution used by sync-agents / validate-config / doctor.
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname, basename, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, parseYaml } from "./yaml.mjs";
import { validate } from "./jsonschema.mjs";

// The library root — where agents/ skills/ workflow/ schemas/ templates/ live.
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const p = (...s) => join(ROOT, ...s);
export const rel = (abs) => relative(ROOT, abs).replace(/\\/g, "/");

// The project root — where generated .claude/ and .codex/ go. Same as ROOT when
// self-hosting; a consuming project passes --project / AI_AGENT_PROJECT_ROOT.
export function projectRoot() {
  const arg = process.argv.indexOf("--project");
  const raw = arg !== -1 ? process.argv[arg + 1] : process.env.AI_AGENT_PROJECT_ROOT;
  return raw ? resolve(raw) : ROOT;
}
export const isProjectMode = () => projectRoot() !== ROOT;
export const pp = (...s) => join(projectRoot(), ...s);

// Copy workflow/ schemas/ templates/ into <project>/.claude/<x>/ so the path refs in
// generated agent/skill bodies (rewritten to .claude/<x>/) resolve. Returns {drift, changes}.
export function copySupportDirs({ check }) {
  if (!isProjectMode()) return { drift: 0, changes: [] };
  const MARK = "<!-- vendored from the agent library — regenerate with sync-agents -->";
  let drift = 0;
  const changes = [];
  for (const dir of ["workflow", "schemas", "templates"]) {
    for (const f of listFiles(dir, "").filter((x) => /\.(md|json)$/.test(x))) {
      const src = readFileSync(p(f), "utf8");
      const body = f.endsWith(".md") ? `${MARK}\n${src}` : src;
      const target = pp(".claude", f);
      const cur = existsSync(target) ? readFileSync(target, "utf8") : null;
      if (cur !== body) {
        drift++;
        changes.push(`${cur === null ? "create" : "update"} .claude/${f}`);
        if (!check) { mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, body); }
      }
    }
  }
  return { drift, changes };
}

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
