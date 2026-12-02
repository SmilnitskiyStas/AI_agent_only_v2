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

// -> { base: [ids], roles: [{ id, title, description, agents: [ids] }] }; throws on a malformed file or unknown agent id.
export function loadRoles() {
  const file = join(LIB, "roles", "roles.yaml");
  if (!existsSync(file)) throw new Error("roles/roles.yaml is missing");
  const y = parseYaml(readFileSync(file, "utf8")) || {};
  const known = libraryAgentIds();
  const base = Array.isArray(y.base) ? y.base : [];
  const roles = Object.entries(y.roles || {}).map(([id, r]) => ({ id, title: r?.title || id, description: r?.description || "", agents: Array.isArray(r?.agents) ? r.agents : [] }));
  const unknown = [...base, ...roles.flatMap((r) => r.agents)].filter((a) => !known.has(a));
  if (unknown.length) throw new Error(`roles/roles.yaml lists unknown agent(s): ${[...new Set(unknown)].join(", ")}`);
  return { base, roles };
}

export const parseRoleIds = (s) => String(s ?? "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => x && x !== "none");

// base ∪ agents of the chosen roles -> sorted unique agent ids. Throws on an unknown role id.
export function resolveRoles(ids, data = loadRoles()) {
  const out = new Set(data.base);
  const unknown = [];
  for (const id of ids) {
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
