# AI Agent Only

**Portable engineering operating system for coding agents.** Одна бібліотека ролей,
skills, workflow-правил і artifact-конвенцій — виконується як у Claude Code, так і в
Codex CLI (і в майбутніх runtime) без переписування логіки ролей.

Це не бібліотека промптів для одного інструмента. Ролі, skills, workflow і artifacts
належать **системі**; Claude Code й Codex — лише runtime, у яких вони виконуються.

> Модернізація з v1 (Claude-only прозові persona-файли). Історія й обґрунтування:
> [`AI_AGENT_ONLY_V2_TECHNICAL_SPEC.md`](AI_AGENT_ONLY_V2_TECHNICAL_SPEC.md),
> [`MIGRATION.md`](MIGRATION.md), [`MIGRATION_AUDIT.md`](MIGRATION_AUDIT.md).

---

## Структура

```
agents/            SOURCE OF TRUTH — 32 ролі (control/ engineering/ product/ media/ documentation/)
skills/            SOURCE — 91 skills (<domain>/<slug>/SKILL.md); shared/ + stacks/ + mobile/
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
scripts/           sync-agents · validate-config · doctor · report-agent-usage ·
                   apply-hook-settings · dispatch-codex  (Node ≥18, 0 deps)
.claude/  .codex/  GENERATED adapter output (+ .claude/commands/ — 7 hand-maintained)
.ai/               vendor-neutral RUNTIME STATE convention (artifacts, memory, logs)
.worktrees/        git worktrees for delegated Codex runs (scripts/dispatch-codex.mjs), gitignored
CLAUDE.template.md  AGENTS.template.md
```

**Джерело істини — `agents/` і `skills/`.** `.claude/` і `.codex/` генеруються; редагувати
їх напряму не можна (мають header `GENERATED — DO NOT EDIT`).

---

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

---

## Model tiers

Спільний шар ніколи не називає конкретну модель — лише tier:

| Tier | Для чого | Claude | Codex |
|---|---|---|---|
| `cheap` | routing, PM, discovery, summarization, mechanical edits, класифікація | `haiku` | `gpt-5.6-luna` |
| `standard` | звичайний coding, frontend, backend, tests, normal review | `sonnet` | `gpt-5.6-terra` |
| `reasoning` | архітектура, hard debugging, security-design, міграції, concurrency, offline sync | `opus` | `gpt-5.6-sol` |

Резолвинг — тільки в `adapters/<runtime>/model-map.yaml`. Головне правило:
**найдешевший tier, який стабільно виконує задачу.** Router підвищує за ризиком, знижує
для тривіальних задач; ручна вказівка користувача має пріоритет.
Деталі — [`workflow/model-routing.md`](workflow/model-routing.md).

---

## Як працює routing

```
запит → task-intake (класифікація: type/complexity/risk/ambiguity/tier)
         ├─ ambiguity/risk високі → requirements-analyst (grill-me → READY | NEEDS_HUMAN_INPUT)
         ├─ незнайома область     → project-researcher / native Explore (read-only)
         ├─ architecture impact   → project-architect (ADR)
         └─ інакше → одразу до агента-власника, найдешевший tier

реалізація → context-manager (minimum-sufficient context package)
           → агент виконує ЛИШЕ свою відповідальність
           → task log → handoff (блокер → project-manager)
           → review-orchestrator (які review потрібні) → незалежний reviewer
           → human gate на critical/irreversible
```

Routing **пропорційний задачі**: "зміни колір кнопки" не запускає
requirements→research→architect→PM→QA→security→review→docs
([`workflow/`](workflow/), spec §77).

---

## Розподіл роботи між runtime (Claude ↔ Codex)

Незалежну, чітко окреслену задачу можна делегувати Codex CLI у фоні, в ізольованому
git worktree — сесія Claude Code не блокується, а перевіряє результат сама (це і є
незалежний review, `workflow/review-policy.md`):

```bash
node scripts/dispatch-codex.mjs start --slug my-task --task-file task.md   # у фоні
node scripts/dispatch-codex.mjs status  --slug my-task                     # перевірити прогрес
node scripts/dispatch-codex.mjs collect --slug my-task --full              # diff + review
node scripts/dispatch-codex.mjs cleanup --slug my-task                     # після мержу
```

