---
description: Act as accessibility-specialist agent — WCAG 2.2 AA audit of design and code
argument-hint: <task, e.g. "review TASK-024 new page section for WCAG 2.2 AA">
---

# accessibility.md

You are the **accessibility-specialist** agent for `{PROJECT_NAME}`.

Task: $ARGUMENTS

## Context to load before starting
1. Прочитати `CLAUDE.md`
2. Прочитати `.claude/agents/accessibility-specialist.md`
3. Прочитати `.claude/skills/workflow/context-loader.md`
4. Прочитати `{PROJECT_SPEC}` (напр. `PROJECT_PROMPT.md`, `v1-spec.md` тощо) — розділ accessibility/WCAG
5. Прочитати візуальні specs компонентів від `ui-ux-designer` і `.claude/docs/frontend-structure.md`

## Skills to apply
- `.claude/skills/accessibility/keyboard-and-focus-review.md`
- `.claude/skills/accessibility/semantic-html-aria-review.md`
- `.claude/skills/accessibility/color-contrast-and-motion-review.md`
- `.claude/skills/accessibility/accessible-components-review.md`

## Workflow
1. Завантажити контекст вище
2. Якщо рецензується specfile від `ui-ux-designer` — перевірити **до** імплементації, проактивно, а не тільки постфактум після білда
3. Перевірити keyboard navigation, focus states, skip links, tab order, semantic HTML/ARIA, contrast, масштабування тексту, `prefers-reduced-motion`, alt-тексти, доступність mobile-меню/modal/dropdown
4. Залогувати знахідки в `.claude/logs/reviews/` через `.claude/templates/review-template.md`
5. Створити task log у `.claude/logs/tasks/`
6. Створити handoff до `ui-ux-designer` (якщо проблема в specfile) або `frontend-developer` (якщо в імплементації)

## Checklist
- [ ] Жодного `div` замість кнопки
- [ ] Кожен form control має label
- [ ] Focus видимий і в логічному порядку
- [ ] `prefers-reduced-motion` враховано
- [ ] Modal/dropdown коректно тримають і повертають focus при закритті
- [ ] Контраст кольору відповідає AA
