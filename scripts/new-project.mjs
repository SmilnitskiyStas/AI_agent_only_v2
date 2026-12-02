#!/usr/bin/env node
// Bootstrap a NEW project with the orchestrator already installed and committed, so a GitHub
// "Project" (Claude Code desktop) or a Codex session sees it from the very first thread.
//
//   node scripts/new-project.mjs <dir> [--profile full|backend-service|nextjs-marketing]
//                                      [--roles developer,designer]   (instead of a profile; see roles/roles.yaml)
//                                      [--name "Human name"] [--summary "one sentence"]
//                                      [--github private|public] [--repo <repo-name>] [--no-commit]
//
// What it does (in order): refuse a non-empty dir -> git init -b main -> vendor the library into
// .agent-system/ -> write CLAUDE.md, AGENTS.md (roster + model-budget blocks), .gitignore, an
// initialised memory bank -> sync (.claude/, .codex/, .agents/skills) -> validate -> first commit
// -> (--github) `gh repo create ... --push`.
// Only the `session-context` hook is enabled (it writes nothing into the repo): it injects the start protocol
// and the memory-bank context at every session start, in every branch/worktree. Logging hooks stay off.
// Publishing happens only with --github.
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib/core.mjs";
import { parseRoleIds, resolveRoles } from "./lib/roles.mjs";
import { libraryInfo } from "./lib/version.mjs";
import { catalogRoles } from "./lib/custom.mjs";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d = null) => (flag(n) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const VALUE_FLAGS = new Set(["profile", "roles", "name", "summary", "github", "repo"]);
const positional = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--") && VALUE_FLAGS.has(argv[i - 1].slice(2))));
const target = positional[0];
const fail = (m) => { console.error(`✗ ${m}`); process.exit(1); };
if (!target) fail("usage: node scripts/new-project.mjs <dir> [--profile p] [--name n] [--summary s] [--github private|public] [--repo r] [--no-commit]");

const dir = resolve(target);
const profile = opt("profile", "full");
const github = opt("github");
if (github && !["private", "public"].includes(github)) fail('--github must be "private" or "public"');
if (!existsSync(join(ROOT, "profiles", `${profile}.yaml`))) fail(`unknown profile "${profile}" (profiles/*.yaml)`);
const roles = parseRoleIds(opt("roles", ""));
try { resolveRoles(roles, catalogRoles()); } catch (e) { fail(e.message); }
const name = opt("name", basename(dir));
const repoName = opt("repo", basename(dir));
const summary = opt("summary", "[одне речення: що це за продукт і для кого]");

if (existsSync(dir) && readdirSync(dir).length) fail(`${dir} is not empty — new-project only creates fresh projects (use vendor-into.mjs for an existing one)`);

const run = (cmd, args, cwd = dir) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.status !== 0) fail(`${cmd} ${args.join(" ")}\n${r.stderr || r.stdout}`);
  return r.stdout;
};
const node = (script, ...a) => run(process.execPath, [script, ...a]);
const step = (m) => console.log(`• ${m}`);

mkdirSync(dir, { recursive: true });
step(`git init -b main  (${dir})`);
run("git", ["init", "-q", "-b", "main"]);

step("vendoring the orchestrator into .agent-system/");
node(join(ROOT, "scripts/vendor-into.mjs"), dir);

const lib = libraryInfo();
writeFileSync(join(dir, "CLAUDE.md"), `# ${name}

${summary}

Оркестратор: agent-system v${lib.version} (\`.agent-system/\`, версія — \`.agent-system/.vendor.json\`).
Оновлення: \`/update-agents\` (Claude Code) або \`node .agent-system/scripts/update-agent-system.mjs\`.

## Старт кожної сесії / гілки
<!-- start-protocol:start -->
<!-- start-protocol:end -->

## Правила роботи
- Відповідай українською. Малі кроки, один PR = одна задача.
- Спершу переюзай наявне; мінімум нового коду (правило minimal-change). Модель/effort підвищуй
  лише після конкретної невдачі і на один рівень за раз (\`.agent-system/workflow/rules/model-budget.md\`).
- Для доменних задач використовуй іменованих агентів з \`.claude/agents/\` (Codex: \`.codex/agents/\`).
- Контекст між сесіями: \`.ai/memory/activeContext.md\` (memory bank).
- Не змінюй \`.agent-system/\` вручну: проєктні розширення живуть у \`.ai/agents\`, \`.ai/skills\`, \`.ai/agent-overlay.yaml\`.

## Проєкт
<!-- Заповніть: стек, структура, команди збірки/тестів, посилання на spec. -->
`);

