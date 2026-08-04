# AI Agent Only

Перевикористовувана бібліотека Claude Code multi-agent інфраструктури: агенти, skills, команди й templates, зібрані так, щоб їх можна було скопіювати в новий проєкт і за лічені хвилини мати робочу систему з чіткими зонами відповідальності — замість того, щоб будувати її з нуля щоразу.

Створена як generic-дистиляція реального, перевіреного в роботі патерну (агенти для digital product studio: сайти, SaaS, CRM/ERP, мобільні застосунки, AI-рішення) — усі проєктно-специфічні деталі (назва проєкту, конкретний spec-файл, номери секцій, ID задач) замінені на плейсхолдери.

## Що це не є

Це не готовий проєкт і не CMS/framework. Тут немає застосункового коду. Це — методологія й контент: хто за що відповідає, які кроки виконує, за яким шаблоном оформлює результат.

---

## Структура репозиторію

```
.claude/
  agents/       16 файлів — по одному на роль, без YAML frontmatter (прозові persona-документи)
  skills/       2 auto-discovered SKILL.md (з frontmatter) + 12 доменних папок з flat-файлами (без frontmatter)
  commands/     23 slash-команди — 16 persona-команд 1:1 з агентами + 7 generic (create-page, review-code, fix-bug, ...)
  templates/    10 fill-in-the-blank шаблонів — 5 процесних (task-log, handoff, bug-report, review, decision) + 4 контентних (case-study, service-page, blog-post, industry-page) + 1 doc-скелет (known-issues)
CLAUDE.template.md   шаблон кореневого CLAUDE.md для нового проєкту — сюди копіюються Multi-Agent Workflow правила
```

## Чого тут свідомо немає

`.claude/docs/`, `.claude/tasks/`, `.claude/logs/`, `.claude/settings.local.json` — це стан конкретного проєкту (прийняті рішення, реальний backlog, реальні логи), а не перевикористовуваний контент. Створюються заново в кожному нoвому проєкті (агенти самі це роблять під час роботи — `documentation-writer` веде `docs/`, `project-manager` веде `tasks/`).

---

## Ростер агентів (16)

| Агент | Зона відповідальності |
|---|---|
| `project-architect` | Архітектурні рішення, ADR, декомпозиція спеку на задачі. Не пише бізнес-код. |
| `project-manager` | Backlog, статуси задач, handoff-координація, daily summary. |
| `documentation-writer` | Живі `.claude/docs/*` і кореневі документи для людей. |
| `security-reviewer` | Аудит форм/auth/secrets. Тільки рев'ю, не виправляє. |
| `devops-engineer` | CI/CD, хостинг, env vars, deployment. |
| `frontend-developer` | Сторінки, секції, компоненти, форми, i18n, theming. |
| `fullstack-developer` | Server Actions/API, модель даних, email, контент-шар — для проєктів з легким backend, колокованим із фронтендом. |
| `backend-developer`¹ | Окремий backend-сервіс: API endpoints, service-шар, інтеграції — альтернатива `fullstack-developer` для важчого/окремого backend. |
| `database-engineer`¹ | Схема БД, міграції, індекси, продуктивність запитів — альтернатива `fullstack-developer` для великої/складної моделі даних. |
| `product-designer` | Позиціонування, IA, sitemap, контент-модель, візуальний напрям (Discovery). |
| `ui-ux-designer` | Design tokens, візуальні specs компонентів, theme, motion (Design foundation). |
| `seo-specialist` | Технічне SEO, structured data, keyword-стратегія, блог-таксономія. |
| `cro-specialist` | Hero/CTA структура, friction лід-форм, таксономія аналітичних подій. |
| `copywriter` | Копірайтинг сторінок, наратив кейсів, блог-драфти, локалізація. |
| `qa-engineer` | Unit/component/e2e/SEO тести, крос-браузер, Lighthouse-пороги. |
| `accessibility-specialist` | WCAG-аудит дизайну й реалізації. |

¹ `backend-developer`/`database-engineer` — **не додаткові до** `fullstack-developer`, а **альтернатива йому**. Використовувати один із двох варіантів залежно від проєкту:
- легкий backend, колокований із фронтендом (Server Actions/route handlers, невелика модель даних) → лише `fullstack-developer`;
- окремий backend-сервіс і/або велика/складна модель даних → `backend-developer` + `database-engineer` замість `fullstack-developer` (видалити `fullstack-developer.md`/`fullstack.md`/`skills/fullstack/` з активного ростеру проєкту, якщо обрано цей варіант).

Не кожен новий проєкт потребує всі 16 — див. "Як адаптувати" нижче.

## Дворівнева система skills

1. **Auto-discovered** (`skills/{name}/SKILL.md`, з YAML frontmatter `name`+`description`) — Claude Code сам підвантажує ці skills за збігом опису задачі, незалежно від того, який агент активний. Двоє: `personal-engineering-standards` (stack-agnostic інженерні стандарти) і `nextjs-marketing-architect` (архітектурний playbook під Next.js/TS/Tailwind/shadcn/next-intl стек).
2. **Довідник під конкретного агента** (`skills/{domain}/{verb-noun}.md`, без frontmatter) — плоскі cheat-sheet файли, які підвантажуються тільки тому, що відповідний `.claude/agents/{role}.md` явно перелічує їхні шляхи в розділі `## Skills to Use`. Це не нативний discovery-механізм Claude Code — це власна конвенція цієї бібліотеки.

