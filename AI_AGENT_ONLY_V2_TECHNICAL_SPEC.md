# Технічне завдання
# AI Agent Only v2 — універсальна multi-agent система для Claude Code та Codex CLI

**Версія документа:** 1.0  
**Дата:** 2026-08-28  
**Цільовий репозиторій:** `SmilnitskiyStas/AI_agent_only`  
**Основний формат:** Markdown / repository-native configuration  
**Статус:** ТЗ на модернізацію існуючої системи

---

## 1. Мета проєкту

Потрібно модернізувати існуючий репозиторій `AI_agent_only` з бібліотеки Claude Code persona-агентів у повноцінну **vendor-neutral multi-agent infrastructure**, яку можна використовувати як мінімум з:

- Claude Code CLI;
- Codex CLI;
- надалі — локальними LLM/runtime без переписування логіки ролей.

Система повинна зберегти сильні сторони поточного підходу:

- окремі ролі агентів;
- чіткі responsibility boundaries;
- `CLAUDE.md`;
- skills;
- task backlog;
- handoff-и;
- task logs;
- living documentation;
- ADR;
- `known-issues.md`;
- human review.

При цьому треба додати:

1. спільне джерело істини для агентів;
2. native adapters для Claude Code та Codex;
3. автоматичний вибір агента;
4. автоматичний вибір рівня моделі;
5. context management;
6. project research;
7. requirements clarification;
8. task DAG;
9. artifact exchange;
10. контроль взаємодії між агентами;
11. review pipeline;
12. метрики якості роботи агентів;
13. контрольовану міграцію зі старої структури.

---

# 2. Ключове обмеження: НЕ використовувати API для запуску агентів

Система призначена для роботи через встановлені користувачем CLI-застосунки:

```text
claude
codex
```

Заборонено будувати основний workflow на:

- Anthropic API;
- OpenAI Responses API;
- прямому API-billing;
- власному inference gateway, якщо він не є опціональним додатковим runtime.

Користувач повинен мати можливість:

```bash
claude
```

або:

```bash
codex
```

і працювати через свою звичайну CLI-сесію.

Уся автоматизація повинна максимально використовувати **native можливості відповідного CLI**.

Якщо певна можливість відсутня в одному runtime, adapter повинен:

1. визначити це;
2. використати підтримуваний fallback;
3. не ламати shared agent definitions;
4. задокументувати деградацію функціональності.

---

# 3. Архітектурний принцип

Не створювати окремо:

```text
Claude agents
Codex agents
```

як два незалежні набори ролей.

Потрібно створити:

```text
                SHARED AI AGENT LIBRARY
                         │
           ┌─────────────┼─────────────┐
           │             │             │
        Agents         Skills       Workflow
           │             │             │
           └─────────────┼─────────────┘
                         │
                      Adapters
                 ┌───────┴────────┐
                 ▼                ▼
            Claude Code          Codex
```

Спільна роль повинна описуватись один раз.

Platform-specific файли повинні:

- генеруватися;
- синхронізуватися;
- або бути тонкими wrappers/adapters.

Не допускається довготривале дублювання бізнес-правил агента в двох незалежних файлах.

---

# 4. Цільова структура репозиторію

Рекомендована структура:

```text
AI_agent_only/
│
├── agents/
│   ├── control/
│   │   ├── task-intake.md
│   │   ├── requirements-analyst.md
│   │   ├── project-researcher.md
│   │   ├── context-manager.md
│   │   ├── project-architect.md
│   │   ├── project-manager.md
│   │   └── review-orchestrator.md
│   │
│   ├── engineering/
│   │   ├── frontend-developer.md
│   │   ├── backend-developer.md
│   │   ├── fullstack-developer.md
│   │   ├── database-engineer.md
│   │   ├── mobile-developer.md
│   │   ├── devops-engineer.md
│   │   ├── qa-engineer.md
│   │   └── security-reviewer.md
│   │
│   ├── product/
│   │   ├── product-designer.md
│   │   ├── ui-ux-designer.md
│   │   ├── accessibility-specialist.md
│   │   ├── seo-specialist.md
│   │   ├── cro-specialist.md
│   │   └── copywriter.md
│   │
│   └── documentation/
│       └── documentation-writer.md
│
├── skills/
│   ├── workflow/
│   ├── research/
│   ├── context/
│   ├── architecture/
│   ├── frontend/
│   ├── backend/
│   ├── database/
│   ├── mobile/
│   ├── devops/
│   ├── qa/
│   ├── security/
│   ├── documentation/
│   └── shared/
│
├── workflow/
│   ├── model-routing.md
│   ├── task-lifecycle.md
│   ├── task-dag.md
│   ├── context-policy.md
│   ├── handoff-policy.md
│   ├── artifact-policy.md
│   ├── review-policy.md
│   ├── escalation-policy.md
│   ├── human-gates.md
│   └── agent-communication-policy.md
│
├── schemas/
│   ├── agent.schema.json
│   ├── task.schema.json
│   ├── handoff.schema.json
│   ├── artifact.schema.json
│   ├── context-package.schema.json
│   └── review.schema.json
│
├── adapters/
│   ├── claude/
│   │   ├── README.md
│   │   ├── model-map.yaml
│   │   ├── generate-agents.*
│   │   └── templates/
│   │
│   └── codex/
│       ├── README.md
│       ├── model-map.yaml
│       ├── generate-config.*
│       └── templates/
│
├── templates/
│   ├── task-log-template.md
│   ├── handoff-template.md
│   ├── research-report-template.md
│   ├── requirements-template.md
│   ├── context-package-template.md
│   ├── artifact-template.md
│   ├── review-template.md
│   ├── adr-template.md
│   └── known-issue-template.md
│
├── scripts/
│   ├── sync-agents.*
│   ├── validate-config.*
│   ├── doctor.*
│   └── report-agent-usage.*
│
├── .claude/
│   └── GENERATED_OR_ADAPTER_FILES
│
├── AGENTS.template.md
├── CLAUDE.template.md
├── README.md
└── MIGRATION.md
```