Напівавтоматично: Claude пропонує делегування (текст задачі, worktree, sandbox mode) і
запускає лише після підтвердження людини; мерж `codex/<slug>` — завжди окремий human
gate, незалежно від того, наскільки чистий diff (`workflow/human-gates.md`). Деталі —
[`workflow/cross-runtime-delegation.md`](workflow/cross-runtime-delegation.md),
процедура для агента — `skills/workflow/delegate-to-codex/SKILL.md`.

---

## Artifacts, DAG, handoffs, human gates

- **Artifacts** ([`workflow/artifact-policy.md`](workflow/artifact-policy.md)) — агенти
  обмінюються версійованими результатами через `.ai/artifacts/**`
  (`API_CONTRACT`, `DATA_SCHEMA`, `UI_SPEC`, `RESEARCH_REPORT`, ...). Frontend будує
  проти contract-артефакту, не чекаючи завершення backend.
- **Task DAG** ([`workflow/task-dag.md`](workflow/task-dag.md)) — задачі залежать від
  артефактів (`requires_artifacts`), а не тільки від інших задач. Vertical slices.
- **Interaction Gate** ([`workflow/agent-communication-policy.md`](workflow/agent-communication-policy.md))
  — cross-agent запити перевіряються (відповідь уже в артефакті/доках? блокуюче?
  правильний адресат?) → `ALLOW | REJECT | REDIRECT`.
- **Handoffs** ([`workflow/handoff-policy.md`](workflow/handoff-policy.md)) — блокер
  завжди йде через `project-manager`.
- **Review** ([`workflow/review-policy.md`](workflow/review-policy.md)) — reviewer ≠
  сесія-імплементатор; ліміт autonomous fix-циклів (2), далі human review.
- **Human gates** ([`workflow/human-gates.md`](workflow/human-gates.md)) — destructive
  migration, prod data deletion, architecture replacement, auth/security boundary,
  secrets, payment flow, legal — завжди явне підтвердження людини.

---

## Як створити нового агента

```
1.  cp templates/agent-template.md agents/<category>/<id>.md
2.  id (kebab-case, = ім'я файлу), category, version
3.  summary — одне речення (живить auto-delegation)
4.  responsibilities — вузький набір; must_not — жорсткі guardrails
5.  default_model_tier + allowed_model_tiers
6.  risk_escalation — лише ризики, що змінюють tier
7.  required_context — іменовані зрізи (не шляхи)
8.  produces — code/tests/task-log + типи артефактів
9.  skills — id під skills/  (workflow/create-adr тощо)
10. handoff_targets — тільки наявні агент-id
11. tools — capability-назви (read/search/edit/shell/...) або пропустити
12. body — project/stack-agnostic інструкція; правила — посиланням на workflow/*
13. node scripts/validate-config.mjs
14. node scripts/sync-agents.mjs  → перевірити .claude/agents/<id>.md і .codex/agents/<id>.toml
```

## Як створити новий skill

```
1.  mkdir skills/<domain>/<slug> && $EDITOR skills/<domain>/<slug>/SKILL.md
2.  frontmatter: name (унікальний slug), description (trigger-shaped: "Use when ...")
3.  розділи: When · Steps · Validation · Escalation
4.  одна компетенція; не дублювати engineering-standards
5.  послатися на нього з agents/<...>.md `skills:` за потреби
6.  node scripts/sync-agents.mjs && node scripts/validate-config.mjs
```

---

## Project state (не в бібліотеці)

`.claude/docs/`, `.claude/tasks/`, `.claude/logs/`, `.ai/artifacts/`, `.ai/memory/` —
стан конкретного проєкту, створюється під час роботи, **не комітиться назад**. У memory
потрапляє лише підтверджене кодом / рішенням людини / accepted ADR / завершеною задачею
(spec §33). `.ai/memory/known-issues.md` читається **retrieval-ом** за областю, не
цілком.

### Memory bank (робоча пам'ять)

Розширення `.ai/memory/`, не окрема система: `activeContext.md` (поточний фокус + наступна дія,
перезаписується, ≤ 40 рядків), `inbox.md` (сирі нотатки), `progress.md` (віхи). Skill `memory-bank`
(`init / status / log / reflect / archive`, також природною мовою); hook `session-context` на старті
сесії підкладає заповнений `activeContext.md` (≤ 2000 символів) і `compact-restore` робить те саме після
compact. Політика: `workflow/memory-bank.md`. Вимкнути: `session_context: off` у `.ai/hooks.config.yaml`.

## Agent System — десктопна програма

Продукт — встановлювана програма для Windows (Electron): де встановлено оркестратор, яка версія, оновлення вибраних проєктів. Окремої веб-версії немає: вікно програми показує сторінку з локального внутрішнього сервера (`127.0.0.1`, одноразовий токен), який стартує разом з нею.