---

## Як використати в новому проєкті

1. Скопіювати `.claude/` (agents, skills, commands, templates) у корінь нового проєкту.
2. Скопіювати `CLAUDE.template.md` → `CLAUDE.md` у корінь проєкту, заповнити секцію "Проєкт" (опис, стек, посилання на власний spec-документ).
3. Замінити плейсхолдери по всьому `.claude/` і в `CLAUDE.md`:
   - `{PROJECT_NAME}` → назва нового проєкту;
   - `{PROJECT_SPEC}` → назва вашого master-spec файлу (наприклад `PROJECT_PROMPT.md`, `v1-spec.md`, `SPEC.md`);
   - `{BRAND_NAME}`, `{DOMAIN}` тощо, де трапляються в змісті агентів/skills (успадковані з прикладу digital-studio портфоліо) — або замінити на власні бренд-змінні, або прибрати, якщо не актуально для вашого типу проєкту.
4. Прибрати з ростеру ролі, які не потрібні цьому проєкту (наприклад, суто внутрішньому інструменту навряд чи потрібні `cro-specialist`/`copywriter`/`seo-specialist`) — видалити відповідний `.claude/agents/{role}.md`, `.claude/commands/{role}.md` і `.claude/skills/{role-domain}/`, і прибрати рядок з Agent→Task таблиці в `CLAUDE.md`. Обов'язково прибрати один із двох варіантів backend-шару: або `fullstack-developer`, або пару `backend-developer`+`database-engineer` — тримати обидва одночасно в одному проєкті не має сенсу (див. виноску ¹ вище).
5. За потреби додати ролі, яких тут узагалі немає (наприклад `mobile-developer` для проєктів з окремим мобільним застосунком) — за тим самим шаблоном: `# Agent: [Name]` → `## Role` → `## Responsibilities` → `## Context to Load` → доменні секції → `## Skills to Use`.
6. Створити порожні `.claude/docs/`, `.claude/tasks/{backlog,current,done,blocked}.md`, `.claude/logs/{tasks,handoffs,reviews,daily}/` — і засіяти `backlog.md` початковими задачами зі свого spec-документа (це робота `project-architect` на першому запуску). Для `.claude/docs/known-issues.md` — скопіювати готовий скелет `.claude/templates/known-issues-doc-template.md`, не створювати з нуля.
7. Додати `.claude/settings.local.json` під реальні команди свого проєкту (`npm run typecheck/lint/build/test` тощо).

---

## Принципи

- **Одна зона відповідальності на агента.** Кожен агент реалізує лише те, що описано в його `## Responsibilities` — не виходить за межі ролі.
- **Головна сесія оркеструє, не імплементує.** Код/дизайн/копірайт пишуть спавнені агенти (`general-purpose` з інструкцією прочитати свій `.claude/agents/{role}.md`), а не головна сесія напряму. Виключення: читання/дослідження, typecheck/lint/git status/push, правки <10 рядків, архітектурні Q&A без коду.
- **Ворота уточнення перед spawn.** Якщо задача вимагає продуктового/UX/пріоритетного рішення, яке може ухвалити тільки людина — питати до spawn, а не здогадуватись. Якщо агент під час роботи натрапляє на нерозв'язне питання — зупиняється й повертає результат замість здогадки.
- **7-крокова процедура агента:** завантажити контекст (`CLAUDE.md` → spec → `docs/` → `tasks/current.md`) → перевірити залежності → реалізувати тільки свою відповідальність → task log → handoff за потреби → оновити статус задачі → оновити `docs/`, якщо змінилась архітектура.
- **Handoff при блокері йде до `project-manager`**, а не напряму до наступного агента в ланцюжку — так задача не губиться.
- **Агенти вчаться на своїх помилках, а не лише в межах поточної розмови.** Кожен виправлений баг фіксується в `.claude/docs/known-issues.md` з `Root cause` + `Prevention` (`.claude/skills/workflow/resolve-known-issue.md`), і цей файл — обов'язкове читання для БУДЬ-ЯКОГО агента перед стартом БУДЬ-ЯКОЇ задачі (`context-loader.md`, крок "Always"). Це свідомо виправляє слабке місце попереднього патерну: там існував аналогічний `.claude/memory/lessons-learned.md`, але жоден агент і жоден workflow-крок на нього фактично не посилався — файл існував, але ніхто його не читав, тож накопичені уроки не впливали на майбутню роботу.
- Без YAML `tools`/`model` frontmatter на агентах і командах — розмежування ролей тримається на прозі (Responsibilities/Rules/Guardrails/Skills to Use), а не на нативному permission-механізмі Claude Code. Якщо потрібне реальне обмеження інструментів — додається окремо через `settings.local.json` чи нативний `tools:` в agent-файлі.
