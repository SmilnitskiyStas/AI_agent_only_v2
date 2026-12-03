# MIGRATION_AUDIT.md

**Фаза:** Phase 0 (Audit) з `AI_AGENT_ONLY_V2_TECHNICAL_SPEC.md` §59, §81.
**Дата:** 2026-08-28
**Гілка:** `feature/agent-system-v2`
**Мета:** зафіксувати поточну структуру, фактичні можливості runtime, дублювання й
Claude-специфічні припущення — до будь-якої зміни коду. Джерело істини для планування
Phase 1+.

---

## 1. Метод

- Прочитано: `README.md`, `CLAUDE.template.md`, усі 16 `.claude/agents/*.md` (повністю або
  head), `.claude/skills/workflow/context-loader.md`, репрезентативні skill/command файли,
  усі імена в `.claude/{skills,commands,templates}`.
- Runtime перевірено фактично: `claude --version`, `codex --version`, `codex features list`,
  `codex --help`, `~/.codex/config.toml`, стрічки в `codex.exe`, `~/.codex/models_cache.json`,
  офіційна документація Claude Code subagents.
- **Не** покладались на приклади зі спеку для назв полів/моделей.

---

## 2. Runtime capabilities (перевірено)

| Можливість | Claude Code 2.1.197 | Codex CLI 0.144.1 | Джерело перевірки |
|---|---|---|---|
| Named subagents (файли) | **так** — `.claude/agents/*.md`, YAML frontmatter | **так** — `.codex/agents/*.toml` + `~/.codex/agents/*.toml`; feature `multi_agent` = stable | docs.claude.com; стрічки `.codex/agents`, `developer_instructions` у `codex.exe`; `codex features list` |
| Поля опису агента | `name`, `description`, `tools`, `disallowedTools`, `model`, `skills`, `effort`, `permissionMode`, `memory`, `hooks`, `mcpServers`, `maxTurns`, `color`, `isolation`, `background`, `initialPrompt` | `name`, `description`, `developer_instructions`, `model`, `model_reasoning_effort`, `model_reasoning_summary`, `model_verbosity`, `sandbox_mode`, `nickname_candidates`, `mcp_servers`, `skills.config`; реєстрація `[agents.<name>]` + `config_file` у `config.toml` | офіційні docs / стрічки бінарника |
| Per-agent модель | `model:` → `sonnet\|opus\|haiku\|fable\|inherit\|<full-id>` | `model` + `model_reasoning_effort` (`low\|medium\|high`) | — |
| Auto-delegation за `description` | так | так (instruction-based / explicit / proactive) | — |
| Вкладені subagents | так, глибина 3 (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`) | так, `[agents] max_concurrent_threads_per_session` (деф. 6–8) | — |
| Окремий контекст subagent | так (не успадковує історію; Explore/Plan без CLAUDE.md) | так (ізольований thread, повертає summary) | — |
| Skills | так — preload через `skills:` + runtime discovery через `Skill` tool | так — `~/.codex/skills/`, `skill_mcp_dependency_install` = stable | `codex features list` |
| Native read-only explore-агент | так — вбудований `Explore` (і `Plan`) | вбудовані `default` / `worker` / `explorer` (потребує звірки в Phase 6) | docs / блоги |
| Hooks | так | так — feature `hooks` = stable | `codex features list` |
| Project instructions | `CLAUDE.md` (+ вкладені) | `AGENTS.md` (проєкт / вкладені / `~/.codex/AGENTS.md`), рекоменд. <150 рядків | — |
| Rules / permissions | `settings.json` `permissions` | `~/.codex/rules/*.rules` (`prefix_rule(...)`), `/permissions`, `sandbox_mode` | `~/.codex/rules/default.rules` |
| Artifacts (native) | ні (робимо конвенцією) | експериментально — feature `artifact` = under development (не використовувати) | `codex features list` |

**Реальні моделі Codex (з `models_cache.json`):** `gpt-5.6-sol` (default, demanding
reasoning), `gpt-5.6-terra` (speed/exploration), `gpt-5.6-luna` (fast/narrow), `gpt-5.5`,
`gpt-5.4`, `gpt-5.4-mini`. Реасонінг-рівні в конфізі: `low` / `medium` / `high`.

**Локальний контекст користувача:** `~/.claude/settings.json` містить
`"model": "qwen2.5-coder:7b"` і `"defaultMode": "plan"` — тобто Claude Code подекуди
ганяється на локальній моделі. Це підсилює доцільність tier-абстракції (§14): local-model
адаптер зможе мапити tiers по-своєму. Врахувати в `adapters/` (можливий третій
`model-map` профіль).

**Висновок для §8 COMPATIBILITY.md:** обидва runtime підтримують усі базові поняття v2
(named subagents, per-agent model, tools/sandbox, skills, project instructions, hooks,
nested/parallel). Відмінності — переважно у **форматі** (Markdown+YAML проти TOML) і
термінології, тому генератор виправданий, а не «про запас».

---

## 3. Інвентар

### 3.1 Агенти — 16 (`.claude/agents/*.md`)

Формат: прозовий `# Agent: <Name>` → `## Role` → `## Responsibilities` → `## Context to
Load` → доменні секції → `## Skills to Use`. **Без YAML frontmatter. Без `tools`/`model`.**

| Файл | Категорія v2 | Tier (пропозиція) | Нотатки |
|---|---|---|---|
| `project-architect.md` | control | reasoning | ADR, декомпозиція, конфлікти між агентами |
| `project-manager.md` | control | cheap | ⚠️ каже «всіх 14 агентів» — стале число (фактично 16) |
| `documentation-writer.md` | documentation | cheap→standard | веде `.claude/docs/*`, ADR, glossary, known-issues |
| `frontend-developer.md` | engineering | standard | Next.js/React/Tailwind/shadcn/Framer |
| `fullstack-developer.md` | engineering | standard | Server Actions + ~14 сутностей даних; **альтернатива** backend+database |
| `backend-developer.md` | engineering | standard | окремий backend-сервіс; **альтернатива** fullstack |
| `database-engineer.md` | engineering | standard→reasoning | схема/міграції/індекси; **альтернатива** fullstack |
| `devops-engineer.md` | engineering | standard | GitHub Actions, Lighthouse-гейт, go-live |
| `qa-engineer.md` | engineering | standard | unit/component/e2e/SEO тести, Lighthouse-пороги |
| `security-reviewer.md` | engineering | reasoning | тільки рев'ю, не виправляє |
| `product-designer.md` | product | standard→reasoning | Discovery: позиціонування, IA, контент-модель |
| `ui-ux-designer.md` | product | standard | tokens, specs компонентів, theme, motion |
| `accessibility-specialist.md` | product | standard | WCAG 2.2 AA, рев'ю specs до імплементації |
| `seo-specialist.md` | product | cheap→standard | metadata, structured data, keyword-кластери |
| `cro-specialist.md` | product | standard | hero/CTA, friction форм, аналітична таксономія |
| `copywriter.md` | product | standard | uk/en копірайтинг, наратив кейсів, блог |

Немає (додати за спеком): `task-intake`, `requirements-analyst`, `project-researcher`,
`context-manager`, `review-orchestrator` (control), `mobile-developer` (engineering).

### 3.2 Команди — 23 (`.claude/commands/*.md`)

**16 persona (1:1 з агентами)** — `accessibility, architect, backend, copywriting, cro,
database, devops, docs, frontend, fullstack, pm, product-design, qa, security, seo,
ui-ux-design`. Кожна має frontmatter `description` + `argument-hint`, body ≈ переказ
відповідного агента (Context to load / Skills / Workflow / Rules). **Дублює вміст агентів.**

**7 generic workflow** — `create-blog-post, create-case-study, create-page, fix-bug,
generate-docs, refactor-module, review-code`. Це справжні user-facing shortcuts.

За §49: 16 persona-команд → видалити (auto-routing + `@agent` замінюють); 7 generic →
лишити (можливо генерувати з shared).

### 3.3 Skills — 66 файлів

- **2 auto-discovered** (`skills/{name}/SKILL.md`, YAML `name`+`description`):
  `personal-engineering-standards` (stack-agnostic ядро + місцями Next.js-специфіка),
  `nextjs-marketing-architect` (повний Next.js playbook).
- **6 `workflow/`** (flat, без frontmatter): `context-loader`, `create-handoff`,
  `create-task-log`, `resolve-known-issue`, `review-completed-task`, `update-task-status`.
- **58 доменних** (flat, без frontmatter) у 12 теках: `accessibility` (4), `backend` (5),
  `copywriting` (4), `cro` (4), `database` (4), `frontend` (5), `fullstack` (6),
  `product-design` (5), `qa` (6), `security` (4), `seo` (5), `ui-ux-design` (4).
- Механізм підключення доменних skills — **власна конвенція** (агент явно перелічує шляхи
  в `## Skills to Use`), не нативний discovery.

### 3.4 Templates — 10 (`.claude/templates/*.md`)

Процесні: `task-log`, `handoff`, `bug-report`, `review`, `decision`.
Контентні: `case-study`, `service-page`, `blog-post`, `industry-page`.
Doc-скелет: `known-issues-doc`.

Немає (додати за спеком): `agent-template`, `research-report`, `requirements`,
`context-package`, `artifact`, `adr` (є `decision` — перевірити, чи покриває), нове
`known-issue` (є `known-issues-doc` — це скелет цілого файлу, не окремого запису).

---

## 4. Claude-специфічні припущення (треба зняти для vendor-neutral)

1. **Механізм спавну:** `CLAUDE.template.md` і всі 16 persona-команд прописують «спавн як
   `general-purpose` з промптом прочитати `.claude/agents/{роль}.md`». Обидва runtime тепер
   мають нативні subagents — патерн застарілий (§6, §32 спеку).
2. **Шляхи `.claude/`** зашиті всюди — в агентах, skills, командах, `CLAUDE.template.md`,
   `context-loader.md`. Vendor-neutral контент має жити поза `.claude/`; `.claude/` і
   `.codex/` — генеровані адаптером.
3. **`CLAUDE.md` як єдиний носій правил** — «Multi-Agent Workflow», «Token Efficiency»,
   «AI Workflow», rules hierarchy розкидані в шаблоні. Для Codex потрібен `AGENTS.md`;
   правила мають стати `workflow/*.md` і генеруватись в обидва.
4. **`context-loader.md`** дублює правила читання контексту з `CLAUDE.template.md` —
   обидва треба звести в один `workflow/context-policy.md`.
5. **Термінологія:** «головна сесія оркеструє» — Claude-центрична; для Codex це
   «orchestrator thread». Формулювати нейтрально.
6. Немає model-tier поняття взагалі — модель ніде не задається (ні в агентах, ні в
   командах). Потрібні `default_model_tier` + `adapters/*/model-map.yaml`.

---

## 5. Дублювання й неузгодженості

| Що | Деталь | Дія в v2 |
|---|---|---|
| persona-команди ↔ агенти | 16 команд переказують body агентів | видалити persona-команди (§49) |
| `context-loader.md` ↔ `CLAUDE.template.md` | правила «що читати перед задачею» у двох місцях | звести в `workflow/context-policy.md` |
| `skills/backend/add-validation.md` ↔ `skills/fullstack/add-validation.md` | **не ідентичні**: backend — stack-agnostic layered; fullstack — Next.js Server Action + Zod | shared `skills/shared/add-validation` (концепт) + стек-специфіка у stack pack |
| `backend-developer`+`database-engineer` ↔ `fullstack-developer` | свідома альтернатива, але тримається на виносках у README/CLAUDE | закодувати в shared def (`allowed_when` / профілі проєкту) |
| PM «14 агентів» | стале число | виправити при міграції (не хардкодити число) |
| `decision-template.md` ↔ потрібний `adr-template.md` | перевірити покриття формату ADR зі спеку §5/§30 project-architect | звірити, за потреби доповнити |
| `known-issues-doc-template.md` | скелет цілого файлу, не запису | лишити + додати `known-issue-template.md` (один запис, §32) |

---

## 6. Плейсхолдери в обігу

`{PROJECT_NAME}`, `{PROJECT_SPEC}`, `{BRAND_NAME}`, `{DOMAIN}` — розкидані по агентах,
skills, командах, `CLAUDE.template.md`. У v2 shared-шар має бути **повністю project-agnostic**
(жодних `{BRAND_NAME}` в описі ролі); проєктні змінні лишаються тільки в
`CLAUDE.template.md` / `AGENTS.template.md` і в стек/доменних skill-паках.

Сильний ухил всього контенту в один сценарій — **Next.js bilingual marketing/portfolio
сайт з лід-формами й mini-CRM**. Доменні skills (`cro`, `seo`, `copywriting`,
`product-design`) і частина `fullstack`/`frontend` — фактично один stack pack. Це треба
чесно винести в `skills/stacks/nextjs-marketing/`, а ядро ролей зробити нейтральним (§38).

---

## 7. Матриця «поточне → v2»

| Поточне | Стає у v2 | Тип операції |
|---|---|---|
| `.claude/agents/<role>.md` (body) | `agents/<category>/<role>.md` (frontmatter + той самий body, уточнені `must_not`) | migrate + enrich |
| — | `agents/control/{task-intake,requirements-analyst,project-researcher,context-manager,review-orchestrator}.md` | new (Phase 4) |
| — | `agents/engineering/mobile-developer.md` | new (Phase 4) |
| `.claude/skills/workflow/*` (6) | `skills/workflow/*` + база для `workflow/{context-policy,handoff-policy,review-policy}.md` | move + split |
| `.claude/skills/<domain>/*` (58) | `skills/<domain>/*`; сильно стек-специфічні → `skills/stacks/nextjs-marketing/` | move + reclassify |
| `.claude/skills/personal-engineering-standards/` | `skills/shared/engineering-standards/` + винесена стек-специфіка | move + split (§38) |
| `.claude/skills/nextjs-marketing-architect/` | `skills/stacks/nextjs-marketing/` | move |
| `.claude/templates/*` (10) | `templates/*` + нові (agent, research-report, requirements, context-package, artifact, adr, known-issue) | move + add |
| `.claude/commands/{16 persona}` | видалити; заміна — auto-routing + `@agent` + manual override (§50) | delete + MIGRATION note |
| `.claude/commands/{7 generic}` | лишити (кандидат на генерацію з shared) | keep |
| `CLAUDE.template.md` (розділи workflow) | `workflow/*.md` (source) → генерує `CLAUDE.md` + `AGENTS.md` секції | split + generate |
| `README.md` | повний rewrite під v2 (§71–72) | rewrite |
| — | `schemas/*.json`, `adapters/{claude,codex}/**`, `scripts/*.mjs`, `AGENTS.template.md`, `MIGRATION.md`, `.ai/` конвенції | new |

---

## 8. Ризики й застороги

1. **Обсяг.** Спек = ~89 секцій; реалізувати за §82 суворо пофазно, кожна фаза —
   валідація + migration note + review + коміт. Не робити big-bang (§59, §70, §82).
2. **Over-engineering (§77, §89).** Artifact bus / task DAG / interaction gate —
   **конвенція + JSON Schema + policy-doc + перевірка у `validate-config`**, без окремого
   рушія/сервісу. Оркеструє головна CLI-сесія.
3. **Codex multi-agent під активним розвитком.** `multi_agent` stable, але `multi_agent_v2`
   — under development. TOML-схему `.codex/agents/` **перепровірити** на момент Phase 6
   (можливі нові поля). `COMPATIBILITY.md` — жива таблиця.
4. **Backward compat (§70).** До кінця міграції: `.claude/` лишається робочим; старі
   skills/commands не видаляти до Phase 3; кожне зняття — рядок у `MIGRATION.md`.
5. **Model names.** Ніколи не хардкодити у shared-шарі. Тільки `adapters/*/model-map.yaml`,
   значення звіряти з `claude` / `codex` встановленої версії (Codex-моделі змінюються що
   реліз — див. `notice.model_migrations` в `config.toml`).
6. **Runtime state поза бібліотекою.** `.claude/docs|tasks|logs`, `.ai/artifacts`,
   `.ai/memory` — не комітяться (як зараз). Комітимо лише templates + policy.

---

## 9. Наступний крок

Phase 1 — Shared schema + кістяк структури (`schemas/`, `workflow/`, `templates/` нові,
`agent.schema.json`), **без зміни поточної робочої системи**. Деталі — план
`starry-plotting-scroll.md`.