- **Реєстр** лежить поза проєктами: `~/.agent-system/registry.json` (шлях, дата додавання). «Знайти проєкти…» сканує папку (до 3 рівнів) на `.agent-system/.vendor.json`; «Встановити в проєкт…» і «Новий проєкт…» додають у реєстр самі.
- **Таблиця:** версія проєкту → остання, статус (актуальна / застаріла), runtime (claude, codex), протокол старту (`CLAUDE.md`/`AGENTS.md`/хук), гілка git і кількість змін.
- **Оновити вибрані:** після виходу нової версії позначте проєкти й натисніть кнопку (є підтвердження). Проєкт, де змінено згенеровані файли, пропускається. Проєкт лише для Codex отримує лише `.codex` — `.claude` не створюється. Нічого не публікується.
- «Що нового» показує CHANGELOG між версіями проєкту й бібліотеки; «Увімкнути протокол» додає маркери start-protocol і хук `session-context`.
- Оновлення бібліотеки: кнопка «Оновити бібліотеку» (або `git pull` у її папці) — програма одразу покаже, які проєкти застаріли.
- Службові команди для розробки/тестів: `node scripts/agent-system.mjs list|scan|add|upgrade|check|forget`.

### Збірка й встановлення (Windows)

Програма має своє вікно (таблиця проєктів), іконку в треї, автозапуском разом з Windows і сповіщеннями «є проєкти до оновлення» / «вийшла нова версія».

```
cd app && npm install && npm run dist:local   # для цього комп'ютера: app/dist/Agent-System-Setup-<версія>.exe
```

`dist:local` запам'ятовує шлях до цієї папки бібліотеки; `npm run dist` (як і релізна збірка) не вшиває жодного локального шляху.

Запустіть інсталятор (вибір папки, ярлики на робочому столі й у меню Пуск). Після встановлення програма стартує разом з Windows у треї; іконка: зелена — усе актуально, жовта — є що оновити, сіра — перевірка не вдалась. Закриття вікна ховає його в трей, «Вийти» — у меню іконки.

- Оболонка тонка: вся логіка й сторінка беруться з папки бібліотеки (`git pull` оновлює поведінку без перевстановлення). Папку програма знаходить сама (збережена в налаштуваннях або, для локальної збірки, де зібрано), інакше пропонує завантажити (git clone у профіль користувача) або вибрати.
- Перевірка через 15 с після старту й кожні 6 год (git ls-remote у фоні, вікно не блокується); те саме сповіщення не повторюється. Кнопка «Оновити бібліотеку» робить fast-forward папки бібліотеки (лише якщо в ній немає незакомічених змін).
- **Налаштування** (кнопка вгорі): автозапуск з Windows (у встановленій програмі), коміт після оновлення — вручну (за замовчуванням) або автоматично (комітяться лише згенеровані файли оркестратора, локально), версії застосунку й бібліотеки, плагіни (Claude Code з `~/.claude`, збірка плагіна оркестратора). Зберігається в `~/.agent-system/settings.json`.
- Розробка: `cd app && npm start`; перевірка без вікна: `npm run selftest`. Потрібні Node.js і git у PATH.

### Оновлення застосунку

Встановлена програма перевіряє `releases/latest/download/latest.yml` репозиторію `SmilnitskiyStas/AI_agent_only_v2` (при старті, кожні 6 год і кнопкою «Перевірити оновлення»); завантаження й встановлення — лише за кнопками. Першу версію з оновленням (1.3.0) треба встановити вручну; інсталятор не підписаний (SmartScreen попередить), цілісність перевіряється лише за sha512 з `latest.yml`.

Публікація (кожен реліз, позначений latest, **мусить** мати `.exe`, `.exe.blockmap` і `latest.yml`, інакше оновлення мовчки припиняться):

1. Якщо змінилася оболонка: підняти `version` у `app/package.json` і додати секцію `## <версія>` в `app/CHANGELOG.md` (це «Що нового» у програмі).
2. `node scripts/release.mjs <patch|minor|major>` — версія бібліотеки, тег, push у `v2`.
3. `cd app && npm install`, `gh auth login` (один раз).
4. `node scripts/release-assets.mjs --dry-run`, потім без прапорця: чиста збірка в тимчасовій папці, перевірка відсутності локального шляху, створення/оновлення релізу `v<VERSION>` з трьома файлами. Лише збірка без публікації: `--no-upload --keep`.

