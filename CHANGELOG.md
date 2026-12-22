# Changelog

Versioning: semver. `VERSION` is the single source; every release gets a `## <version>` heading
here (checked by `doctor`) and a git tag `v<version>`.

- **major** — breaking change to the shared agent/skill/hook format or to project extension files
  (`.ai/agents`, `.ai/skills`, `.ai/agent-overlay.yaml`).
- **minor** — new agents, skills, hooks, scripts or policies; generated output changes.
- **patch** — fixes that do not change what a consuming project must do.

## Unreleased

- New skill `recommend-plugins` and a start-protocol step: the agent asks once per project which third-party plugins to install and records the answer in `.ai/plugins.md`.

## 2.20.2

- `docs/PLUGINS.md`: recommended third-party plugins to connect alongside the library (none replaces it).

## 2.20.1

- Claude models: the tier aliases now mean Haiku 5.5 / Sonnet 5.6 / Opus 5.6 / Fable 5.2. Opus and Sonnet 5.6 need Claude Code >= 2.1.354 (`claude update`); `doctor` warns on an older CLI.
- Claude `frontier` effort is `high` (was `xhigh`).

## 2.20.0

- Codex economy mode: its own start protocol (`workflow/rules/start-protocol-codex.md`) — the main chat does the work, subagents only for large parts, QA once per stage, no polling, `activeContext.md` updated after each feature.


- Vast.ai: `ollama-up` / `ollama-down` run an Ollama model (default `qwen3.8:27b`, or a public `hf.co/<owner>/<repo>:<quant>` GGUF) on an approved instance and open an SSH tunnel to `127.0.0.1:11435`; `offers --min-vram`, `--max-traffic-cost` ($/GB) and `--min-down` (Mbps) filter one search; offers show `downMbps` and `trafficCostPerGb`. Panel block «Ollama на GPU». Verified with a paid run on 2026-12-11: RTX 3090, setup 225 s, 53 tokens/s warm, cost $0.10 (GPU $0.04, download 19.7 GB $0.05).
- Vast.ai: `ollama-up --context <tokens>` sets the model context (default 32768; Claude Code needs more, the benchmark used 65536). Benchmark of three models as a coding agent: `docs/experiments/ollama-agent-bench/`.

## 2.19.0

- Start protocol: roster agent first, no catch-all `general-purpose`/`claude` agents for work a role covers.
- The app turns on the `agent-run-log` hook on install, update, role change and «Увімкнути протокол»; worktree sessions log into the main checkout.

## 2.18.0

- Start protocol: agents read `.ai/lessons.md` and append a one-line lesson (symptom → rule) after a mistake the user points out or a failed command, so the same error is not repeated. Template `CLAUDE.md`/`AGENTS.md` mentions it.

## 2.17.0

- Skill `video/plan-video-ideas` (video-scriptwriter, youtube-analyst): ranked backlog of next-video ideas with a script outline for each.
- Нова дія «Створити CLAUDE.md та AGENTS.md» (меню «Дії») і прапорець «Створити CLAUDE.md та AGENTS.md, якщо їх немає» під час встановлення в проєкт: створюються лише відсутні файли зі спільного з новим проєктом шаблону (з розділом «Економія лімітів»). Встановлення в підпапку репозиторію git тепер попереджає; синхронізація лише для Claude теж заповнює блоки в `CLAUDE.md`/`AGENTS.md`.
- Нова дія «Видалити оркестратор» (меню «Дії»): спершу показує план (що буде видалено, змінено, залишено), прибирає лише файли оркестратора та його записи в налаштуваннях і `CLAUDE.md`/`AGENTS.md`, нічого не комітить. «Прибрати» перейменовано на «Прибрати зі списку».
- Нова роль «Розробка ігор» (`gamedev`): 10 агентів у категорії `game` (продюсер, гейм-дизайнер, баланс, сюжет, рівні, ігрові системи, Unity-розробник, UI, технічний художник, QA) і skills у `skills/gamedev/` та `skills/unity/`. Агенти не прив’язані до жанру; жанрові skills підключаються пакетом через `.ai/agent-overlay.yaml` (skill `select-genre-pack`). Перший пакет — `strategy-sim`.

