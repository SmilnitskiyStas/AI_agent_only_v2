// Role-based agent selection: roles/roles.yaml maps human roles to library agents.
// A project's choice is remembered in <project>/.ai/agent-roles (comma/newline separated role ids).
// No import from core.mjs on purpose (core imports this module).
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml } from "./yaml.mjs";

const LIB = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const libraryAgentIds = () =>
  new Set(readdirSync(join(LIB, "agents"), { recursive: true }).map(String).filter((f) => f.endsWith(".md") && basename(f) !== "README.md").map((f) => basename(f, ".md")));

// `all` expands to every role id; throws on an unknown role id.
export function parsePresets(raw, roleIds) {
  return Object.entries(raw || {}).map(([id, x]) => {
    const list = Array.isArray(x?.roles) ? x.roles : [];
    const unknown = list.filter((r) => r !== "all" && !roleIds.includes(r));
    if (unknown.length) throw new Error(`roles/roles.yaml preset "${id}" lists unknown role(s): ${unknown.join(", ")}`);
    return { id, title: x?.title || id, roles: list.includes("all") ? [...roleIds] : list };
  });
}

export function rawRoles() {
  const file = join(LIB, "roles", "roles.yaml");
  if (!existsSync(file)) throw new Error("roles/roles.yaml is missing");
  return parseYaml(readFileSync(file, "utf8")) || {};
}

// Adds custom membership to existing roles and appends new roles.
export function mergeRoles(raw, custom = {}) {
  const roles = { ...(raw.roles || {}) };
  for (const [id, r] of Object.entries(custom)) {
    const cur = Object.hasOwn(roles, id) ? roles[id] : { title: r.title || id, description: r.description || "", agents: [] };
    roles[id] = { ...cur, agents: [...new Set([...(cur.agents || []), ...r.agents])] };
  }
  return { ...raw, roles };
}

// Writes the { base?, roles, presets? } shape back; every string is JSON-quoted (titles are user text).
export function dumpRoles({ base, roles = {}, presets }) {
  const list = (key, items, pad) => (items?.length ? [`${pad}${key}:`, ...items.map((x) => `${pad}  - ${JSON.stringify(x)}`)] : [`${pad}${key}: []`]);
  const section = (name, entries, field) => [`${name}:`, ...Object.entries(entries).flatMap(([id, x]) => [
    `  ${id}:`,
    ...["title", "description"].filter((k) => x?.[k]).map((k) => `    ${k}: ${JSON.stringify(x[k])}`),
    ...list(field, x?.[field], "    "),
  ])];
  return `${[...(base ? list("base", base, "") : []), ...section("roles", roles, "agents"), ...(presets ? section("presets", presets, "roles") : [])].join("\n")}\n`;
}

// -> { base: [ids], roles: [{ id, title, description, agents: [ids], custom? }], presets: [{ id, title, roles: [ids] }] }; throws on a malformed file or unknown agent/role id.
// `custom` ({ agents: [{id}], roles }) adds the user's own agents/roles (see custom.mjs).
export function loadRoles(custom = null) {
  const lib = rawRoles();
  const y = custom ? mergeRoles(lib, custom.roles) : lib;
  const known = libraryAgentIds();
  for (const a of custom?.agents || []) known.add(a.id);
  const base = Array.isArray(y.base) ? y.base : [];
  const roles = Object.entries(y.roles || {}).map(([id, r]) => ({ id, title: r?.title || id, description: r?.description || "", agents: Array.isArray(r?.agents) ? r.agents : [], ...(!Object.hasOwn(lib.roles || {}, id) && { custom: true }) }));
  const unknown = [...base, ...roles.flatMap((r) => r.agents)].filter((a) => !known.has(a));
  if (unknown.length) throw new Error(`roles/roles.yaml lists unknown agent(s): ${[...new Set(unknown)].join(", ")}`);
  return { base, roles, presets: parsePresets(y.presets, roles.map((r) => r.id)) };
}

export const parseRoleIds = (s) => String(s ?? "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => x && x !== "none");

// base ∪ agents of the chosen roles -> sorted unique agent ids. Throws on an unknown role id.
// The reserved id `base` adds nothing: it is how "only the base set" is remembered (an empty list means "no roles").
export function resolveRoles(ids, data = loadRoles()) {
  const out = new Set(data.base);
  const unknown = [];
  for (const id of ids) {
    if (id === "base") continue;
    const r = data.roles.find((x) => x.id === id);
    if (!r) unknown.push(id);
    else r.agents.forEach((a) => out.add(a));
  }
  if (unknown.length) throw new Error(`unknown role(s): ${unknown.join(", ")} (known: ${data.roles.map((r) => r.id).join(", ")})`);
  return [...out].sort();
}

// Remembered roles of a project, or null (= no roles, profile/all applies).
export function projectRoles(dir) {
  const f = join(dir, ".ai", "agent-roles");
  if (!existsSync(f)) return null;
  const ids = parseRoleIds(readFileSync(f, "utf8"));
  return ids.length ? ids : null;
}
