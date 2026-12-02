// User-defined ("own") agents. They live in the agent-system home, never in the library checkout:
//   <home>/custom/agents/<id>.md   same format/schema as library agents, category `custom`
//   <home>/custom/roles.yaml       role membership (ids added to library roles) + the user's own roles
// vendorInto copies them into <project>/.agent-system/ (agents/custom/, roles/custom.yaml, merged
// roles/roles.yaml), so a project is self-contained and syncs on a machine without that home.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { ROOT, loadJson } from "./core.mjs";
import { parseFrontmatter, parseYaml } from "./yaml.mjs";
import { validate } from "./jsonschema.mjs";
import { loadRoles, rawRoles, dumpRoles, mergeRoles, projectRoles } from "./roles.mjs";

export const homeDir = () => process.env.AGENT_SYSTEM_HOME || join(homedir(), ".agent-system");
const customDir = () => join(homeDir(), "custom");
const homeAgents = () => join(customDir(), "agents");
const homeRoles = () => join(customDir(), "roles.yaml");

const ID = /^[a-z][a-z0-9-]*[a-z0-9]$/;
const RESERVED = /^(readme|base|none|all|con|prn|aux|nul|com\d|lpt\d)$/;
const TIERS = { cheap: ["cheap", "standard"], standard: ["cheap", "standard"], reasoning: ["standard", "reasoning"] };
const NO_LIMITS = "Do work outside the listed responsibilities";

function builtinIds() {
  return new Set(readdirSync(join(ROOT, "agents"), { recursive: true })
    .map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".md") && !f.startsWith("custom/") && basename(f) !== "README.md")
    .map((f) => basename(f, ".md")));
}

function readRolesFile(file) {
  if (!existsSync(file)) return {};
  const roles = parseYaml(readFileSync(file, "utf8"))?.roles || {};
  for (const r of Object.values(roles)) if (!Array.isArray(r?.agents)) throw new Error(`${file}: кожна роль має містити список agents`);
  return roles;
}

// One set of custom definitions; throws on a broken file (silently dropping it would delete it from projects).
function readSet(agentsDir, rolesFile) {
  const schema = loadJson("schemas/agent.schema.json");
  const agents = (existsSync(agentsDir) ? readdirSync(agentsDir) : [])
    .filter((f) => f.endsWith(".md") && ID.test(basename(f, ".md")))
    .sort()
    .map((f) => {
      const file = join(agentsDir, f);
      const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      let data, errors;
      try {
        ({ data } = parseFrontmatter(text));
        errors = validate(data, schema);
        if (data.id !== basename(f, ".md") || data.category !== "custom") errors.push("id/category не збігаються з файлом");
      } catch (e) { errors = [e.message]; }
      if (errors.length) throw new Error(`пошкоджений власний агент ${file}: ${errors.join("; ")}`);
      return { id: data.id, text, data };
    });
  // membership of a file removed by hand must not break the catalog ("unknown agent")
  const ids = new Set(agents.map((a) => a.id));
  const roles = Object.fromEntries(Object.entries(readRolesFile(rolesFile)).map(([id, r]) => [id, { ...r, agents: r.agents.filter((x) => ids.has(x)) }]));
  return { agents, roles };
}

export const homeSet = () => readSet(homeAgents(), homeRoles());

// Library roles + the user's own; used by the app and new-project (projects read their vendored merged file).
export const catalogRoles = () => loadRoles(homeSet());

// --- form <-> file ---

// One line, no control characters, no HTML comment markers (they delimit generated blocks in AGENTS.md).
const clean = (s) => String(s ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/<!--/g, "<!- -").replace(/-->/g, "- ->").trim();
const lines = (v) => (Array.isArray(v) ? v : String(v ?? "").split("\n")).map(clean).filter(Boolean);