## 2.16.2

- Fix: «Закомітити оновлення» тепер комітить і згенеровані Codex-скіли та хуки (`.agents/skills/`, `.codex/hooks/`, `hooks.available.json`). Власні файли в цих папках і `.codex/hooks.json` не чіпаються.
- Fix: підменю «Проєкти» відкривається праворуч від бічного меню й не накриває його кнопки.

## 2.16.1

- Fix: «Коміт» після оновлення проєкту більше не падає з «no changes added to commit», коли файли відрізняються лише переносами рядків (CRLF/LF).

## 2.16.0

- Модулі програми: `modules/<назва>/` з `module.yaml`, маршрутами, панеллю та інструкцією; Vast.ai перенесено в `modules/vast/` без зміни поведінки (команда `scripts/vast.mjs` лишилася).
- Документація: README скорочено, розділи перенесено в `docs/` (ARCHITECTURE, APP; інструкція Vast.ai — `modules/vast/README.md`), додано правила нових можливостей (`docs/RULES.md`); технічну специфікацію та аудит міграції перенесено в `docs/history/`.

## 2.15.1

- Fix: Vast.ai — пошук пропозицій нестабільний, тому запит і запуск тепер повторюють його до 5 разів (раніше вільна пропозиція могла вважатися недоступною).
- Fix: Vast.ai — перед знищенням інстансу зберігається його лог (`~/.agent-system/vast/logs/`); інстанс у стані `exited`/`stopped` сторож знищує не миттєво, а через 3 хвилини.
- Fix: Vast.ai — якщо інстанс знищив себе сам, після дедлайну його запит отримує стан «знищено», а не лишається «запущено».

## 2.15.0

- Vast.ai (оренда GPU): панель «Vast.ai (GPU)» у застосунку (встановлення `vastai`, ліміти, запити на запуск, інстанси, знищення), роль `vast` з агентом `gpu-operator` і skill `run-vast-gpu`, CLI `scripts/vast.mjs`. Платний інстанс запускає лише користувач кнопкою; кожен інстанс має самовидалення за таймером, плюс сторож, поки застосунок відкритий. Рендер Blender 5.3 (Cycles і EEVEE, порціями з `--resume`) однією командою `vast.mjs render` і фільтр «Лише карти RTX». Ще не перевірено платним запуском.

## 2.14.1

- Fix: skill `produce-video` встановлюється в проєкти з ролями чи профілем, де є `video-scriptwriter` (раніше жоден агент на нього не посилався, і фільтр skills його відсіював).

## 2.14.0