Крок 4 потрібен після **кожного** релізу, навіть якщо оболонка не змінювалась. Реліз, створений вручну без цих файлів, не позначайте як latest.

## Новий проєкт

```
node scripts/new-project.mjs <dir> [--profile full|backend-service|nextjs-marketing] [--name ..] [--summary ..] [--github private|public]
```

Створює порожній git-репозиторій з оркестратором, `CLAUDE.md`, `AGENTS.md` (ростер + `model-budget`), memory bank і першим комітом;
з `--github` ще й створює репозиторій через `gh` і пушить. Хуки не вмикаються. Потім у Claude Code Projects додайте цей
GitHub-репозиторій (Environment → Repositories) і відкрийте новий потік. Існуючий проєкт — `vendor-into.mjs`.

## Ролі (склад агентів за професією)

Замість профілю можна обрати ролі зі `roles/roles.yaml`: `developer`, `mobile`, `designer`, `marketer`, `seo`, `media`, `vast`. Проєкт завжди
отримує базових агентів (task-intake, project-manager, review-orchestrator тощо) плюс агентів обраних ролей.

```
node scripts/sync-agents.mjs --project <dir> --roles developer,designer   # запам'ятовується в <dir>/.ai/agent-roles
node scripts/sync-agents.mjs --project <dir> --roles none                 # скинути ролі
node scripts/new-project.mjs <dir> --roles marketer,seo
```

Ролі мають пріоритет над `.ai/agent-profile`; явний `--profile` без `--roles` видаляє `.ai/agent-roles`. Прибрана роль
видаляє згенеровані файли агентів у `.claude/agents` і `.codex/agents`; оновлення проєкту ролі зберігає. Проєктні (локальні)
агенти ролями не фільтруються. `.ai/agent-roles` (якщо не в `.gitignore`) враховується перевіркою незакомічених
змін і комітиться разом зі згенерованими файлами. У десктопній програмі: `GET /api/roles`, поле `roles` у `/api/state`, завдання `roles`.

## Власні агенти

У програмі: «Додати агента» (бічна колонка) — ідентифікатор, опис, обов'язки, заборони, рівень моделі, чи може запускати
команди, ролі (або нова власна роль). Редагування й видалення — «Налаштування» → «Ролі агентів».

Зберігаються поза бібліотекою: `~/.agent-system/custom/agents/<id>.md` і `custom/roles.yaml` (враховується
`AGENT_SYSTEM_HOME`). Вендоринг копіює їх у `<проєкт>/.agent-system/` (`agents/custom/`, `roles/custom.yaml`, об'єднаний
`roles/roles.yaml`), тому проєкт самодостатній. Наявні проєкти отримують зміни (і видалення) через «Дії» → «Перевстановити
файли оркестратора» або «Ролі». На комп'ютері без папки `custom/` перевстановлення зберігає агентів, уже наявних у проєкті;
якщо там є свої власні агенти, у проєкт потраплять вони замість попередніх. Агент без ролі входить лише в повний склад.
Проєктний агент `.ai/agents` з тим самим id має пріоритет.

## Версії

`VERSION` + `CHANGELOG.md` (semver, git-тег `v<версія>`). Скрипт `node scripts/version.mjs [--latest]`
(у проєкті: `node .agent-system/scripts/version.mjs --project .`) показує версію бібліотеки та версію, з якої
згенеровано `.claude/` / `.codex/` (`agent-system.json`). На початку сесії hook `session-context` показує
`agent-system v<версія>`, `/agent-stats` — теж. `vendor-into` пише версію й коміт у `.agent-system/.vendor.json`.

### Оновлення проєкту і випуск релізів

- Hook `session-context` бачить новий реліз (тег `v<semver>`) і пише в банері `update 2.2.1 available → /update-agents`.
  Перевірка не частіше ніж раз на добу, у фоні, без затримки старту; офлайн мовчить; вимкнути — `update_check: off`.
- `/update-agents` — прев'ю (версії + changelog), `/update-agents --apply` — vendor → sync → validate. Чіпає лише
  згенеровані шляхи, не перезаписує ручні правки в них, **нічого не комітить**; нові hooks лише підказує, як увімкнути.
  Те саме без команди: `node .agent-system/scripts/update-agent-system.mjs [--apply] [--to <версія>]`.
- Реліз бібліотеки: нотатки в `## Unreleased` у `CHANGELOG.md`, потім `node scripts/release.mjs <patch|minor|major>`
  (перевіряє чисте дерево і `main`, піднімає `VERSION`, ганяє всі перевірки, коміт + тег + push; `--dry-run`, `--no-push`).