function checkInput(input) {
  const id = String(input?.id ?? "").trim();
  if (!ID.test(id) || id.length > 60 || RESERVED.test(id)) throw new Error("Ідентифікатор: 2–60 символів, малі латинські літери, цифри та дефіс, починається з літери (наприклад, my-agent)");
  if (builtinIds().has(id)) throw new Error(`Ідентифікатор «${id}» вже зайнятий вбудованим агентом`);
  const summary = clean(input.summary);
  if (summary.length < 12 || summary.length > 240) throw new Error("Короткий опис: від 12 до 240 символів");
  const responsibilities = lines(input.responsibilities);
  if (!responsibilities.length) throw new Error("Вкажіть хоча б один обов'язок");
  const mustNot = lines(input.mustNot);
  if (responsibilities.length > 30 || mustNot.length > 30 || [...responsibilities, ...mustNot].some((x) => x.length > 500)) throw new Error("Не більше 30 рядків, кожен до 500 символів");
  const tier = input.tier || "standard";
  if (!Object.hasOwn(TIERS, tier)) throw new Error("Рівень моделі: cheap, standard або reasoning");
  const roles = input.roles ?? [];
  if (!Array.isArray(roles) || !roles.every((r) => typeof r === "string")) throw new Error("roles must be an array of role ids");
  const newRole = clean(input.newRole);
  if (newRole.length > 60) throw new Error("Назва ролі: до 60 символів");
  return { id, summary, responsibilities, mustNot, tier, shell: !!input.shell, roles, newRole };
}

// Every user value is a JSON-quoted single line, so it can never add frontmatter keys.
export function renderAgent({ id, summary, responsibilities, mustNot, tier, shell }) {
  const q = JSON.stringify;
  const never = mustNot.length ? mustNot : [NO_LIMITS];
  const list = (items) => items.map((x) => `  - ${q(x)}`).join("\n");
  const bullets = (items) => items.map((x) => `- ${x}`).join("\n");
  return `---
id: ${id}
category: custom
version: 1
summary: ${q(summary)}
responsibilities:
${list(responsibilities)}
must_not:
${list(never)}
default_model_tier: ${tier}
allowed_model_tiers: [${TIERS[tier].join(", ")}]
tools: [read, search, edit${shell ? ", shell" : ""}]
---

# ${id}

## Role

${summary}

## Responsibilities

${bullets(responsibilities)}

## Guardrails

${bullets(never)}
`;
}

const view = (a, roles) => ({
  id: a.id,
  summary: a.data.summary,
  responsibilities: a.data.responsibilities,
  mustNot: a.data.must_not.filter((x) => x !== NO_LIMITS),
  tier: a.data.default_model_tier,
  shell: (a.data.tools || []).includes("shell"),
  roles: Object.entries(roles).filter(([, r]) => r.agents.includes(a.id)).map(([id]) => id),
});

export function listCustom() {
  const set = homeSet();
  return set.agents.map((a) => view(a, set.roles));
}

export const getCustom = (id) => listCustom().find((a) => a.id === id) || null;

const writeAtomic = (file, text) => { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); };

function writeRoles(roles) {
  // entries without agents are dropped: a role exists only while someone is in it
  const kept = Object.fromEntries(Object.entries(roles).filter(([, r]) => r.agents.length));
  writeAtomic(homeRoles(), dumpRoles({ roles: kept }));
}

function newRoleId(title, taken) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  const base = slug ? `custom-${slug}` : "custom-role";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