Фінальна структура може бути адаптована під фактичні native conventions Claude Code/Codex, але separation на:

- shared definitions;
- platform adapters;
- runtime state;

повинен залишитися.

---

# 5. Shared agent definition

Кожен агент повинен мати vendor-neutral definition.

Приклад:

```yaml
---
id: backend-developer
category: engineering
version: 2

summary: Implements backend APIs, application services and integrations.

responsibilities:
  - api
  - application-services
  - domain-logic
  - integrations
  - backend-tests

must_not:
  - redesign frontend without assignment
  - silently change architecture
  - silently change public API contracts

default_model_tier: standard

allowed_model_tiers:
  - cheap
  - standard
  - reasoning

risk_escalation:
  security: reasoning
  financial: reasoning
  destructive_data_change: reasoning
  cross_system_architecture: reasoning

required_context:
  - project-rules
  - current-task
  - relevant-requirements
  - relevant-architecture
  - relevant-api-contracts
  - relevant-known-issues

produces:
  - code
  - tests
  - task-log
  - api-contract-artifact

handoff_targets:
  - frontend-developer
  - qa-engineer
  - project-manager
---
```

Після frontmatter — детальна людсько-зрозуміла інструкція.

---

# 6. Native Claude Code adapter

Claude adapter повинен перетворювати shared definitions у native Claude Code agents/subagents.

Необхідно:

- використовувати native agent discovery;
- створювати коректний YAML frontmatter;
- задавати `name`;
- задавати якісний `description`;
- задавати модель або model behavior там, де CLI це підтримує;
- задавати tools / disallowed tools;
- підключати skills нативно там, де це підтримується;
- не використовувати старий патерн `general-purpose + read persona.md`, якщо native subagent дає кращий механізм.

Приклад цільового Claude agent:

```yaml
---
name: backend-developer
description: >
  Implement backend endpoints, services, domain logic and integrations.
  Use for backend implementation. Do not use for architecture-only tasks.
model: sonnet
tools: Read, Write, Edit, Bash, Glob, Grep
---

# Backend Developer
...
```

### Важливо

Генератор не повинен сліпо покладатися на приклад у цьому ТЗ.

Перед реалізацією він зобов'язаний перевірити актуальну документацію встановленої/підтримуваної версії Claude Code і використовувати лише валідні поля.

---

# 7. Codex adapter

Codex adapter повинен використовувати актуальні native механізми Codex CLI.

Мінімум:

- `AGENTS.md` або його актуальний еквівалент;
- skills/instructions, якщо runtime їх підтримує;
- project-level rules;
- локальні правила для окремих директорій, якщо це підтримується;
- model/reasoning configuration тільки в підтримуваний спосіб.

Не потрібно штучно копіювати Claude subagent architecture один-в-один.

Мета adapter-а:

> надати Codex ті самі ролі, responsibilities, guardrails, skills, task protocol і artifacts у найбільш нативній для Codex формі.

Якщо Codex CLI на поточній версії не підтримує еквівалент native named subagents:

- shared agent definitions все одно залишаються source of truth;
- adapter формує коректні `AGENTS.md` / instructions / skills;
- routing реалізується тим способом, який реально підтримує Codex;
- unsupported capability фіксується в compatibility matrix.

---

# 8. Runtime compatibility matrix

Створити:

```text
adapters/COMPATIBILITY.md
```

Приклад:

| Capability | Claude Code | Codex CLI | Fallback |
|---|---|---|---|
| Native named subagents | yes/no | yes/no | instruction routing |
| Per-agent model | yes/no | yes/no | model tier recommendation |
| Agent-local tools | yes/no | yes/no | project permissions |
| Skills | yes/no | yes/no | inline referenced skill |
| Separate context | yes/no | yes/no | compact context package |
| Parallel agents | yes/no | yes/no | sequential DAG |
| Native hooks | yes/no | yes/no | scripts |
| Project instructions | yes | yes | required |

Matrix повинен формуватися на основі фактично перевірених можливостей, а не припущень.

---

# 9. Нові control-plane агенти

## 9.1 Task Intake / Router

### Відповідальність

Перша класифікація user request.

Повинен визначити:

```yaml
task_type:
complexity:
risk:
ambiguity:
affected_domains:
candidate_agents:
requires_research:
requires_architecture:
requires_human_clarification:
```

Task Intake не реалізує код.

### Model tier

