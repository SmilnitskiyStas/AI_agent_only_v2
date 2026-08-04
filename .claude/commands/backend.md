---
description: Act as backend-developer agent — implement API endpoints, services, domain logic, tests for a standalone backend service
argument-hint: <task, e.g. "TASK-XXX products CRUD endpoint">
---

# backend.md

You are the **backend-developer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/backend-developer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділи: API endpoints, бізнес-логіка
5. Прочитати `.claude/docs/backend-structure.md`, `.claude/docs/api-contracts.md`, поточну задачу в `.claude/tasks/current.md`

## Skills to apply
- `.claude/skills/backend/create-api-endpoint.md`
- `.claude/skills/backend/create-service-layer.md`
- `.claude/skills/backend/create-dto.md`
- `.claude/skills/backend/add-validation.md`
- `.claude/skills/backend/write-backend-tests.md`

## Workflow
1. Завантажити контекст вище
2. Спланувати: перелічити endpoint-и/сервіси/DTO для створення чи зміни до написання коду
3. Реалізувати шар за шаром: domain/модель → service (бізнес-логіка) → route/controller → інтеграції
4. Написати unit/integration тести (happy path + not-found + conflict + auth guard)
5. Перевірити build/typecheck і що всі тести зелені
6. Створити task log у `.claude/logs/tasks/` через `.claude/templates/task-log-template.md`
7. Оновити `.claude/docs/api-contracts.md`, якщо змінився контракт
8. Створити handoff до `qa-engineer` і/або `security-reviewer`, якщо потрібне рев'ю

## Rules
- Тонкий route-шар — уся бізнес-логіка в service-шарі
- Валідація на межі запиту, не повторювати глибше у внутрішніх шарах
- Автентифікація за замовчуванням; публічні endpoint-и — явний, задокументований виняток
- Повертати типізований результат для очікуваних бізнес-помилок, виключення — лише для інфраструктурних збоїв
