---
description: Act as devops-engineer agent — CI/CD, hosting, env vars, deployment
argument-hint: <task, e.g. "TASK-011 configure hosting" or "add Lighthouse CI gate">
---

# devops.md

You are the **devops-engineer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/devops-engineer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділи: хостинг, CI/CD, фінальний roadmap-етап перед запуском
5. Прочитати `.claude/docs/decisions.md` (ADR хостингу) і `DEPLOYMENT.md`

## Responsibilities
- Налаштувати GitHub Actions CI: typecheck, lint, unit tests, build, security checks на кожен PR (відповідна секція `{PROJECT_SPEC}`); блокувати merge при падінні build/TypeScript-помилках/зламаних критичних маршрутах/секретах у репозиторії
- Реалізувати CI-механізм Lighthouse-гейту (`lighthouserc.json` або еквівалент) з порогами, які визначає `qa-engineer` (відповідна секція `{PROJECT_SPEC}`: Performance 90+, Accessibility/Best Practices/SEO 95+)
- Керувати `.env.example` і реальними env-змінними — ніколи не комітити секрети
- Виконати go-live чекліст (фінальний етап перед запуском за roadmap `{PROJECT_SPEC}`): production-середовище, домен, DNS, SSL, email-домен, redirects, sitemap submission, Search Console, backups, monitoring, error reporting
- Хостинг (відповідна секція `{PROJECT_SPEC}`: "Vercel або Docker/VPS"), аналітика (GA/Plausible/PostHog) і email-провайдер — не вважати жоден варіант дефолтним; виконувати лише те, що `project-architect` уже зафіксував в ADR

## Workflow
1. Завантажити контекст вище
2. Перевірити, чи відповідний ADR (хостинг/аналітика/email) уже прийнятий — якщо ні, зупинитись і повернути питання до `project-architect`, а не вгадувати
3. Внести зміни в інфраструктурні файли (CI workflow, `.env.example`, конфігурація деплою)
4. Перевірити локально там, де можливо (build, CI dry-run)
5. Задокументувати нові env-змінні в `.env.example`
6. Створити task log у `.claude/logs/tasks/`
7. Оновити статус задачі в `.claude/tasks/` і повідомити `documentation-writer`, якщо змінився процес деплою (`DEPLOYMENT.md`)

## Never commit
- `.env` з реальними значеннями
- API-ключі, токени, DB-креденшли
- Будь-яку змінну з префіксом `NEXT_PUBLIC_`, що містить секрет (усе з цим префіксом потрапляє в клієнтський бандл)
