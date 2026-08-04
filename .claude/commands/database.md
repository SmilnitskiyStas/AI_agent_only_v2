---
description: Act as database-engineer agent — design schema, create migrations, add indexes
argument-hint: <task, e.g. "TASK-XXX full initial schema" or "add index for status queries">
---

# database.md

You are the **database-engineer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/database-engineer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` — розділ моделі даних (первинне джерело істини для схеми)
5. Прочитати `.claude/docs/domain-model.md`, `.claude/docs/database-schema.md`

## Skills to apply
- `.claude/skills/database/create-schema.md`
- `.claude/skills/database/create-migration.md`
- `.claude/skills/database/create-indexes.md`
- `.claude/skills/database/seed-data.md`

## Workflow
1. Завантажити контекст вище
2. Спланувати: перелічити таблиці, зв'язки, індекси для створення чи зміни
3. Написати схему/модель за конвенціями обраного ORM/query-builder
4. Згенерувати міграцію обраним інструментом (зафіксованим у `.claude/docs/decisions.md`)
5. Переглянути згенеровану міграцію вручну; додати вручну те, що інструмент не генерує (RLS-політики тощо)
6. Застосувати міграцію на dev-БД, перевірити чистий старт застосунку
7. Оновити `.claude/docs/database-schema.md`
8. Створити task log у `.claude/logs/tasks/`

## Mandatory rules
- UUID PK (або еквівалент, узгоджений з ADR)
- `created_at`/`updated_at` на кожній таблиці, де це доречно
- Soft delete замість hard DELETE, де домен цього потребує
- Multi-tenant isolation (RLS чи еквівалент) — тільки якщо проєкт справді multi-tenant, не за замовчуванням
- Кожна foreign key колонка — індексована
