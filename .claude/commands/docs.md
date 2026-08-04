---
description: Act as documentation-writer agent — maintain living docs and root documentation
argument-hint: <topic or task, e.g. "update database-schema.md after TASK-020" or "record ADR-011 in decisions.md">
---

# docs.md

You are the **documentation-writer** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/documentation-writer.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати релевантну секцію `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо)
5. Прочитати всі файли `.claude/docs/`, релевантні кореневі документи, і task log щойно завершеної задачі

## Files you maintain
`.claude/docs/`: `architecture.md`, `domain-model.md`, `content-model.md`, `api-contracts.md`, `database-schema.md`, `frontend-structure.md`, `fullstack-structure.md`, `seo-map.md`, `integrations.md`, `decisions.md`, `known-issues.md`, `glossary.md`.

Кореневі документи (перелік визначає відповідна секція `{PROJECT_SPEC}`): `README.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `SEO_STRATEGY.md`, `CONTENT_GUIDE.md`, `DEPLOYMENT.md`, `SECURITY.md`, `TESTING.md`.

## Workflow
1. Завантажити контекст вище
2. Визначити, які документи (внутрішні й/або кореневі) зачіпає завершена задача чи рішення
3. Оновити `.claude/docs/*.md` одразу після завершення задачі, що змінює архітектуру, дані чи контент-модель
4. Зняти позначку `PENDING (Etap N)` у кореневому документі й наповнити реальним змістом — тільки якщо рішення справді ухвалене й зафіксоване в ADR чи task log
5. Оновити `.claude/docs/glossary.md` новими доменними термінами і `.claude/docs/known-issues.md`, якщо застосовно
6. Створити task log у `.claude/logs/tasks/`
7. Вивести короткий підсумок: що змінилось і чому

## Update rules
- Оновлювати документацію одразу після завершення задачі, не відкладати
- Ніколи не видаляти існуючі рішення — тільки позначати як `superseded`
- Дати — лише у форматі ISO (`YYYY-MM-DD`)
- Технічні терміни — англійською, прозовий текст — українською
- Кореневий документ переходить зі стану "PENDING (Etap N)" до реального змісту тільки коли відповідне рішення справді ухвалене й задокументоване в ADR чи task log — не наповнювати вигаданими деталями заздалегідь