// input: { id, summary, responsibilities, mustNot, tier, shell, roles, newRole, create }
export function saveCustom(input) {
  const a = checkInput(input);
  const set = homeSet();
  const file = join(homeAgents(), `${a.id}.md`);
  if (input.create && existsSync(file)) throw new Error(`Власний агент «${a.id}» вже існує`);
  if (!input.create && !existsSync(file)) throw new Error(`Власного агента «${a.id}» немає`);
  const catalog = loadRoles(set).roles;
  const unknown = a.roles.filter((r) => !catalog.some((x) => x.id === r));
  if (unknown.length) throw new Error(`Невідома роль: ${unknown.join(", ")}`);

  const roles = set.roles;
  for (const r of Object.values(roles)) r.agents = r.agents.filter((x) => x !== a.id);
  const chosen = new Set(a.roles);
  if (a.newRole) {
    const same = catalog.find((r) => r.title.toLowerCase() === a.newRole.toLowerCase());
    const id = same ? same.id : newRoleId(a.newRole, new Set(catalog.map((r) => r.id)));
    if (!same) roles[id] = { title: a.newRole, agents: [] };
    chosen.add(id);
  }
  const library = rawRoles().roles || {};
  for (const id of chosen) {
    roles[id] ||= Object.hasOwn(library, id) ? { agents: [] } : { title: catalog.find((r) => r.id === id).title, agents: [] };
    roles[id].agents.push(a.id);
  }

  const text = renderAgent(a);
  const errors = validate(parseFrontmatter(text).data, loadJson("schemas/agent.schema.json"));
  if (errors.length) throw new Error(errors.join("; "));
  mkdirSync(homeAgents(), { recursive: true });
  writeAtomic(file, text);
  writeRoles(roles);
  return { ...a, newRole: undefined, roles: [...chosen] };
}

// The (empty) custom folder stays: it tells vendoring that this machine manages custom agents,
// so the removal propagates to projects on their next reinstall.
export function deleteCustom(id) {
  const file = join(homeAgents(), `${id}.md`);
  if (!ID.test(String(id ?? "")) || !existsSync(file)) throw new Error(`Власного агента «${id}» немає`);
  const roles = readRolesFile(homeRoles());
  for (const r of Object.values(roles)) r.agents = r.agents.filter((x) => x !== id);
  rmSync(file);
  writeRoles(roles);
}

// --- vendoring ---

// Call BEFORE <project>/.agent-system is removed. Source: this machine's home; if it has no custom folder
// at all (another machine), whatever the project already carries is kept.
export function collectForVendor(proj, warn = () => {}) {
  const dest = join(proj, ".agent-system");
  const vendored = join(dest, "roles", "custom.yaml");
  const set = existsSync(customDir()) ? homeSet() : readSet(join(dest, "agents", "custom"), vendored);
  const builtin = builtinIds();
  const agents = set.agents.filter((a) => {
    if (!builtin.has(a.id)) return true;
    warn(`власний агент "${a.id}" пропущено: у бібліотеці вже є агент з таким id`);
    return false;
  });
  const ids = new Set(agents.map((a) => a.id));
  const roles = {};
  for (const [id, r] of Object.entries(set.roles)) {
    const mine = r.agents.filter((x) => ids.has(x));
    if (mine.length) roles[id] = { ...r, agents: mine };
  }
  // a deleted custom role that this project still lists stays (empty), so its sync does not fail on "unknown role"
  const old = readRolesFile(vendored);
  const library = rawRoles().roles || {};
  for (const id of projectRoles(proj) || []) {
    if (!roles[id] && !Object.hasOwn(library, id) && Object.hasOwn(old, id)) roles[id] = { ...old[id], agents: [] };
  }
  return { agents, roles };
}

export function writeVendored(dest, { agents, roles }) {
  if (agents.length) mkdirSync(join(dest, "agents", "custom"), { recursive: true });
  for (const a of agents) writeFileSync(join(dest, "agents", "custom", `${a.id}.md`), a.text);
  if (!Object.keys(roles).length) return;
  mkdirSync(join(dest, "roles"), { recursive: true });
  writeFileSync(join(dest, "roles", "custom.yaml"), dumpRoles({ roles }));
  writeFileSync(join(dest, "roles", "roles.yaml"), `# Library roles merged with the user's own agents — generated by vendoring.\n${dumpRoles(mergeRoles(rawRoles(), roles))}`);
}