За замовчуванням:

```text
cheap
```

---

## 9.2 Requirements Analyst

Реалізує `grill-me` підхід.

Повинен знайти:

- неоднозначності;
- пропущені edge cases;
- бізнес-рішення, які AI не має права вигадувати;
- acceptance criteria;
- affected systems;
- security/privacy implications;
- offline/online behavior;
- roles/permissions;
- failure behavior.

### Формат результату

```yaml
status: READY | NEEDS_HUMAN_INPUT

known:
  ...

unknown:
  ...

blocking_questions:
  ...

assumptions:
  ...

acceptance_criteria:
  ...
```

### Правило

Не задавати десятки питань, якщо задача тривіальна.

Запускати тільки коли ambiguity/risk достатні.

---

# 10. Project Researcher

Це один з найважливіших нових агентів.

Перед реалізацією нетривіальної задачі він повинен знайти:

- релевантні модулі;
- source of truth;
- аналогічні реалізації;
- ADR;
- contracts;
- schema;
- tests;
- known issues;
- git history при необхідності;
- документацію;
- існуючі conventions.

### Заборонено

- писати production code;
- змінювати архітектуру;
- створювати нові патерни без потреби.

### Результат

```yaml
task_id:

relevant_files:
  - path:
    reason:

existing_patterns:
  - ...

contracts:
  - ...

architecture_decisions:
  - ...

tests:
  - ...

known_issues:
  - ...

risks:
  - ...

source_of_truth:
  - ...
```

### Retrieval strategy

Не починати з vector DB.

Перший рівень:

- repository tree;
- grep/ripgrep;
- symbol search;
- AST search;
- git;
- filenames;
- docs;
- LLM reranking.

Vector RAG — окремий майбутній етап.

---

# 11. Context Manager

Context Manager не повинен пересилати агенту весь проєкт.

Він формує **Context Package**.

Приклад:

```yaml
task_id: TASK-128

goal:
  Implement partial order refund

include:
  rules:
    - CLAUDE.md#backend-rules

  requirements:
    - SPEC.md#returns

  architecture:
    - docs/architecture.md#payments

  decisions:
    - ADR-017

  code:
    - src/orders/OrderService.cs
    - src/payments/RefundService.cs

  contracts:
    - artifacts/contracts/refund-api.v1.json

  known_issues:
    - ISSUE-044

excluded:
  - unrelated UI modules
  - unrelated reporting module

open_questions: []
```

---

# 12. Context budget policy

Створити `workflow/context-policy.md`.

Заборонити бездумно завантажувати:

```text
весь repository
всю docs/
весь spec
всі task logs
всю історію попереднього агента
```

### Принцип

```text
Minimum sufficient context
```

### Контекстні рівні

```yaml
cheap_task:
  target: small

standard_task:
  target: medium

architecture_task:
  target: larger_but_curated
```

Не хардкодити конкретні token limits без перевірки можливостей поточних моделей.

### При зростанні контексту

Використовувати:

1. summarization;
2. source references;
3. artifact extraction;
4. old-context eviction;
5. fresh subagent/session;
6. human escalation при аномальному зростанні.

---

# 13. Source references замість копіювання всього контексту

Compact context повинен містити посилання на source of truth.

Приклад:

```yaml
sources:
  - path: src/orders/OrderService.cs
    symbol: CreateReturn
    purpose: current return flow

  - path: docs/decisions.md
    anchor: ADR-017
    purpose: payment idempotency rule
```

Agent при необхідності дочитує джерело.

---

# 14. Model routing

Система не повинна прив'язувати shared agent напряму до vendor model name.

Замість:

```yaml
model: sonnet
```

у shared layer:

```yaml
default_model_tier: standard
```

Три базові tiers:

```text
cheap
standard
reasoning
```

---

# 15. Claude model map

Початкова рекомендація:

```yaml
cheap: haiku
standard: sonnet
reasoning: opus
```

Але model map повинен бути окремим конфігом:

```text
adapters/claude/model-map.yaml
```

щоб модель можна було змінити без редагування всіх агентів.

---

# 16. Codex model map

Створити:

```text
adapters/codex/model-map.yaml
```

Не хардкодити назви моделей з цього ТЗ.

Adapter повинен використовувати актуальний набір моделей/режимів, доступний у Codex CLI.

За можливості mapping повинен враховувати:

- cheap/fast;
- standard;
- strong reasoning;
- reasoning effort.

---

# 17. Dynamic model escalation

Default agent tier — лише початкова точка.

Router може підвищити tier.

Наприклад:

```yaml
agent: backend-developer
default: standard

task:
  complexity: high
  risk: high
  architecture_impact: true

resolved_model_tier: reasoning
```

---

# 18. Dynamic model downgrade

Так само проста задача не повинна автоматично використовувати дорогу модель лише через роль.

Приклад:

```yaml
agent: backend-developer

task:
  change: add DTO field
  complexity: low
  risk: low

resolved_model_tier: cheap
```

якщо runtime і policy це дозволяють.

---

# 19. Правила model tier

## cheap

Для:

- routing;
- PM operations;
- status updates;
- file discovery;
- simple research;
- summarization;
- docs synchronization;
- mechanical edits;
- context filtering;
- basic classification.