---

## Метрики

`node scripts/report-agent-usage.mjs` — з task-логів зводить per agent/tier: кількість
задач, retry %, human-fix %, review findings. Ціль — знайти найдешевший tier, що
стабільно дає потрібну якість (spec §48). Точна вартість токенів не потрібна.

---

## Troubleshooting

| Симптом | Дія |
|---|---|
| `sync --check` падає | `node scripts/sync-agents.mjs` — generated files застаріли |
| `validate-config` non-zero | читати помилки: dup id, unresolved handoff/skill, default tier не в allowed, cyclic DAG |
| агент не підхоплюється в Claude | перевірити `.claude/agents/<id>.md` frontmatter; `name` = id; `/agents` у сесії |
| Codex не бачить ролей | `[agents] enabled = true` в `config.toml`; `.codex/agents/*.toml` у корені проєкту (trusted) |
| модель tier не резолвиться | `adapters/<runtime>/model-map.yaml` — усі три tier присутні; звірити назви з `claude`/`codex` версією |
| skill не тригериться | `description` має бути trigger-shaped; slug унікальний |
| Codex-моделі змінилися | оновити `adapters/codex/model-map.yaml`; `notice.model_migrations` в `~/.codex/config.toml` |

---

## Vast.ai: оренда GPU

Для швидшого рендеру кадрів Blender (Cycles або EEVEE) на орендованій GPU. Оплата погодинна, тому правила жорсткі.
Godot на інстансі не підтримується.

**Налаштування (один раз)**

1. Застосунок → «Vast.ai (GPU)» → «Встановити» (`vastai` фіксованої версії через pip; потрібен Python 3).
2. Створіть API-ключ у консолі Vast.ai і виконайте у своєму терміналі `vastai set api-key <ключ>`. Застосунок ключ не читає;
   не вставляйте його в чат чи файли проєкту. Для доступу до інстансу додайте в консолі свій SSH-ключ.
3. Задайте ліміти: максимальна ціна за годину (без неї пошук і запуск вимкнені), час самовидалення, мінімум відеопам'яті,
   «Лише карти RTX» (увімкнено).
4. Підключіть проєкт: «Дії» → «Ролі» → «Vast.ai (GPU)» (агент `gpu-operator`, skill `run-vast-gpu`).

**Робота:** агент готує пачку, шукає пропозицію та створює запит → ви натискаєте «Запустити» → агент виконує, скачує
результати й знищує інстанс.

**Рендер Blender:** текстури запаковані (File → External Data → Pack Resources), збережена в Blender 5.3.
Після вашого «Запустити» агент виконує `vast.mjs render --instance <id> --blend scene.blend --frames 1..24 --out <порожня папка>`:
передає сцену по SSH, ставить Blender 5.3.0 на інстансі (близько 400 МБ щоразу), рендерить на GPU, скачує PNG, перевіряє
кількість і знищує інстанс (також після помилки). Кадри повертаються порціями по 100; після зупинки `--resume` дорендерює
лише відсутні.

**Захист від витрат**

- Агентська команда (`scripts/vast.mjs`) не вміє запускати інстанси. Це правило інструкцій, а не ізоляція: програма з доступом
  до вашого термінала технічно може викликати `vastai` напряму, тому дозволяйте такі команди агентам лише свідомо.
- Не більше одного «нашого» інстансу; ліміт ціни перевіряється під час запиту й запуску.
- Кожен інстанс отримує скрипт самовидалення з абсолютним терміном (ключ `CONTAINER_API_KEY` діє лише на нього).
  Образу потрібні `bash` і `apt-get`, `pip` або вже встановлений `vastai`. Дані після терміну втрачаються.
- Поки застосунок відкритий, він щохвилини знищує прострочені інстанси та ті, що понад 3 хвилини зупинені, які створив сам. Чужі не чіпає. Перед
  знищенням лог інстансу зберігається в `~/.agent-system/vast/logs/`.
- **Ще не перевірено платним запуском.** Під час першого тримайте відкритою консоль Vast.ai і перевірте
  `/var/log/agsys-selfdestruct.log` та що інстанс справді зник.

## Тести routing

[`tests/routing-scenarios.md`](tests/routing-scenarios.md) — сценарії з очікуваним
агентом / tier / (не)запущеними агентами / human gate. Acceptance провалено, якщо
тривіальний запит тягне важкий pipeline (spec §77).