- Конвеєр YouTube-відео: агенти `youtube-analyst`, `voice-director`, `youtube-packager`; 9 skills у `skills/video/` (аналіз каналу й відео, сюжет, зачіпка й заклик, анімаційні кадри, озвучка, обкладинка, метадані, `produce-video`); `video-scriptwriter`, `storyboard-artist`, `video-editor` — версія 2.
- Десктопна оболонка 1.3.0: оновлення застосунку з програми (electron-updater, GitHub Releases), API `/api/app-update` і `/api/app-update/{check,download,install}`, панель «Оновлення застосунку»; `scripts/release-assets.mjs` прикріплює інсталятор, `.blockmap` і `latest.yml` до релізу; `npm run dist` більше не вшиває локальний шлях (для себе — `npm run dist:local`); банер про бібліотеку тепер каже «нова версія бібліотеки».
- Власні агенти: кнопка «Додати агента» (проста форма), редагування й видалення в «Налаштуваннях»; зберігаються в `~/.agent-system/custom/`, копіюються в проєкт під час встановлення / перевстановлення / зміни ролей (категорія `custom`, можна створити власну роль); API `/api/custom-agents`. Таблиця проєктів, форми й каталог агентів адаптуються до малого вікна без горизонтального скролу.
- Fix: зміна ролей спершу оновлює копію бібліотеки в проєкті (роль, новіша за копію, більше не дає «unknown role»), відмовляє за незакомічених згенерованих файлів і відкочує зміни при помилці; нова дія «Перевстановити файли оркестратора»; `force` в API/задачах більше не обходить захист незакомічених змін (CLI `upgrade --force` — без змін).
- Агенти для відео та фото (`agents/media/`: video-scriptwriter, storyboard-artist, video-editor, photo-art-director, media-prompt-engineer), 6 skills (`skills/video|photo|media`), роль і набір «Відео та фото» (`--roles media`).
- Roles: «Налаштування» shows a catalog of roles and agents (description, skills, model tier, handoffs); the role picker has one-click presets (`presets:` in `roles/roles.yaml`) and a preview of what gets installed; `GET /api/roles` adds `presets` and `agents`; fix: «Лише базовий набір» now installs only the base set (`--roles base`) instead of every agent.
- UI: меню — окрема бічна колонка ліворуч; блок «Ролі агентів» згортається (у «Встановити» й «Новий проєкт» за замовчуванням згорнутий).
- UI: поля вводу мають контрастну рамку; поля форм стоять поруч.
- UI: пункти меню «Дії» оформлені як кнопки, з великої літери; кнопки форм стоять поруч; «Закрити», «Скасувати», «Прибрати» — м'який червоний.
- UI: один помітний стиль для всіх кнопок; без «…» у назвах пунктів меню «Проєкти»; агенти ролей показуються списком (до 5 у стовпчику).
- UI: «Знайти / Встановити / Новий проєкт» об'єднано в меню «Проєкти» ліворуч унизу, над «Налаштування».
- App UI: content fills the window width; «Налаштування» is fixed in the bottom-left corner; per-project row actions moved into a keyboard-accessible «Дії» menu (badge when generated files are uncommitted); «увімкнути протокол» appears only when there is something to enable.
- Roles: pick agents by role instead of a profile. `roles/roles.yaml` (base + developer / mobile / designer / marketer / seo), `sync-agents --roles a,b` (remembered in `.ai/agent-roles`, wins over `.ai/agent-profile`; `--roles none` clears; an explicit `--profile` drops them), `new-project --roles`, API `GET /api/roles`, `roles` on install/new, job kind `roles`, and `roles`/`profile` in each project of `/api/state`. Dropping a role removes the stale generated agent files for Claude and Codex; upgrades keep the roles.
- App: the event log (Журнал) can be collapsed/expanded with a button; the choice is remembered.
- App: live progress for install / update / new project / enable protocol / commit — a progress bar, the current action (e.g. "removing old orchestrator files", "installing new files — 120 з 205") and a per-project step list. Background jobs API `POST /api/jobs`, `GET /api/jobs/<id>`; the copy logic moved to `scripts/lib/vendor.mjs` (vendor-into CLI unchanged).
- Fix: `commitGenerated` and the git detection work in a repository with no commits yet.
- Product scope: the installable desktop app only; the browser launcher `agent-system-ui.cmd` is removed (the local server is an internal part of the app).
- Desktop shell version tracking: `app/package.json` (now 1.1.0, history in `app/CHANGELOG.md`) vs the installed shell — shown in Settings → Версії and, with the next installer, as a tray notification (`check --json` returns `appShell`).

## 2.13.0

- Settings screen (UI + desktop app): autostart with Windows (desktop app only), commit mode after an update — manual (default) or automatic (commits only the generated orchestrator files, locally, never pushes) — app/library versions, and plugin info (Claude Code plugins read from ~/.claude, orchestrator plugin build). Stored in `~/.agent-system/settings.json`; API `GET/POST /api/settings`; `startUi({ host })` lets the Electron shell expose autostart and its version. The shell part needs the next installer build; in a browser or the old shell the autostart toggle is shown as unavailable.

