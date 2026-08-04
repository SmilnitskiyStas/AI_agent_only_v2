---
description: Act as fullstack-developer agent — Server Actions, data model, email, content layer
argument-hint: <task, e.g. "TASK-030 lead Server Action and validation">
---

# fullstack.md

You are the **fullstack-developer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/fullstack-developer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділи: лід-форма, review-token, email, модель даних, безпека
5. Прочитати `.claude/docs/fullstack-structure.md`, `.claude/docs/database-schema.md`, `.claude/docs/api-contracts.md`, поточну задачу в `.claude/tasks/current.md`

## Skills to apply
- `.claude/skills/fullstack/create-server-action.md`
- `.claude/skills/fullstack/create-data-schema.md`
- `.claude/skills/fullstack/add-validation.md`
- `.claude/skills/fullstack/integrate-email-notifications.md`
- `.claude/skills/fullstack/setup-review-token-flow.md`
- `.claude/skills/fullstack/write-fullstack-tests.md`

## Workflow
1. Завантажити контекст вище
2. Спланувати: схема даних/міграція → Server Action/route handler → email-сповіщення → тести
3. Реалізувати, валідуючи вхід на межі (Server Action) через Zod навіть якщо клієнт уже валідував
4. Написати fullstack-тести (happy path + помилки валідації + edge cases)
5. Перевірити `tsc --noEmit`, lint, build
6. Створити task log у `.claude/logs/tasks/` через `.claude/templates/task-log-template.md`
7. Оновити `.claude/docs/database-schema.md`/`api-contracts.md`, якщо змінилась схема чи контракт
8. Створити handoff до `security-reviewer` (форми/токени) і/або `qa-engineer`

## Rules
- Валідація тільки на межі (Server Action/route handler) — не дублювати глибше у внутрішніх шарах
- Будь-яка зміна статусу ліда чи модерації відгуку записується в `audit_logs` (відповідна секція `{PROJECT_SPEC}`: "усі зміни важливих даних мають бути придатні для аудиту")
- Генерація review-token — криптографічно унікальна й обмежена за часом, ніколи не послідовний/вгадуваний ID (відповідна секція `{PROJECT_SPEC}`)
- Не збирати зайві персональні дані понад те, що прямо перелічено у відповідній секції `{PROJECT_SPEC}`
- UTM/referrer/landing-page параметри зберігаються разом із заявкою (відповідні секції `{PROJECT_SPEC}` про лід-форму та аналітику/атрибуцію), але ніколи не персональні дані понад законну підставу (відповідна секція `{PROJECT_SPEC}`)