## standard

Для:

- звичайної coding implementation;
- frontend;
- backend;
- database changes;
- normal debugging;
- tests;
- normal review;
- UI implementation.

## reasoning

Для:

- architecture;
- hard debugging;
- distributed systems;
- security-sensitive design;
- фінансових транзакцій;
- destructive data migrations;
- concurrency;
- offline sync;
- complex refactoring;
- cross-system design;
- складних ambiguity cases.

### Головне правило

```text
Use the cheapest model tier that can reliably complete the task.
```

---

# 20. Task DAG

Замість простого backlog потрібно підтримувати dependency graph.

Task:

```yaml
id: TASK-204
title: Implement partial refunds

agent: backend-developer

depends_on:
  - TASK-201

provides:
  - ARTIFACT-API-REFUND-V1

blocks:
  - TASK-205

status: planned
```

---

# 21. Artifact dependencies замість повного task dependencies

Frontend не повинен чекати завершення всього backend, якщо йому потрібен тільки API contract.

Приклад:

```text
                 API Contract
                 /          \
                ▼            ▼
             Backend      Frontend
                │            │
                └─────┬──────┘
                      ▼
                      QA
```

Task може залежати від:

```yaml
requires_artifacts:
  - API-CONTRACT-REFUND-V1
```

а не тільки:

```yaml
depends_on:
  - BACKEND-COMPLETE
```

---

# 22. Artifact Bus

Створити project-runtime convention:

```text
.claude/artifacts/
```

або vendor-neutral:

```text
.ai/artifacts/
```

Рекомендовано vendor-neutral:

```text
.ai/
  artifacts/
    contracts/
    schemas/
    decisions/
    ui-specs/
    test-plans/
    research/
    requirements/
```

---

# 23. Artifact types

Мінімум:

```text
API_CONTRACT
DATA_SCHEMA
UI_SPEC
RESEARCH_REPORT
REQUIREMENTS
ARCHITECTURE_DECISION
TEST_PLAN
SECURITY_FINDINGS
CONTEXT_PACKAGE
```

Кожен artifact повинен мати:

```yaml
id:
type:
version:
created_by:
task_id:
status:
consumers:
source_files:
```

---

# 24. Backend ↔ Frontend synchronization

Заборонити модель:

```text
backend повністю завершує feature
→ frontend тільки після цього починає
```

Для cross-stack feature:

1. requirements;
2. architecture при необхідності;
3. contract;
4. backend/frontend parallel work;
5. integration;
6. QA.

Frontend не повинен самовільно редагувати backend лише тому, що API незручний.

---

# 25. Agent-to-agent communication

Не дозволяти безконтрольний chat mesh:

```text
frontend → backend
backend → database
database → frontend
...
```

Усі requests повинні пройти через:

```text
Interaction Gate
```

---

# 26. Interaction Gate

Interaction Gate оцінює:

```yaml
request:
  from:
  to:
  question:

checks:
  answer_exists_in_artifact:
  answer_exists_in_docs:
  request_is_blocking:
  target_agent_is_correct:
```

Результат:

```yaml
decision: ALLOW | REJECT | REDIRECT
reason:
reference:
```

Дешевий classifier достатній для більшості таких операцій.

---

# 27. Handoff protocol

Зберегти сильний поточний принцип:

> blocker іде через project-manager, а не хаотично до довільного агента.

Handoff повинен містити:

```yaml
task_id:
from:
to:
status:
reason:
completed:
artifacts:
open_questions:
blockers:
next_expected_action:
```

---

# 28. Human gates

Людина обов'язково залишається в циклі.

AI не повинен сам приймати irreversible/high-impact рішення.

Обов'язковий human gate для:

- великих product requirement ambiguity;
- destructive database migration;
- production data deletion;
- architecture replacement;
- auth/security boundary change;
- secrets/credentials;
- payment/financial critical flow;
- legal/compliance assumptions;
- final merge/release, якщо політика проєкту так вимагає.

---

# 29. Review pipeline

Після implementation:

```text
Implementation Agent
        ↓
Self checks
        ↓
Independent Review Agent
        ↓
Static Analysis / Tests
        ↓
Human Review
```

Reviewer не повинен бути тією самою agent session, що виконувала implementation.

---

# 30. Review Orchestrator

Новий control-agent.

Визначає, які review потрібні:

```yaml
code_review:
security_review:
qa:
accessibility:
seo:
database_review:
```

Не треба запускати всі review агенти на кожну зміну.

---

# 31. Review anti-ping-pong rule

Заборонити нескінченний цикл:

```text
Agent A review
→ Agent B fix
→ Agent A review
→ Agent B fix
→ ...
```

Встановити:

- обмежену кількість autonomous fix cycles;
- після повторного суттєвого disagreement → human review;
- AI findings повинні бути evidence-based.

---

# 32. Known Issues / Long-term project memory

Зберегти поточну концепцію:

```text
known-issues.md
```

Кожний реальний виправлений bug:

```yaml
issue:
root_cause:
fix:
prevention:
affected_patterns:
```

Але більше не змушувати кожного агента бездумно читати весь файл.

Context Manager повинен retrieval-ити релевантні lessons.

---

