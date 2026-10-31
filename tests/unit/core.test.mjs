import { test } from "node:test";
import assert from "node:assert/strict";
import { parseYaml, parseFrontmatter } from "../../scripts/lib/yaml.mjs";
import { validate } from "../../scripts/lib/jsonschema.mjs";
import { rewriteRefs } from "../../scripts/lib/refs.mjs";
import { loadAgents, loadModelMap, resolveModel, loadProfile, loadJson } from "../../scripts/lib/core.mjs";

test("yaml: nested map, lists, inline arrays, folded scalar", () => {
  const y = parseYaml("a: 1\nb:\n  c: x\nl:\n  - one\n  - two\ni: [p, q]\nf: >-\n  hello\n  world\n");
  assert.deepEqual(y, { a: 1, b: { c: "x" }, l: ["one", "two"], i: ["p", "q"], f: "hello world" });
});

test("frontmatter splits data and body", () => {
  const { data, body } = parseFrontmatter("---\nid: x\n---\n\n# Title\n");
  assert.equal(data.id, "x");
  assert.equal(body.trim(), "# Title");
});

test("jsonschema: enum, required, additionalProperties", () => {
  const s = { type: "object", required: ["t"], additionalProperties: false, properties: { t: { enum: ["a", "b"] } } };
  assert.equal(validate({ t: "a" }, s).length, 0);
  assert.ok(validate({ t: "z" }, s).length > 0);
  assert.ok(validate({}, s).length > 0);
  assert.ok(validate({ t: "a", extra: 1 }, s).length > 0);
});

test("refs: library mode untouched, project mode, plugin prefix", () => {
  const src = "see workflow/model-routing.md and skills/workflow/create-adr and schemas/review.schema.json";
  assert.equal(rewriteRefs(src, { projectMode: false }), src);
  assert.match(
    rewriteRefs(src, { projectMode: true }),
    /\.claude\/workflow\/model-routing\.md.*\.claude\/skills\/create-adr.*\.claude\/schemas\/review\.schema\.json/
  );
  assert.match(rewriteRefs(src, { prefix: "${CLAUDE_PLUGIN_ROOT}" }), /\$\{CLAUDE_PLUGIN_ROOT\}\/workflow\/model-routing\.md/);
});

test("every shared agent validates and keeps invariants", () => {
  const { agents, problems } = loadAgents();
  assert.deepEqual(problems, []);
  assert.ok(agents.length >= 22);
  for (const a of agents) {
    assert.ok(a.data.allowed_model_tiers.includes(a.data.default_model_tier), a.data.id);
    assert.ok(!/(haiku|sonnet|opus|fable|gpt-\d)/i.test(JSON.stringify(a.data)), `${a.data.id}: hardcoded model name`);
    const pre = a.data.preload_skills || [];
    assert.ok(pre.length <= 2, `${a.data.id}: preload_skills must stay 0-2`);
    for (const s of pre) assert.ok((a.data.skills || []).includes(s), `${a.data.id}: preload not in skills`);
  }
});

test("model maps resolve every tier used by any agent, for both runtimes", () => {
  const { agents } = loadAgents();
  const tiers = new Set(agents.flatMap((a) => a.data.allowed_model_tiers));
  for (const rt of ["claude", "codex"]) {
    const mm = loadModelMap(rt);
    for (const t of tiers) assert.ok(resolveModel(t, mm).model, `${rt}:${t}`);
  }
});

test("profiles only reference real agents", () => {
  const { agents } = loadAgents();
  const ids = new Set(agents.map((a) => a.data.id));
  for (const name of ["backend-service", "nextjs-marketing"]) {
    for (const id of loadProfile(name).include) assert.ok(ids.has(id), `${name}: ${id}`);
  }
  assert.equal(loadProfile("full").include, "all");
});

test("agent schema and task schema agree on tiers", () => {
  const a = loadJson("schemas/agent.schema.json").$defs.tier.enum;
  const t = loadJson("schemas/task.schema.json").properties.model.properties.tier.enum;
  assert.deepEqual(a, t);
});
