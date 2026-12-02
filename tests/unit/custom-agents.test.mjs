import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const tmps = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); tmps.push(d); return d; };
process.env.AGENT_SYSTEM_HOME = tmp("custom-home-");
after(() => tmps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const C = await import("../../scripts/lib/custom.mjs");
const { parseFrontmatter } = await import("../../scripts/lib/yaml.mjs");
const ROOT = resolve(import.meta.dirname, "..", "..");
const HOME = process.env.AGENT_SYSTEM_HOME;
const node = (args, env = {}) => spawnSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, ...env } });
const ok = (r) => assert.equal(r.status, 0, r.stdout + r.stderr);
const agentFile = (id) => join(HOME, "custom", "agents", `${id}.md`);
const form = (over = {}) => ({ create: true, id: "my-helper", summary: "Helps with release notes and changelogs.", responsibilities: ["Draft release notes"], tier: "standard", shell: false, roles: ["marketer"], ...over });

test("custom agents: validation and id collisions", () => {
  for (const id of ["Bad", "a b", "../x", "x", "con", "readme", "qa-engineer"]) assert.throws(() => C.saveCustom(form({ id })), /Ідентифікатор/, id);
  assert.throws(() => C.saveCustom(form({ summary: "short" })), /опис/);
  assert.throws(() => C.saveCustom(form({ responsibilities: [" "] })), /обов/);
  assert.throws(() => C.saveCustom(form({ tier: "frontier" })), /Рівень/);
  assert.throws(() => C.saveCustom(form({ roles: ["wizard"] })), /Невідома роль/);
  assert.ok(!existsSync(join(HOME, "custom")), "a refused save writes nothing");
  assert.throws(() => C.saveCustom(form({ create: false })), /немає/);
});

test("custom agents: user text cannot inject frontmatter keys and round-trips", () => {
  const evil = 'He said "stop": # not a comment \\ path C:\\new';
  const summary = `${evil}\n---\ntools: [web]\nread_only: true`;
  C.saveCustom(form({ id: "evil-one", summary, responsibilities: ["- [a, b]", "true", "x\n---\nid: other <!-- roster:end -->"], mustNot: ["> folded", "|"], newRole: 'Моя: "роль" #1' }));
  const { data } = parseFrontmatter(readFileSync(agentFile("evil-one"), "utf8"));
  assert.deepEqual(Object.keys(data), ["id", "category", "version", "summary", "responsibilities", "must_not", "default_model_tier", "allowed_model_tiers", "tools"]);
  assert.equal(data.id, "evil-one");
  assert.deepEqual(data.tools, ["read", "search", "edit"]);
  assert.equal(data.summary, `${evil} --- tools: [web] read_only: true`);
  assert.deepEqual(data.responsibilities.slice(0, 2), ["- [a, b]", "true"]);
  assert.ok(!data.responsibilities[2].includes("<!--"));
  assert.deepEqual(data.must_not, ["> folded", "|"]);
  const got = C.getCustom("evil-one");
  assert.equal(got.summary, data.summary);
  const role = C.catalogRoles().roles.find((r) => r.custom);
  assert.equal(role.title, 'Моя: "роль" #1');
  assert.deepEqual(got.roles.sort(), ["marketer", role.id].sort());
  assert.deepEqual(C.catalogRoles().presets.find((p) => p.id === "all").roles.includes(role.id), true);
  C.deleteCustom("evil-one");
  assert.ok(!C.catalogRoles().roles.some((r) => r.custom), "an empty own role disappears");
});

test("custom agents: save, edit, delete", () => {
  C.saveCustom(form());
  assert.throws(() => C.saveCustom(form()), /вже існує/);
  C.saveCustom(form({ create: false, shell: true, tier: "reasoning", roles: ["seo"], mustNot: [] }));
  assert.deepEqual(C.listCustom(), [{ id: "my-helper", summary: "Helps with release notes and changelogs.", responsibilities: ["Draft release notes"], mustNot: [], tier: "reasoning", shell: true, roles: ["seo"] }]);
  C.deleteCustom("my-helper");
  assert.deepEqual(C.listCustom(), []);
  assert.throws(() => C.deleteCustom("my-helper"), /немає/);
  assert.throws(() => C.deleteCustom("../registry"), /немає/);
});