# 33. Розширена Project Memory

Рекомендована project-specific структура:

```text
.ai/memory/
  known-issues.md
  architecture-decisions/
  implementation-patterns.md
  rejected-approaches.md
  glossary.md
```

Не створювати фейкову “пам'ять”.

У memory потрапляє тільки інформація, підтверджена:

- кодом;
- рішенням людини;
- accepted ADR;
- реально завершеною задачею.

---

# 34. Existing agents: зберегти і модернізувати

Не видаляти без причини існуючі ролі:

- project-architect;
- project-manager;
- documentation-writer;
- security-reviewer;
- devops-engineer;
- frontend-developer;
- fullstack-developer;
- backend-developer;
- database-engineer;
- product-designer;
- ui-ux-designer;
- seo-specialist;
- cro-specialist;
- copywriter;
- qa-engineer;
- accessibility-specialist.

Для кожного:

1. винести shared definition;
2. уточнити responsibility boundary;
3. додати model tier;
4. додати expected inputs;
5. додати produces/artifacts;
6. додати escalation conditions;
7. додати handoff targets;
8. визначити tools;
9. визначити skills;
10. прибрати дублювання.

---

# 35. Новий mobile-developer

Додати role:

```text
mobile-developer
```

Для:

- React Native / Expo або іншого мобільного стеку;
- native platform differences;
- mobile navigation;
- local storage;
- offline behavior;
- push notifications;
- permissions;
- API integration;
- mobile testing.

Не змішувати mobile responsibility з frontend web.

---

# 36. Skills architecture

Skills поділити на:

## A. Shared methodology skills

Не залежать від runtime:

```text
workflow/context-loading
workflow/task-handoff
workflow/resolve-known-issue
workflow/code-review
workflow/create-adr
workflow/create-contract
workflow/root-cause-analysis
```

## B. Domain skills

```text
backend/create-api-endpoint
backend/create-service-layer
database/create-migration
frontend/create-form
mobile/offline-storage
security/review-auth
...
```

## C. Platform adapters

Тільки metadata/wrapper, необхідний Claude/Codex.

---

# 37. Skill design requirements

Кожен skill:

- одна конкретна компетенція;
- короткий trigger description;
- чіткі prerequisites;
- inputs;
- steps;
- validation;
- output;
- failure/escalation conditions;
- не дублює загальні engineering standards.

---

# 38. Personal Engineering Standards

Зберегти як foundational shared skill.

Він повинен бути stack-agnostic наскільки можливо.

Stack-specific правила винести окремо:

```text
nextjs
aspnet-core
react-native
postgres
docker
```

---

# 39. Rules hierarchy

Повинен бути чіткий precedence:

```text
1. Runtime/system safety rules
2. Project root instructions
3. Accepted ADR / architecture rules
4. Project spec / requirements
5. Current task
6. Agent responsibilities
7. Skill procedure
8. Historical patterns / memory
```

Якщо є конфлікт:

- не мовчки вибирати;
- визначити source of truth;
- при невизначеності ескалувати.

---

# 40. Source of Truth policy

Визначити типи істини:

```text
Business requirements → PROJECT_SPEC
Architecture → accepted ADR + architecture docs
API → current contract artifact/code
Database → migrations/schema/code
Task status → task store
Known issue → known-issues
Runtime behavior → tests + code
```

Документація, що суперечить коду, повинна бути позначена як stale і виправлена окремо.

---

# 41. Task lifecycle

Розширити поточні статуси:

```text
draft
needs_clarification
researched
planned
ready
in_progress
blocked
review
changes_requested
done
cancelled
```

Не всі проєкти зобов'язані використовувати всі стани.

---

# 42. Definition of Ready

Task `ready`, якщо:

```yaml
goal_defined: true
acceptance_criteria_defined: true
blocking_questions: 0
required_dependencies_available: true
required_context_resolvable: true
assigned_agent_known: true
```

---

# 43. Definition of Done

Task `done`, якщо:

```yaml
implementation_completed: true
required_tests_pass: true
required_reviews_complete: true
artifacts_updated: true
task_log_written: true
docs_updated_if_needed: true
known_issue_recorded_if_applicable: true
human_gate_passed_if_required: true
```

---

# 44. Task complexity classifier

Класифікувати:

```text
trivial
low
medium
high
critical
```

На основі:

- кількості affected modules;
- architecture impact;
- data migration;
- security;
- concurrency;
- financial impact;
- external integrations;
- offline behavior;
- ambiguity;
- irreversible effects.

---

# 45. Risk classifier

Мінімальні flags:

```yaml
security:
privacy:
financial:
data_loss:
migration:
external_integration:
production:
architecture:
cross_platform:
concurrency:
offline_sync:
```

---

# 46. Model routing decision record

У task log записувати:

```yaml
agent: backend-developer

model:
  tier: standard
  runtime: claude
  resolved_model: sonnet
  reason: normal backend implementation

escalations: []
```

Якщо runtime не дозволяє отримати exact model — не вигадувати.

---

# 47. Usage / quality analytics без API billing

Потрібна project-level статистика не тільки token usage.

Логувати:

