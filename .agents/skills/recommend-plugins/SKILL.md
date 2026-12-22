---
name: recommend-plugins
description: >-
  Ask the user which recommended third-party plugins to install for this project, install only the chosen ones and record the answer. Use when .ai/plugins.md is missing, or the user asks about plugins.
x-generated-from: skills/workflow/recommend-plugins/SKILL.md
---

# Recommend plugins

## Коли
- Перша нетривіальна задача в проєкті, де ще немає `.ai/plugins.md`.
- Користувач сам питає про плагіни.

Не застосовувати, якщо ти субагент: питає лише основна сесія.

## Кроки
1. Якщо `.ai/plugins.md` є і користувач не просив переглянути вибір — нічого не питай.
2. Визнач тип проєкту за файлами й перевір, що вже встановлено (`claude plugin list`, у Codex `codex plugin list`).
3. Відбери з таблиці лише те, що підходить і ще не встановлене. Якщо таких немає, запиши це в `.ai/plugins.md` і не питай.
4. **Запитай користувача один раз** (у Claude Code — `AskUserQuestion` з `multiSelect`; інакше звичайним повідомленням).
   Для кожного плагіна: що дає і застереження. Відповідь «жодного» — нормальна.
5. Встанови лише вибране. Без явної згоди нічого не встановлюй. Якщо команда не спрацювала, покажи помилку,
   не шукай інших джерел.
6. Запиши `.ai/plugins.md`: дата, встановлені, відхилені. Відхилені повторно не пропонуй.
7. Скажи користувачу виконати `/reload-plugins` або почати нову сесію.

## Таблиця

| Плагін | Пропонувати, коли | Що дає / застереження |
|---|---|---|
| `security-guidance` | форми, auth, платежі, секрети | перевірка коду під час редагування і commit; витрачає ліміти Opus, потрібен Python 3.8+ |
| `frontend-design` | веб-інтерфейс | візуальна якість; дуже малий контекст |
| `pr-review-toolkit` | командний проєкт або важливі зміни | 6 додаткових рев'юерів; лише Claude Code |
| `unity` | Unity-проєкт (`Assets/`, `ProjectSettings/`) | 38 гайдів від Unity; ліцензія Unity Companion |

Інші (аудит, playwright, design, marketing, hyperframes) — лише на прохання; опис у `docs/PLUGINS.md` бібліотеки.

## Команди

Claude Code (`<name>` — плагін з таблиці, крім `unity`):

```
claude plugin install <name>@claude-plugins-official --scope project
```

Unity, Claude Code:

```
claude plugin marketplace add Unity-Technologies/unity-agent-plugin
claude plugin install unity@unity-agent-plugin --scope project
```

Codex підтримує з таблиці лише `unity`:

```
codex plugin marketplace add Unity-Technologies/unity-agent-plugin
codex plugin add unity@unity-agent-plugin
```