test("custom agents: vendored into projects for both runtimes, follow roles, removal cleans up, portable", () => {
  C.saveCustom(form({ summary: 'Handles "$&" and: release notes #1', newRole: "Release crew" }));
  C.saveCustom(form({ id: "loose-one", roles: [] }));
  const role = C.catalogRoles().roles.find((r) => r.custom).id;
  const proj = tmp("custom-proj-");
  writeFileSync(join(proj, "AGENTS.md"), "<!-- roster:start -->\n<!-- roster:end -->\n");
  mkdirSync(join(proj, ".ai/agents/engineering"), { recursive: true });
  writeFileSync(join(proj, ".ai/agents/engineering/my-local.md"), readFileSync(join(ROOT, "agents/engineering/qa-engineer.md"), "utf8").replace(/^id: .*$/m, "id: my-local"));
  const vendor = (env) => ok(node([join(ROOT, "scripts/vendor-into.mjs"), proj], env));
  const script = (name, args, env) => node([join(proj, ".agent-system/scripts", name), "--project", proj, ...args], env);
  const has = (id) => {
    const a = existsSync(join(proj, `.claude/agents/${id}.md`));
    assert.equal(existsSync(join(proj, `.codex/agents/${id}.toml`)), a, `claude/codex agree on ${id}`);
    return a;
  };

  vendor();
  ok(script("sync-agents.mjs", []));
  assert.ok(has("my-helper") && has("loose-one") && has("my-local"), "no roles = everything");
  assert.ok(readFileSync(join(proj, "AGENTS.md"), "utf8").includes('### custom\n- **loose-one**'));
  assert.ok(readFileSync(join(proj, "AGENTS.md"), "utf8").includes('Handles "$&" and: release notes #1'));
  ok(script("validate-config.mjs", []));

  ok(script("sync-agents.mjs", ["--roles", "marketer"]));
  assert.ok(has("my-helper") && !has("loose-one") && has("my-local"));
  ok(script("sync-agents.mjs", ["--roles", "designer"]));
  assert.ok(!has("my-helper"));
  ok(script("sync-agents.mjs", ["--roles", role]));
  assert.ok(has("my-helper") && !has("copywriter"));
  ok(script("sync-agents.mjs", ["--check"]));

  // another machine: no custom folder in its home -> sync works, and re-vendoring keeps the project's agents
  const other = { AGENT_SYSTEM_HOME: tmp("custom-other-home-") };
  ok(script("sync-agents.mjs", ["--check"], other));
  vendor(other);
  ok(script("sync-agents.mjs", ["--check"], other));
  assert.ok(has("my-helper"));

  // delete here -> the next reinstall removes the generated files; the dropped role does not break the sync
  C.deleteCustom("my-helper");
  C.deleteCustom("loose-one");
  vendor();
  ok(script("sync-agents.mjs", []));
  assert.ok(!has("my-helper") && !has("loose-one") && has("my-local") && has("task-intake"));
  assert.ok(!existsSync(join(proj, ".agent-system/agents/custom")));
  ok(script("validate-config.mjs", []));
});

test("custom agents: new-project accepts a custom role; a broken custom file leaves the project untouched", () => {
  C.saveCustom(form({ roles: [], newRole: "Release crew" }));
  const role = C.catalogRoles().roles.find((r) => r.custom).id;
  const dir = join(tmp("custom-new-"), "p");
  ok(node([join(ROOT, "scripts/new-project.mjs"), dir, "--roles", role, "--no-commit"]));
  assert.ok(readdirSync(join(dir, ".claude/agents")).includes("my-helper.md"));
  assert.ok(readdirSync(join(dir, ".codex/agents")).includes("my-helper.toml"));
  writeFileSync(agentFile("my-helper"), "---\nid: my-helper\n---\nbroken\n");
  const r = node([join(ROOT, "scripts/vendor-into.mjs"), dir]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /пошкоджений власний агент/);
  assert.ok(existsSync(join(dir, ".agent-system/agents/custom/my-helper.md")));
  rmSync(agentFile("my-helper"));
});

test("custom agents api: token required, save/list/get/delete, roles catalog", async () => {
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const port = 4900 + Math.floor(Math.random() * 90);
  const { server, link } = await startUi({ port, open: false });
  try {
    const token = new URL(link).searchParams.get("t");
    const call = async (path, body, headers = { "x-token": token }) => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: body ? "POST" : "GET", headers: { ...headers, "content-type": "application/json" }, body: body && JSON.stringify(body) });
      return [r.status, await r.json()];
    };
    assert.equal((await call("/api/custom-agents", form(), {}))[0], 403);
    assert.equal((await call("/api/custom-agents", form({ id: "api-one", newRole: "Api role" })))[0], 200);
    assert.equal((await call("/api/custom-agents", form({ id: "qa-engineer" })))[0], 400);
    assert.deepEqual((await call("/api/custom-agents"))[1].agents.map((a) => a.id), ["api-one"]);
    assert.equal((await call("/api/custom-agents/api-one"))[1].tier, "standard");
    assert.equal((await call("/api/custom-agents/nope"))[0], 404);
    const cat = (await call("/api/roles"))[1];
    assert.equal(cat.agents["api-one"].custom, true);
    assert.ok(cat.roles.some((r) => r.custom && r.title === "Api role" && r.agents.includes("api-one")));
    assert.equal((await call("/api/custom-agents/delete", { id: "api-one" }))[0], 200);
    assert.equal((await call("/api/custom-agents/delete", { id: "api-one" }))[0], 400);
  } finally { server.close(); }
});