```yaml
task_id:
agent:
runtime:
model_tier:
resolved_model_if_known:
status:
retry_count:
human_corrections:
review_findings:
tests_failed_before:
tests_failed_after:
duration_if_observable:
context_compaction_count:
```

Не робити обов'язковою точну вартість токенів, якщо CLI її не надає.

---

# 48. Agent effectiveness report

Створити script:

```text
scripts/report-agent-usage.*
```

Результат:

```text
Agent                  Tier       Tasks   Retry   Human fixes
project-manager        cheap        48      2%       1%
backend-developer      standard     71      7%       5%
project-architect      reasoning    16      0%       0%
```

Ціль:

> визначити найдешевший tier, який стабільно дає потрібну якість.

---

# 49. Commands

Поточні slash/persona commands переглянути.

Не підтримувати дублюючий command лише тому, що є однойменний agent.

Залишити commands там, де вони є user-facing workflow shortcuts:

```text
/fix-bug
/review-code
/refactor-module
/create-page
/generate-docs
```

Persona commands типу:

```text
/backend
/frontend
/pm
```

залишати лише якщо вони реально корисні для ручного override.

---

# 50. Автоматичний routing vs manual override

За замовчуванням:

```text
auto-routing
```

Користувач має право явно сказати:

```text
Use backend-developer
Use reasoning tier
Do not use Opus
Do not spawn reviewer
```

Manual instruction має пріоритет над heuristic routing, якщо не порушує safety/project rules.

---

# 51. Parallelism

Паралельно виконувати тільки незалежні задачі.

Перед parallel spawn перевірити:

- чи не редагують ті самі файли;
- чи немає contract dependency;
- чи не потрібне рішення іншого агента;
- чи є merge conflict risk.

---

# 52. Vertical slices

Для feature development віддавати перевагу vertical slice:

```text
requirements
→ contract
→ minimal backend + frontend
→ integration test
→ expand
```

а не:

```text
спочатку весь backend
→ потім весь frontend
```

коли це створює зайві dependencies.

---

# 53. Security boundaries

Security reviewer:

- review only за замовчуванням;
- не виправляє production code без окремої assignment;
- знаходить evidence;
- класифікує severity;
- не створює фальшиві security findings.

Critical security changes → human gate.

---

# 54. Documentation policy

Living docs оновлюються не “після кожного чиха”.

Оновлювати, якщо змінилися:

- architecture;
- API;
- schema;
- integration;
- deployment;
- security model;
- important behavior;
- accepted conventions.

---

# 55. Doctor / validation

Створити:

```bash
./scripts/doctor
```

або platform-appropriate equivalent.

Перевіряє:

- чи є `claude`;
- версію Claude Code;
- чи є `codex`;
- версію Codex;
- available adapter capabilities;
- malformed agents;
- duplicate IDs;
- broken skill references;
- missing templates;
- invalid model map;
- unsupported frontmatter;
- stale generated files.

---

# 56. Validation script

Створити:

```bash
./scripts/validate-config
```

Повинен завершуватися non-zero при:

- duplicate agent id;
- undefined skill;
- invalid handoff target;
- invalid model tier;
- cyclic hard dependency;
- malformed schema;
- platform adapter drift.

---

# 57. Sync / generation

Створити один command:

```bash
./scripts/sync-agents
```

Він:

1. читає `agents/`;
2. валідовує;
3. генерує/оновлює Claude adapter files;
4. генерує/оновлює Codex instructions;
5. не перезаписує project runtime state;
6. показує diff summary.

---

# 58. Generated file policy

Generated files повинні мати header:

```text
GENERATED FILE — DO NOT EDIT DIRECTLY
Source: agents/backend-developer.md
```

Зміни робляться в shared source.

---

# 59. Migration без big-bang rewrite

Реалізовувати поетапно.

## Phase 0 — Audit

- зафіксувати поточну структуру;
- перелічити всі agents;
- перелічити skills;
- перелічити commands;
- перелічити templates;
- знайти дублювання;
- знайти Claude-specific assumptions.

Output:

```text
MIGRATION_AUDIT.md
```

---

# 60. Phase 1 — Shared schema

Створити:

- agent schema;
- task schema;
- handoff schema;
- artifact schema;
- model tiers;
- rules hierarchy.

Не змінювати роботу існуючої системи.

---

# 61. Phase 2 — Migrate existing agents

По одному перенести поточні roles в `agents/`.

Для кожного:

- preserve behavior;
- preserve guardrails;
- preserve skills;
- додати metadata;
- не додавати зайвих responsibilities.

---

# 62. Phase 3 — Claude native adapter

Перевести Claude Code на native agent mechanism.

Acceptance:

- один `claude` session;
- automatic agent selection;
- agent-specific model behavior;
- separate agent context де це підтримує CLI;
- manual override залишається.

---

# 63. Phase 4 — Control agents

Додати:

```text
task-intake
requirements-analyst
project-researcher
context-manager
review-orchestrator
```

Спочатку без складного зовнішнього orchestrator code.

---

# 64. Phase 5 — Artifacts + DAG

Додати:

- artifacts;
- contract dependencies;
- task DAG;
- parallel-ready tasks;
- interaction gate.

---

# 65. Phase 6 — Codex adapter

Підключити ті самі shared definitions до Codex.

Acceptance:

