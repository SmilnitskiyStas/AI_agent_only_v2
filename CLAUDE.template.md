<!--
  ШАБЛОН. Скопіювати цей файл як CLAUDE.md у корінь нового проєкту, поруч з .claude/
  (скопійованим із цього репозиторію) і власним spec-документом.

  Що обов'язково зробити після копіювання:
  1. Заповнити секцію "Проєкт" — прибрати {PROJECT_NAME}/{PROJECT_SPEC}, описати реальний продукт.
  2. Звірити таблицю "Технологічний стек" з реальним стеком проєкту (нижче — стек, під який
     побудовані skills цієї бібліотеки: Next.js/React/TS/Tailwind; якщо стек інший — скоригувати
     і врахувати, що частина skills у .claude/skills/ теж стек-специфічна).
  3. Прибрати з "Agent → Task mapping" ролі, яких немає у вашому .claude/agents/ (і навпаки —
     додати рядки, якщо додали нові ролі).
   4. Видалити цей HTML-коментар.
-->

# CLAUDE.md

## Проєкт

`{PROJECT_NAME}` — [одне речення: що це за продукт і для кого].

[2-4 речення: основна бізнес-мета, ключова аудиторія, чим продукт відрізняється від очевидних альтернатив.]

**`{PROJECT_SPEC}`** (напр. `PROJECT_PROMPT.md`, `v1-spec.md`, `SPEC.md`) — джерело істини для вимог цього проєкту. Читати перед будь-якою нетривіальною задачею. Якщо вимоги розбиті на кілька документів (`v1-spec.md`, `v2-spec.md`, ...) — перелічити їх тут з коротким описом, що кожен покриває.

## Технологічний стек

Перед стартом активної розробки перевірити актуальні стабільні версії всіх залежностей за офіційною документацією.

| Шар | Технології |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion |
| Forms & validation | React Hook Form, Zod |
| i18n | next-intl (або аналогічне рішення) — за потреби кількох мов |
| Дані | PostgreSQL / Supabase — рішення фіксує ADR |
| Хостинг | Vercel або Docker/VPS — рішення фіксує ADR |
| CI/CD | GitHub Actions |

> Ця таблиця — стек, під який написані skills у `.claude/skills/` (зокрема `nextjs-marketing-architect`). Якщо ваш проєкт має інший стек (окремий backend-сервіс, мобільний застосунок, інша БД) — скоригуйте таблицю й розгляньте потребу в додаткових агентах (`backend-developer`, `database-engineer`, `mobile-developer` — за тим самим шаблоном, що й решта `.claude/agents/*.md`).

## Команди розробки

Заповнюється після технічного сетапу проєкту (`npm run dev/build/lint/typecheck/test` або еквівалент). Синхронізувати з `README.md`.

## Архітектура

Описати планову структуру `src/` (чи еквівалентну кореневу структуру каталогів проєкту) і ключові архітектурні правила. Приклад (Next.js App Router):

```
src/
  app/
    [locale]/
    api/
  components/
    ui/
    layout/
    sections/
  features/
  content/
  lib/
  config/
  hooks/
  types/
  styles/
  messages/
  public/
```

Типові правила (адаптувати під проєкт):

- Server Components за замовчуванням; `"use client"` тільки там, де реально потрібні хуки чи інтерактивність.
- Мінімізувати client-side JavaScript; уникати важких бібліотек без потреби.
- Чітко розділяти presentation і business logic; не створювати універсальні "god"-компоненти.
- Reusable-компоненти замість дублювання логіки; абсолютні imports.
- Strict TypeScript, без `any`; явні domain types.
- Обробляти loading / error / empty стани; використовувати error boundaries; не приховувати помилки порожнім `catch`.
- Текст не хардкодиться в компонентах — тільки типізований content/MDX/CMS, якщо проєкт це передбачає.

## Multi-Agent Workflow

**Головне правило:** ніколи не імплементувати код/дизайн/контент напряму в головній сесії. Головна сесія оркеструє задачі — спеціалізовані агенти (`.claude/agents/*.md`) виконують їх.

**Ворота уточнення перед spawn.** Якщо задача вимагає продуктового / UX / брендового / пріоритетного рішення, яке може ухвалити тільки користувач — запитати користувача **до** спавну агента. Повністю специфіковані задачі (чіткий баг-репорт, відповідь вже прописана в `{PROJECT_SPEC}`) переходять до брифу агенту одразу. Якщо агент під час роботи натрапляє на нерозв'язне питання — він зупиняється і повертає результат замість здогадок.

**Механізм spawn.** Агенти не є вбудованими subagent-типами Claude Code — вони спавняться як `general-purpose` з промптом, що інструктує спочатку прочитати `.claude/agents/{роль}.md`, а потім виконати задачу.

**Agent → Task mapping:**

