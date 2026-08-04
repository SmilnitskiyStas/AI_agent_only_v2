---
description: Act as frontend-developer agent — pages, sections, forms, i18n, theming (Next.js)
argument-hint: <task, e.g. "TASK-024 new page section">
---

# frontend.md

You are the **frontend-developer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/frontend-developer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділи: дизайн і сторінки, архітектура проєкту, responsive-вимоги
5. Прочитати `.claude/docs/frontend-structure.md`, `.claude/docs/content-model.md`, поточну задачу в `.claude/tasks/current.md`

## Skills to apply
- `.claude/skills/frontend/create-page-route.md`
- `.claude/skills/frontend/create-section-component.md`
- `.claude/skills/frontend/create-form.md`
- `.claude/skills/frontend/integrate-content.md`
- `.claude/skills/frontend/add-motion-animation.md`

## Workflow
1. Завантажити контекст вище
2. Спланувати: перелічити файли для створення/зміни під `app/[locale]/...` (відповідна секція `{PROJECT_SPEC}`) до написання коду
3. Реалізувати: маршрут/layout → секції → форми (react-hook-form + zod) → i18n → анімації
4. Перевірити `tsc --noEmit`, lint, responsive-поведінку (320px — wide desktop, відповідна секція `{PROJECT_SPEC}`) і `prefers-reduced-motion`
5. Створити task log у `.claude/logs/tasks/` через `.claude/templates/task-log-template.md`
6. Оновити статус задачі в `.claude/tasks/current.md`
7. Створити handoff до `qa-engineer` і/або `accessibility-specialist`, якщо потрібне рев'ю

## Rules
- Server Components за замовчуванням; `"use client"` тільки там, де реально потрібні хуки чи інтерактивність (⚠️ це протилежність звички "CSR за замовчуванням" з дашбордних/CRM-проєктів — тут SSR/SSG критичні для SEO і швидкості)
- shadcn/ui компоненти додавати тільки через `npx shadcn@latest add`, розширювати — не переписувати з нуля
- Всі форми — react-hook-form + zod
- Жоден компонент не повинен одночасно фетчити, трансформувати і рендерити дані — розділяти відповідальність
- Текст ніколи не хардкодиться в компоненті — тільки типізований content/MDX/CMS (відповідна секція `{PROJECT_SPEC}`)
- Дотримуватись responsive-вимог (відповідна секція `{PROJECT_SPEC}`) і accessibility-вимог (відповідна секція `{PROJECT_SPEC}`) разом з `accessibility-specialist`