## 2.12.1

- Desktop app: the tray status refreshes right after any action in the window (update, commit, add, forget) and when the window regains focus, instead of waiting for the 6-hour check. `startUi({ onChange })` hook for hosts. Needs the new installer (shell change).

## 2.12.0

- UI/app: "закомітити оновлення" button next to a project whose generated files are uncommitted (the usual leftover of the previous update): commits only the orchestrator paths of that project (runtime-aware: a Codex-only project never has `.claude` committed), locally, so the next update is no longer blocked. The dirty check is runtime-aware as well.

## 2.11.1

- Desktop app: the tray icon is the app logo with a status badge in the top-right corner (green = all good, amber = needs attention, grey = check failed).

## 2.11.0

- Desktop app on Electron (`app/`): own window (the project table), tray icon, autostart with Windows, notifications about outdated projects and new releases, "update library" button; NSIS installer via `cd app && npm run dist`. Replaces the PowerShell tray script. `/api/check` and `/api/self-update` run in a child process so the window never freezes.

## 2.10.0

- Tray app for Windows (`tray/install-tray.ps1`): starts with Windows, checks every 6 h for projects behind the library and for a newer library release, notifies, opens the UI on click, and can fast-forward the library (`agent-system self-update`). New CLI: `agent-system check [--json] [--offline]`, `self-update`.

## 2.9.1

- Fix: `agent-system-ui.cmd` pointed to a corrupted script path.

## 2.9.0

- Web UI for managing projects: `agent-system-ui.cmd` / `node scripts/agent-system.mjs ui`. A registry (`~/.agent-system/registry.json`) remembers where the library is installed; the table shows installed vs latest version and status, bulk-updates selected projects, previews the changelog, installs into an existing project, creates a new one and enables the start protocol. CLI twin: `agent-system list|scan|add|upgrade|forget`.
- Updates respect the project's runtimes (a Codex-only project never gets `.claude/agents`); `validate-config --target claude|codex` checks one runtime.

## 2.8.0

- Rule `start-protocol`: agents no longer need a reminder to read the docs and delegate. The `session-context` hook injects it at every session start (any branch/worktree; `start_protocol: off` disables), and it syncs into `<!-- start-protocol:start/end -->` blocks of `CLAUDE.md` and `AGENTS.md`.
- `new-project.mjs` now enables the `session-context` hook (Claude `.claude/settings.json` + Codex `.codex/hooks.json`) and adds the start-protocol blocks. Existing projects: add the markers and run `/update-agents --apply`, then `apply-hook-settings --apply --only session-context` (and `--codex`).

## 2.7.0

- `scripts/new-project.mjs`: bootstrap a new project with the orchestrator already installed and committed (git init, vendor, CLAUDE.md/AGENTS.md with roster + model-budget blocks, memory bank, first commit; `--github private|public` creates and pushes the repo via `gh`). For GitHub-backed Claude Code Projects.

## 2.6.2

- `codex-usage.mjs`: `--by agent-model` shows which model/effort each agent actually ran with; zero-token `unknown` rows are hidden.

## 2.6.1

- Fix: sync-agents failed (`SKILL.md has no frontmatter`) and `--check` reported false drift on Windows checkouts with `core.autocrlf` (CRLF files). Sources and generated files are compared LF-normalised.

## 2.6.0

- Codex `frontier` tier now maps to `gpt-6.2-astra` **medium** (was xhigh, which exhausted plan limits fast).
- Rule `model-budget`: cost ladder luna low → sol medium → sol high → astra medium → astra high; xhigh/max/ultra only on explicit user request. Synced into a project's `AGENTS.md` between `<!-- model-budget:start/end -->` markers (opt-in, like the roster block).

