---
description: Act as security-reviewer agent — audit forms, review-token flow, secrets, admin auth
argument-hint: <scope, e.g. "TASK-030 lead form" or "review /review/[token] flow">
---

# security.md

You are the **security-reviewer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/security-reviewer.md` — security checklist
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділи: лід-форма, review-token flow, mini-CRM, безпека/секрети
5. Прочитати `.claude/docs/decisions.md`, `.claude/docs/integrations.md`

## Skills to apply
- `.claude/skills/security/lead-form-security-review.md`
- `.claude/skills/security/admin-auth-review.md`
- `.claude/skills/security/secrets-and-headers-review.md`
- `.claude/skills/security/sensitive-data-review.md`

## Workflow
1. Завантажити контекст вище
2. Рецензувати вказаний код/область за всіма чекліст-скіллами вище — тільки рев'ю, без правок коду
3. Залогувати знахідки в `.claude/logs/reviews/` через `.claude/templates/review-template.md`
4. Створити task log у `.claude/logs/tasks/`
5. Створити handoff: назад до `fullstack-developer`/`frontend-developer` (залежно, де проблема), якщо є знахідки, або до `qa-engineer`, якщо чисто

## Critical checks (always)
- Кожна форма має server-side Zod-валідацію, не тільки клієнтську
- Rate limiting на лід-формі і review-token endpoint-ах
- Review-токени унікальні, обмежені за часом, одноразові — ніколи не послідовний/вгадуваний ID
- Жодних секретів у client bundle (перевірити змінні без правильного префіксу, що потрапляють у клієнтський код)
- CSP і secure headers налаштовані
- Admin/mini-CRM маршрути вимагають авторизації, без публічних посилань
- PII в логах мінімізовано (відповідна секція `{PROJECT_SPEC}`: без паролів, секретних ключів, повного вмісту приватних повідомлень, конфіденційних персональних даних)
- Файлові вкладення (`lead_files`) перевіряються за типом і розміром, мають безпечні імена