writeFileSync(join(dir, "AGENTS.md"), `# ${name} — інструкції для Codex

${summary}

Працюй малими кроками. Віддавай перевагу іменованому агенту з ростера нижче (\`.codex/agents/\`)
замість generic \`worker\`: модель і effort уже задані. Правила проєкту — \`CLAUDE.md\`.

## Старт кожної сесії / гілки
<!-- start-protocol:start -->
<!-- start-protocol:end -->

## Ростер агентів
<!-- roster:start -->
<!-- roster:end -->

## Model budget
<!-- model-budget:start -->
<!-- model-budget:end -->
`);

writeFileSync(join(dir, ".gitignore"), ".ai/logs/\n.ai/state/\n.worktrees/\n.claude/settings.local.json\nnode_modules/\n");

const rosterArgs = roles.length ? ["--roles", roles.join(",")] : ["--profile", profile];
step(`sync (${roles.length ? `roles: ${roles.join(",")}` : `profile: ${profile}`})`);
const sync = join(dir, ".agent-system/scripts/sync-agents.mjs");
node(sync, "--project", dir, ...rosterArgs);
node(join(dir, ".agent-system/scripts/sync-agents.mjs"), "--project", dir, "--check");
step("validating config");
node(join(dir, ".agent-system/scripts/validate-config.mjs"), "--project", dir);
node(join(dir, ".agent-system/hooks/scripts/lib/memory-bank.mjs"), "init", "--cwd", dir);
const applyHooks = join(dir, ".agent-system/scripts/apply-hook-settings.mjs");
node(applyHooks, "--project", dir, "--apply", "--only", "session-context");
node(applyHooks, "--project", dir, "--codex", "--apply", "--only", "session-context");

if (flag("no-commit")) {
  console.log(`\n✓ created ${dir} (not committed: --no-commit).`);
  process.exit(0);
}

step("first commit");
const hasIdentity = spawnSync("git", ["config", "user.email"], { cwd: dir, encoding: "utf8" }).stdout.trim();
const ident = hasIdentity ? [] : ["-c", "user.name=agent-system", "-c", "user.email=agent-system@localhost"];
run("git", ["add", "-A"]);
run("git", [...ident, "-c", "core.autocrlf=false", "commit", "-q", "-m", `chore: initial project with agent-system v${lib.version} (profile: ${profile})`]);

if (github) {
  step(`gh repo create ${repoName} --${github} --push`);
  const r = spawnSync("gh", ["repo", "create", repoName, `--${github}`, "--source", dir, "--remote", "origin", "--push"], { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) fail(`gh repo create failed (is gh logged in?):\n${r.stderr || r.stdout}\nThe local repo is committed; retry with: gh repo create ${repoName} --${github} --source . --remote origin --push`);
  console.log(r.stdout.trim());
}

const agents = readdirSync(join(dir, ".claude/agents")).length;
console.log(`
✓ ${name}: agent-system v${lib.version}, ${agents} agents (profile ${profile}), committed on main.${github ? "" : "\n  Not published. To publish: gh repo create <name> --private --source . --remote origin --push"}

Next (Projects, in the desktop app):
  1. Create a Project and add the GitHub repository (Environment -> Repositories in every thread).
  2. Open a NEW thread; check that .agent-system/.vendor.json says ${lib.version}.
  3. Fill the "Проєкт" section of CLAUDE.md, then start the first task.`);
