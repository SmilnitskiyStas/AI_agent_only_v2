# Desktop shell (app/) versions

The installed shell (Electron) is versioned separately from the library: the library supplies the logic and
the page at runtime, the shell only changes when `app/main.js`, the icon or the packaging change — and then
a new installer is needed (`cd app && npm run dist:local` for this machine; publishing: see README, "Оновлення
застосунку"). Bump `version` in `app/package.json` with every shell
change; the app compares it with the installed one (Settings → Версії, tray notification).

## 1.3.0 (local build 2026-12-02)

- Оновлення застосунку з самої програми: панель «Оновлення застосунку» (бічна колонка, коли є оновлення, та
  Налаштування → Версії → «Перевірити оновлення»): версії, розмір, «Що нового», прогрес завантаження,
  «Встановити й перезапустити». Нічого не завантажується й не встановлюється без натискання кнопки.
- Значок у треї та сповіщення, коли є нова версія застосунку.
- Інсталятор під час оновлення не питає вдруге, для кого встановлювати.
- Опубліковані збірки не містять шляху до папки розробника; шлях до бібліотеки запам'ятовується в налаштуваннях.
- Цю версію треба встановити вручну; інсталятор не підписаний.

## 1.2.0 (built 2026-12-02)

- NSIS installer shows the current stage (closing check, removing old files, installing new files, shortcuts)
  and keeps the list of stages visible (`build/installer.nsh`).

## 1.1.0 (built 2026-12-02)

- Passes `host` to the UI server: autostart toggle in Settings (packaged app) and the shell version.
- Tray/notification: reports "new shell build available" when `app/package.json` is newer than the installed one.

## 1.0.0

- Window with the project table, tray icon (app logo + status badge), autostart with Windows, notifications,
  status refresh after UI actions and on focus, NSIS installer.