- Codex отримує ті самі responsibilities/guardrails;
- Codex не потребує копії ролей вручну;
- compatibility differences documented.

---

# 66. Phase 7 — Metrics

Додати:

- routing logs;
- model tier logs;
- retry;
- human correction;
- review findings;
- agent effectiveness report.

---

# 67. Phase 8 — Optional RAG

Тільки якщо filesystem/code retrieval перестає вистачати.

Можливі:

- embeddings;
- pgvector;
- Qdrant;
- semantic code index.

RAG не є prerequisite для v2.

---

# 68. Phase 9 — Optional external orchestrator

LangGraph/LangChain або власний orchestrator розглядати тільки після того, як native CLI workflow показав реальне обмеження.

Не будувати orchestration framework “про запас”.

---

# 69. Self-improvement

Не дозволяти агентам самостійно переписувати свої system rules на основі одного failure.

Замість цього:

```text
failure
→ known issue
→ repeated pattern
→ human-approved rule/skill update
```

Self-improvement лише через evidence + review.

---

# 70. Backward compatibility

На перехідному етапі:

- старий `CLAUDE.template.md` повинен залишатися usable;
- старі skills не видаляти до завершення migration;
- старі commands не ламати без migration note;
- `MIGRATION.md` повинен містити exact steps.

---

# 71. README v2

Новий README повинен пояснювати:

1. що таке shared agent library;
2. Claude Code setup;
3. Codex setup;
4. як створити нового агента;
5. як створити skill;
6. model tiers;
7. routing;
8. project state;
9. artifacts;
10. handoffs;
11. human gates;
12. troubleshooting.

---

# 72. How to create new agent

У README додати canonical procedure:

```text
1. Copy agent template
2. Assign unique ID
3. Define narrow responsibility
4. Define must_not
5. Set default model tier
6. Set allowed tiers
7. Set required context
8. Set outputs/artifacts
9. Link skills
10. Define handoff targets
11. Validate
12. Run sync
13. Test Claude adapter
14. Test Codex adapter
```

---

# 73. Agent template

Створити:

```text
templates/agent-template.md
```

з повним frontmatter/schema.

---

# 74. How to create new skill

Canonical procedure:

```text
1. One capability
2. Define trigger
3. Inputs
4. Preconditions
5. Procedure
6. Validation
7. Output
8. Failure conditions
9. Escalation
10. Register references
11. Validate on both adapters
```

---

# 75. Tests

Потрібні не тільки syntax tests.

Створити сценарії:

### Scenario A

```text
"Update task status and write daily summary"
```

Expected:

```text
project-manager
cheap tier
```

### Scenario B

```text
"Add normal CRUD endpoint"
```

Expected:

```text
backend-developer
standard tier
```

### Scenario C

```text
"Design offline POS sync with idempotency and conflict resolution"
```

Expected:

```text
requirements/research if necessary
project-architect
reasoning tier
```

### Scenario D

```text
"Find where refund is currently implemented"
```

Expected:

```text
project-researcher / native explore equivalent
cheap tier
read-only
```

### Scenario E

```text
"Change hero button text"
```

Expected:

- no heavy architecture pipeline;
- cheapest sufficient path.

---

# 76. Routing evaluation

Для test cases перевіряти:

```yaml
correct_agent:
correct_tier:
unnecessary_agents_not_spawned:
human_gate_correct:
context_minimal:
artifacts_correct:
```

---

# 77. Anti-overengineering acceptance

Система НЕ пройшла acceptance, якщо простий запит:

```text
"зміни колір кнопки"
```

автоматично запускає:

```text
requirements
research
architect
PM
frontend
QA
security
review
docs
```

Routing повинен бути пропорційним задачі.

---

# 78. Non-functional requirements

## Maintainability

Одна shared role — одне source of truth.

## Portability

Не блокуватися на одному vendor.

## Transparency

Можна зрозуміти:

- хто виконував task;
- чому;
- на якому tier;
- які artifacts створено;
- які decisions прийнято.

## Cost awareness

Дорогий model tier використовується тільки коли є причина.

## Safety

Destructive/high-risk операції мають gates.

---

# 79. Definition of success v2

Проєкт вважається успішним, коли користувач може:

```bash
claude
```

описати feature і система:

1. класифікує задачу;
2. при потребі уточнює;
3. знаходить релевантний context;
4. вибирає агента;
5. вибирає model tier;
6. створює tasks/dependencies;
7. передає мінімальний context;
8. виконує implementation;
9. передає artifacts;
10. робить потрібне review;
11. залишає human final control.

І той самий shared roster можна використовувати через:

```bash
codex
```

з platform-specific adapter behavior.

---

# 80. Заборонені реалізаційні рішення

Не робити:

1. два незалежні набори agents для Claude і Codex;
2. API як обов'язкову основу;
3. RAG до появи реальної потреби;
4. LangGraph до появи реальної потреби;
5. безконтрольні agent-to-agent chats;
6. unlimited review loops;
7. loading entire repository into every context;
8. hardcoded model name у shared agent;
9. автоматичні irreversible рішення без human gate;
10. дублювання rules між десятками agent files.

---

# 81. Порядок виконання AI-агентом, який реалізовуватиме це ТЗ

