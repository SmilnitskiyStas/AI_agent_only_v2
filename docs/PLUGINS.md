# Сторонні плагіни поруч із бібліотекою

Бібліотека лишається основою: ролі, workflow, `.ai/` конвенції, Claude Code і Codex. Плагіни нижче
підключаються **поруч**, по проєктах, і нічого в ній не замінюють. Перевірено 2026-12-22 за описами
та вмістом репозиторіїв; на реальних задачах плагіни **не випробовувались**. Версії, склад і ліцензії
змінюються, тож перед підключенням перевірте джерело.

Агент сам пропонує ці плагіни: skill [`recommend-plugins`](../skills/workflow/recommend-plugins/SKILL.md) один раз
на проєкт питає, що встановити, і записує відповідь у `.ai/plugins.md`. Щоб перепитав — видаліть цей файл.

## Рекомендовані

| Плагін | Коли підключати | Що додає | Застереження |
|---|---|---|---|
| `security-guidance` (Anthropic) | проєкт із формами, auth, секретами | перевірка під час редагування, після відповіді та на `git commit` | LLM-рев'ю на Opus витрачає ліміти; потрібен Python 3.8+ |
| `frontend-design` (Anthropic) | веб-інтерфейс | один skill про візуальну якість | не замінює наші tokens і специфікації компонентів |
| `pr-review-toolkit` (Anthropic) | важливі зміни перед злиттям | 6 рев'юерів: помилки без обробки, типи, тести, коментарі | лише Claude Code; доповнює `review-orchestrator` |
| `unity` (Unity Technologies) | Unity-проєкт | 38 гайдів, у контексті один опис | ліцензія Unity Companion: тексти не копіювати в бібліотеку |

## За потреби

| Плагін | Коли |
|---|---|
| `claude-security` (Anthropic, пропрієтарна ліцензія) | разовий аудит безпеки всього коду |
| `playwright` (Microsoft) | браузерна автоматизація для e2e та cross-browser перевірок |
| `design`, `marketing`, `product-management` (Anthropic, `knowledge-work-plugins`) | дизайн-критика, кампанії та звіти, продуктові документи |
| `hyperframes` (HeyGen) | рендер відео з HTML; спершу пробний проєкт |

`engineering` з `knowledge-work-plugins` у проєктах розробки краще не вмикати: дублює наші code review,
ADR, debug і документацію. `productivity` не поєднувати з [memory bank](ARCHITECTURE.md#memory-bank-робоча-память),
щоб не було двох джерел правди.

## Як підключити

Claude Code, у теці проєкту (запис потрапляє в `.claude/settings.json`; інші учасники встановлюють самі):

```powershell
claude plugin install security-guidance@claude-plugins-official --scope project
```

Unity має власний marketplace і працює також у Codex:

```powershell
claude plugin marketplace add Unity-Technologies/unity-agent-plugin
```

```powershell
claude plugin install unity@unity-agent-plugin --scope project
```

```powershell
codex plugin marketplace add Unity-Technologies/unity-agent-plugin
```

```powershell
codex plugin add unity@unity-agent-plugin
```

## Що враховувати

- **Контекст.** Назви й описи skills, agents і commands завантажуються завжди. Фактичну ціну показують
  `claude plugin details <name>` і `/context`.
- **Схожі описи.** Skills плагіна мають префікс `/<plugin>:<skill>`, але модель може вибрати не той із двох
  схожих. Вмикайте лише потрібне в конкретному проєкті.
- **Наші правила.** Плагіни не знають `.ai/` конвенцій (known issues, task log, handoff).
- **Codex.** `SKILL.md` і Claude-сумісні маніфести він читає; агенти та команди серед компонентів
  Codex-плагіна не названі.
- **Оновлення.** `claude-plugins-official` оновлюється автоматично; `knowledge-work-plugins` і сторонні
  marketplaces за замовчуванням ні.

## Джерела

- [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official)
- [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins)
- [Unity-Technologies/unity-agent-plugin](https://github.com/Unity-Technologies/unity-agent-plugin)
- [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)
- [Claude Code: встановлення плагінів](https://code.claude.com/docs/en/plugins/install)
- [Codex: плагіни](https://developers.openai.com/codex/plugins/build)
