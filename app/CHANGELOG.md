# Desktop shell (app/) versions

The installed shell (Electron) is versioned separately from the library: the library supplies the logic and
the page at runtime, the shell only changes when `app/main.js`, the icon or the packaging change — and then
a new installer is needed (`cd app && npm run dist`). Bump `version` in `app/package.json` with every shell
change; the app compares it with the installed one (Settings → Версії, tray notification).

## 1.2.0 (built 2026-12-02)

- NSIS installer shows the current stage (closing check, removing old files, installing new files, shortcuts)
  and keeps the list of stages visible (`build/installer.nsh`).

## 1.1.0 (built 2026-12-02)

- Passes `host` to the UI server: autostart toggle in Settings (packaged app) and the shell version.
- Tray/notification: reports "new shell build available" when `app/package.json` is newer than the installed one.

## 1.0.0

- Window with the project table, tray icon (app logo + status badge), autostart with Windows, notifications,
  status refresh after UI actions and on focus, NSIS installer.