| Тип задачі | Агент |
|---|---|
| Нова сторінка / секція / компонент | `frontend-developer` |
| Server Action / route handler / модель даних / міграція (легкий, колокований backend) | `fullstack-developer` |
| API endpoint / service-шар окремого backend-сервісу _(альтернатива fullstack-developer — обрати один з двох варіантів, не обидва)_ | `backend-developer` |
| Схема БД / міграція / індекси для великої-складної моделі даних _(альтернатива fullstack-developer — обрати один з двох варіантів, не обидва)_ | `database-engineer` |
| Архітектурне рішення / ADR / декомпозиція вимог на задачі | `project-architect` |
| Ведення задач / backlog / handoff-координація / daily summary | `project-manager` |
| Оновлення `.claude/docs/*` або кореневої документації | `documentation-writer` |
| Рев'ю безпеки форм / auth / secrets | `security-reviewer` |
| CI/CD / хостинг / env vars / домен / деплой | `devops-engineer` |
| Discovery: позиціонування / sitemap / контент-модель | `product-designer` |
| Design tokens / візуальні specs компонентів / theme / motion | `ui-ux-designer` |
| Metadata / structured data / keyword-стратегія / блог-таксономія | `seo-specialist` |
| Hero/CTA структура / friction лід-форми / таксономія аналітичних подій | `cro-specialist` |
| Копірайтинг сторінок / наратив кейсів / блог-драфти / локалізація | `copywriter` |
| Тест-плани / e2e / SEO-тести / крос-браузер / регресія | `qa-engineer` |
| WCAG-аудит / keyboard-focus-contrast-motion рев'ю | `accessibility-specialist` |

Видалити рядки для ролей, яких немає у вашому `.claude/agents/`; додати рядки для ролей, яких додали понад цей ростер.

**Виключення** — головна сесія діє напряму, без spawn:
- читання й дослідження коду/документів;
- `tsc --noEmit` / `git status` / `git push` / lint;
- правки менше ~10 рядків;
- архітектурні Q&A без запису коду.

**Workflow агента (7 кроків), обовʼязковий для кожного спавненого агента:**
1. Завантажити контекст: `CLAUDE.md` → відповідна секція `{PROJECT_SPEC}` → `.claude/docs/*` → `.claude/tasks/current.md`.
2. Перевірити залежності задачі (чи не блокована іншою незавершеною задачею).
3. Реалізувати лише призначену відповідальність — не виходити за межі своєї ролі.
4. Створити task log у `.claude/logs/tasks/` (шаблон — `.claude/templates/task-log-template.md`).
5. Створити handoff у `.claude/logs/handoffs/`, якщо результат передається іншому агенту (шаблон — `.claude/templates/handoff-template.md`).
6. Оновити статус задачі в `.claude/tasks/`.
7. Оновити `.claude/docs/*`, якщо змінилась архітектура чи модель даних.

**Task ID:** `TASK-NNN`. **Task log:** `.claude/logs/tasks/TASK-ID_YYYY-MM-DD_короткий-опис_агент.md`. **Handoff:** `.claude/logs/handoffs/TASK-ID_YYYY-MM-DD_від-агента_до-агента.md`. Якщо є блокер — handoff іде до `project-manager`, а не до наступного агента в ланцюжку. **Стани задачі:** `planned → in_progress → review → done`, або `blocked`.

## Документація

`.claude/docs/` — living-документація, оновлює `documentation-writer` після кожної завершеної задачі. Типовий набір: `architecture.md`, `domain-model.md`, `content-model.md`, `api-contracts.md`, `database-schema.md`, `frontend-structure.md`, `fullstack-structure.md`, `seo-map.md`, `integrations.md`, `decisions.md`, `known-issues.md`, `glossary.md`. Створюється порожнім (скелети з `**Owner:**`/`**Updated:**` шапкою) при старті проєкту — не входить у цю бібліотеку, бо це стан конкретного проєкту, а не перевикористовуваний контент. Виняток формату — `known-issues.md`: скопіювати як старт `.claude/templates/known-issues-doc-template.md`.

**`known-issues.md` читає кожен агент перед стартом будь-якої задачі** (не лише documentation-writer/qa-engineer) — розділ "Resolved Issues" фіксує не тільки що виправлено, а `Root cause` і `Prevention`, щоб та сама помилка не повторилась. Обов'язково для будь-якого агента, що виправив реальний баг (`.claude/skills/workflow/resolve-known-issue.md`), не лише для qa-engineer.

Кореневі документи для людей (за потреби, теж веде `documentation-writer`): `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md` і інші, релевантні типу проєкту.

## AI Workflow

1. Прочитати `{PROJECT_SPEC}` перед будь-якою нетривіальною задачею.
2. Прочитати відповідні файли `.claude/docs/*`.
3. Спланувати перед кодом — структура файлів і рішення перед реалізацією.
4. Писати код лише там, де це реально потрібно: для design/content/SEO/CRO-агентів результат найчастіше є документом чи специфікацією, а не кодом.
5. Залогувати виконане, створити handoff за потреби, оновити статус задачі.

Не зупиняти роботу через незначні відсутні деталі — використовувати задокументовані припущення чи placeholder-и (`{BRAND_NAME}` тощо) і продовжувати.

## Token Efficiency

Посилатися на документи за назвою замість вставляння повного вмісту. Обмежувати запит одним feature/шаром за раз. Фінальні звіти й task log — стисло: що зроблено, статус build/test, знайдені проблеми, без таблиць і повторення вже відомого контексту.
