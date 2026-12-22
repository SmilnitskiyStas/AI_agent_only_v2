# AI Agent Only

**Portable engineering operating system for coding agents.** Одна бібліотека ролей,
skills, workflow-правил і artifact-конвенцій — виконується як у Claude Code, так і в
Codex CLI (і в майбутніх runtime) без переписування логіки ролей.

Це не бібліотека промптів для одного інструмента. Ролі, skills, workflow і artifacts
належать **системі**; Claude Code й Codex — лише runtime, у яких вони виконуються.

## Документація

| Що шукаєте | Де |
|---|---|
| Моделі, routing, артефакти, новий агент чи skill, troubleshooting | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Програма Agent System, нові проєкти, ролі, власні агенти, релізи | [docs/APP.md](docs/APP.md) |
| Оренда GPU на Vast.ai | [modules/vast/README.md](modules/vast/README.md) |
| Правила додавання нової можливості | [docs/RULES.md](docs/RULES.md) |
| Які сторонні плагіни підключати поруч | [docs/PLUGINS.md](docs/PLUGINS.md) |
| План упорядкування та Obsidian | [docs/SYSTEM_PLAN_UA.md](docs/SYSTEM_PLAN_UA.md) |
| Зміни по версіях | [CHANGELOG.md](CHANGELOG.md) |
| Перехід з v1 | [MIGRATION.md](MIGRATION.md), [docs/history/](docs/history/) |

## Структура

```
agents/            SOURCE OF TRUTH — 42 ролі (control/ engineering/ product/ media/ game/ documentation/)
skills/            SOURCE — 113 skills (<domain>/<slug>/SKILL.md); shared/ + stacks/ + mobile/
workflow/          vendor-neutral правила: model routing, task lifecycle, DAG, context,
                   handoff, artifacts, interaction gate, review, escalation, human gates
schemas/           JSON Schema для agent / task / handoff / artifact / context-package / review / hook
templates/         скелети: agent, task, task-log, handoff, artifact, adr, requirements, hooks-config, ...
hooks/             SOURCE — task-log-sync, path-deny-list, dependency-gate (+ scripts/, zero-dep Node)
adapters/
  claude/          -> .claude/agents/*.md, .claude/skills/*/SKILL.md,
                      .claude/hooks/**, .claude/settings.hooks.json    (+ model-map.yaml)
  codex/           -> .codex/agents/*.toml, AGENTS.md roster           (+ model-map.yaml)
  COMPATIBILITY.md перевірена матриця можливостей обох runtime
scripts/           sync-agents · validate-config · doctor · release · ui-server · vast ·
                   apply-hook-settings · dispatch-codex  (Node ≥18, 0 deps)
app/  ui/          десктопна програма Agent System і сторінка в її вікні
modules/           підключувані можливості програми (vast/): логіка, маршрути, панель, інструкція
roles/ profiles/   набори агентів для проєкту
docs/              документація; docs/history/ — документи переходу з v1
.claude/  .codex/  GENERATED adapter output (+ .claude/commands/ — 7 hand-maintained)
.ai/               vendor-neutral RUNTIME STATE convention (artifacts, memory, logs)
.worktrees/        git worktrees for delegated Codex runs (scripts/dispatch-codex.mjs), gitignored
CLAUDE.template.md  AGENTS.template.md
```

**Джерело істини — `agents/` і `skills/`.** `.claude/` і `.codex/` генеруються; редагувати
їх напряму не можна (мають header `GENERATED — DO NOT EDIT`).

## Швидкий старт

```bash
node scripts/doctor.mjs           # перевірити середовище (claude, codex, версії, конфіг)
node scripts/sync-agents.mjs      # згенерувати .claude/ і .codex/ зі спільних джерел
node scripts/validate-config.mjs  # перевірити схему й крос-посилання (non-zero при помилці)
node --test "tests/unit/*.test.mjs"  # unit-тести (yaml, схеми, refs, агенти, hooks, плагін)
node scripts/report-agent-usage.mjs --runs   # аналітика запусків субагентів (потрібен hook agent-run-log)
node scripts/build-plugin.mjs --profile backend-service   # зібрати тестовий Claude Code плагін у dist/plugin/
claude plugin validate dist/plugin/ai-agent-library
claude --plugin-dir dist/plugin/ai-agent-library          # спробувати плагін у живій сесії
```

### Claude Code

1. `node scripts/sync-agents.mjs`
2. Скопіювати в проєкт: `.claude/agents/`, `.claude/skills/`, `.claude/hooks/`,
   `.claude/commands/`, а також `workflow/`, `schemas/`, `templates/`.
3. `CLAUDE.template.md` → `CLAUDE.md`; заповнити секцію "Проєкт", обрати stack pack і
   варіант backend-шару.
4. (опційно) `templates/hooks-config-template.yaml` → `.ai/hooks.config.yaml`,
   вказати свої `deny_paths`/`approved_packages`, потім
   `node scripts/apply-hook-settings.mjs --apply` — явний крок, який вмикає hooks у
   `.claude/settings.json` (`workflow/hooks-policy.md`).
5. `claude` — субагенти доступні автоматично; делегування за `description`, або явно
   `@backend-developer` / "use the backend-developer subagent".

### Codex CLI

1. `node scripts/sync-agents.mjs`
2. Скопіювати `.codex/agents/` + `workflow/`, `schemas/`, `templates/`.
3. `AGENTS.template.md` → `AGENTS.md` (лишити маркери `<!-- roster:start/end -->` —
   ростер синхронізується автоматично). У `config.toml`: `[agents]` `enabled = true`.
4. `codex` — ролі через `.codex/agents/*.toml`; складні паралельні задачі розбиваються
   на субагентів (`multi_agent`).