Перед будь-яким кодом:

1. Прочитати поточний `README.md`.
2. Прочитати `CLAUDE.template.md`.
3. Побудувати inventory `.claude/agents`.
4. Побудувати inventory `.claude/skills`.
5. Побудувати inventory `.claude/commands`.
6. Побудувати inventory `.claude/templates`.
7. Перевірити актуальну документацію Claude Code.
8. Перевірити актуальну документацію Codex CLI.
9. Не припускати підтримку feature без перевірки.
10. Створити `MIGRATION_AUDIT.md`.
11. Запропонувати final directory structure.
12. Після цього виконувати Phase 1.

---

# 82. Правило імплементації

Не переписувати весь репозиторій за один прохід.

Кожна phase:

```text
implementation
→ validation
→ migration notes
→ review
→ next phase
```

---

# 83. Git strategy

Для модернізації:

```text
feature/agent-system-v2
```

або аналогічна feature branch.

Не змішувати migration з unrelated product changes.

Коміти — логічні:

```text
chore: add shared agent schemas
refactor: migrate project manager agent
feat: add claude native adapter
feat: add context manager
feat: add artifact protocol
feat: add codex adapter
```

---

# 84. Результати, які повинні бути в репозиторії

Обов'язкові deliverables:

```text
README.md
MIGRATION.md
MIGRATION_AUDIT.md

agents/
skills/
workflow/
schemas/
adapters/
templates/
scripts/

CLAUDE.template.md
AGENTS.template.md
```

Плюс generated/native runtime config.

---

# 85. Acceptance checklist

## Shared architecture

- [ ] один source of truth для roles;
- [ ] Claude adapter;
- [ ] Codex adapter;
- [ ] no mandatory API.

## Agents

- [ ] існуючі agents мігровані;
- [ ] task-intake;
- [ ] requirements-analyst;
- [ ] project-researcher;
- [ ] context-manager;
- [ ] review-orchestrator;
- [ ] mobile-developer.

## Routing

- [ ] task classification;
- [ ] model tier;
- [ ] risk escalation;
- [ ] cheap downgrade;
- [ ] manual override.

## Context

- [ ] minimal context;
- [ ] source refs;
- [ ] compaction;
- [ ] known issue retrieval.

## Collaboration

- [ ] task DAG;
- [ ] artifacts;
- [ ] contract dependencies;
- [ ] handoff;
- [ ] interaction gate.

## Quality

- [ ] independent review;
- [ ] tests;
- [ ] human gates;
- [ ] no infinite ping-pong.

## Tooling

- [ ] doctor;
- [ ] validate;
- [ ] sync;
- [ ] compatibility matrix;
- [ ] usage/quality report.

---

# 86. Пріоритет MVP

Якщо весь обсяг занадто великий, MVP v2 повинен містити тільки:

```text
1. Shared agent schema
2. Migration existing agents
3. Claude native adapter
4. Model tiers
5. Project Researcher
6. Requirements Analyst
7. Context Manager
8. Artifact protocol
9. Task DAG
10. Metrics
```

Codex adapter — наступний milestone, але shared architecture повинна бути спроєктована так, щоб він додавався без повторного переписування agents.

---

# 87. Основна продуктова ідея

`AI_agent_only v2` — це не бібліотека промптів для Claude.

Це:

> portable engineering operating system for coding agents.

Агенти, skills, workflow, context rules і artifacts належать цій системі.

Claude Code, Codex та майбутні локальні LLM — лише runtimes, у яких ці ролі виконуються.

---

# 88. Кінцева схема

```text
                           USER
                             │
                             ▼
                       TASK INTAKE
                             │
                  ┌──────────┴──────────┐
                  │                     │
          clarification needed       clear
                  │                     │
                  ▼                     │
        REQUIREMENTS ANALYST            │
                  │                     │
                  └──────────┬──────────┘
                             ▼
                    PROJECT RESEARCHER
                             │
                             ▼
                      CONTEXT MANAGER
                             │
                             ▼
                    PROJECT ARCHITECT
                     only if needed
                             │
                             ▼
                          TASK DAG
                             │
                             ▼
                     PROJECT MANAGER
              ┌──────────────┼───────────────┐
              ▼              ▼               ▼
           Backend        Frontend         Mobile
              │              │               │
              └──────────────┼───────────────┘
                             ▼
                        ARTIFACT BUS
                             │
                             ▼
                     REVIEW ORCHESTRATOR
                     ┌───────┼────────┐
                     ▼       ▼        ▼
                    QA    Security   Other
                     └───────┼────────┘
                             ▼
                         HUMAN REVIEW
```

Runtime resolution:

```text
shared agent
     │
     ├── model tier: cheap / standard / reasoning
     │
     └── runtime adapter
              │
        ┌─────┴─────┐
        ▼           ▼
   Claude Code     Codex
```

---

# 89. Заключне правило

Головна мета системи — не максимальна кількість агентів.

Головна мета:

```text
правильний агент
+
правильна модель
+
мінімально достатній контекст
+
правильний момент виконання
+
контрольований handoff
+
незалежний review
+
людина на критичних рішеннях
```

Саме це повинно бути основним критерієм усіх архітектурних рішень у `AI_agent_only v2`.
