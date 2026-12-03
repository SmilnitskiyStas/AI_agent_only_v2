// The module mechanism, and that every module in the library is complete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadModules, renderPage } from "../../scripts/lib/modules.mjs";
import { parseYaml } from "../../scripts/lib/yaml.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("every module loads and points at existing agents, skills and a role", async () => {
  const errors = [];
  const modules = await loadModules(root, (m) => errors.push(m));
  assert.deepEqual(errors, []);
  assert.ok(modules.some((m) => m.id === "vast"));
  const roles = parseYaml(readFileSync(join(root, "roles", "roles.yaml"), "utf8")).roles;
  for (const m of modules) {
    assert.ok(m.title && m.description, m.id);
    assert.ok(existsSync(join(m.dir, "README.md")), `${m.id}: README.md`);
    if (m.role) assert.ok(roles[m.role], `${m.id}: role ${m.role}`);
    for (const s of m.skills || []) assert.ok(existsSync(join(root, "skills", s, "SKILL.md")), `${m.id}: skill ${s}`);
    for (const a of m.agents || []) assert.ok(roles[m.role]?.agents.includes(a), `${m.id}: agent ${a} is not in its role`);
  }
});

test("panels land in the page; a broken module is skipped, the rest stay", async () => {
  const modules = await loadModules(root);
  const page = renderPage(readFileSync(join(root, "ui", "index.html"), "utf8"), modules);
  assert.ok(page.includes('id="vastP"') && page.includes("function renderVast"));
  assert.ok(!page.includes("modules:panels") && !page.includes("modules:scripts"));

  const tmp = mkdtempSync(join(tmpdir(), "modules-"));
  const add = (id, server) => {
    mkdirSync(join(tmp, "modules", id), { recursive: true });
    writeFileSync(join(tmp, "modules", id, "module.yaml"), `id: ${id}\ntitle: t\ndescription: d\n`);
    writeFileSync(join(tmp, "modules", id, "server.mjs"), server);
  };
  add("broken", "throw new Error('boom');\n");
  add("greedy", 'export default { routes: { "GET /api/state": () => 1 } };\n');
  add("good", 'export default { routes: { "GET /api/good": () => 1 } };\n');
  const errors = [];
  const loaded = await loadModules(tmp, (m) => errors.push(m));
  assert.deepEqual(loaded.map((m) => m.id), ["good"]);
  assert.equal(errors.length, 2);
  rmSync(tmp, { recursive: true, force: true });
});