## 2.5.1

- Fix `codex-usage.mjs`: a subagent rollout embeds its parent's `session_meta`; the first one is now the identity (custom agents like `frontend-developer` were being counted as `main`).

## 2.5.0

- `codex-usage.mjs` (in `.codex/hooks/lib/`): token usage of a project's Codex sessions from Codex's own
  rollout logs — by agent role, model/effort, day or session (`--since`, `--json`). Codex has no
  SubagentStop hook, so this is the Codex counterpart of `/agent-stats`.

## 2.4.1

- `runtime_hints.effort` overrides the tier's reasoning effort per agent (Claude `effort`, Codex
  `model_reasoning_effort`). `project-architect` runs at `medium` instead of `high` to cut thinking
  output; raise it per task for hard architecture work. `security-reviewer` stays `high`.

## 2.4.0

- Rules: `workflow/rules/<id>.md` text can be injected into an agent via `include_rules` in its
  frontmatter (Claude `.md` body and Codex `developer_instructions`); overlay `include_rules: []`
  turns it off per project; `validate-config` fails on unknown rule ids.
- Rule `minimal-change` (reuse-first, least new code, with explicit "never cut" safety list) enabled
  for backend/frontend/database/mobile/fullstack developers. Measure with `/agent-stats --since`.

## 2.3.0

- Codex adapter, verified live on codex-cli 0.171.0: model map moved to `gpt-6.2-sol` / `gpt-6.2-astra` /
  `gpt-6-luna` (0.154.0 rejects them — `doctor` warns on old CLIs); hooks → `.codex/hooks/**` +
  inert `.codex/hooks.available.json` (opt in: `apply-hook-settings.mjs --codex --apply --only <ids>`);
  skills → `.agents/skills/`; hook `block()` emits a JSON deny for Codex (exit 2 is ignored there);
  `codex_status` per hook and `codex_matcher` in the hook schema.
- `/agent-stats`: new columns Think% (thinking share of output) and Out/call, to measure output/effort changes.

## 2.2.0

- Update flow: `session-context` shows `update <version> available → /update-agents` when a newer
  `v<semver>` tag exists (24 h cache in `.ai/state/update-check.json`, refreshed by a detached background
  process — session start is never delayed; off: `update_check: off`).
- `/update-agents` (user-only) previews the new release and its changelog; `/update-agents --apply` runs
  vendor → sync → validate and prints new hooks to enable. It touches only generated paths, refuses to
  overwrite local edits there and commits nothing. Script: `.agent-system/scripts/update-agent-system.mjs`.
- `scripts/release.mjs <patch|minor|major>`: promotes `## Unreleased`, bumps `VERSION`, runs all checks,
  commits, tags and pushes.
- Plugin builds exclude `update-agents`.

## 2.1.0

- Versioning: `VERSION`, this changelog, `node scripts/version.mjs [--latest]`, and a stamp
  (`.claude/agent-system.json`, `.codex/agent-system.json`) in generated output so a project can tell
  which library version produced it. `vendor-into` records version + commit in
  `.agent-system/.vendor.json`. `doctor` checks version and changelog.
- Memory bank as an extension of `.ai/memory/`: `activeContext.md`, `inbox.md`, `progress.md`;
  skill `memory-bank` (init / status / log / reflect / archive); `workflow/memory-bank.md`.
- Hook `session-context` (SessionStart `startup|resume|clear`): shows `agent-system <version>` to the
  user and injects the active context (capped) into the session. `compact-restore` also re-injects it.
- `context-manager` and `handoff-session` read/write the active context.
- Plugin builds use the library version instead of `0.0.0-test.*`.

## 2.0.0

- Vendor-neutral shared library (agents, skills, workflow, schemas) with Claude and Codex adapters,
  model tiers (incl. `frontier`), control agents, hooks, profiles, project extensions, vendoring,
  worktree integration, run analytics (`/agent-stats`).
