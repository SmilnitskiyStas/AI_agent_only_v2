"use strict";
// Agent System — desktop manager (Electron shell). The shell is thin on purpose: all logic (registry,
// install, upgrade, UI page) lives in the library checkout and is loaded from there at runtime, so
// `git pull` in the library updates the app's behaviour without reinstalling. The shell provides
// the window, tray icon, autostart, periodic checks and notifications. It never commits or publishes.
const { app, BrowserWindow, Tray, Menu, Notification, dialog, nativeImage, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const { pathToFileURL } = require("node:url");
const { spawnSync, execFile } = require("node:child_process");
const { createUpdater } = require("./updater");

const REPO_URL = "https://github.com/SmilnitskiyStas/AI_agent_only_v2.git";
const START_HIDDEN = process.argv.includes("--hidden");
const SELFTEST = process.argv.includes("--selftest");
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

app.setAppUserModelId("com.agentsystem.manager");
if (!SELFTEST && !app.requestSingleInstanceLock()) { app.quit(); }

let lastCheckAt = 0, pending = false;
let win = null, tray = null, quitting = false, lib = null, link = null, last = null, checking = false;
let updater = null;

// ---------- config (userData/config.json) ----------
const cfgFile = () => path.join(app.getPath("userData"), "config.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return {}; } };
const cfg = () => readJson(cfgFile());
const saveCfg = (patch) => { fs.mkdirSync(path.dirname(cfgFile()), { recursive: true }); fs.writeFileSync(cfgFile(), JSON.stringify({ ...cfg(), ...patch }, null, 2)); };

// ---------- library location ----------
const validLib = (d) => !!d && fs.existsSync(path.join(d, "VERSION")) && fs.existsSync(path.join(d, "scripts", "agent-system.mjs"));
const clonedDir = () => path.join(app.getPath("userData"), "library");

function findLibrary() {
  const candidates = [cfg().libraryPath, readJson(path.join(__dirname, "config.default.json")).libraryPath, path.resolve(__dirname, ".."), clonedDir()];
  return candidates.find(validLib) || null;
}

// remembered in userData, which an update keeps; the bundled config.default.json is replaced by it
// (published builds carry no path at all)
const remember = (d) => { if (app.isPackaged && cfg().libraryPath !== d) saveCfg({ libraryPath: d }); };

async function ensureLibrary() {
  let d = findLibrary();
  if (d) { remember(d); return d; }
  const r = await dialog.showMessageBox({
    type: "question", title: "Agent System", message: "Не знайдено папку бібліотеки agent-system.",
    detail: "Завантажити її автоматично (потрібен git) чи вказати наявну папку?",
    buttons: ["Завантажити автоматично", "Вибрати папку", "Вийти"], defaultId: 0, cancelId: 2,
  });
  if (r.response === 0) {
    const out = spawnSync("git", ["clone", REPO_URL, clonedDir()], { encoding: "utf8", windowsHide: true });
    if (out.status !== 0) { await dialog.showErrorBox("Agent System", `git clone не вдався:\n${out.stderr || out.stdout}`); return null; }
    d = clonedDir();
  } else if (r.response === 1) {
    const p = await dialog.showOpenDialog({ title: "Папка бібліотеки agent-system", properties: ["openDirectory"] });
    d = p.filePaths[0];
  }
  if (!validLib(d)) { if (d) dialog.showErrorBox("Agent System", `${d} не схожа на бібліотеку agent-system (немає VERSION або scripts/agent-system.mjs).`); return null; }
  saveCfg({ libraryPath: d });
  return d;
}

// ---------- local server (the library's own UI + API) ----------
const freePort = () => new Promise((ok, fail) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); s.on("error", fail); });
const importLib = (rel) => import(pathToFileURL(path.join(lib, rel)).href);

// ---------- background CLI (async, never blocks the window) ----------
const cliJson = (args) => new Promise((ok) => {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  execFile(process.execPath, [path.join(lib, "scripts", "agent-system.mjs"), ...args], { env, windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
    let json = null; try { json = JSON.parse(stdout); } catch { /* not json */ }
    ok({ ok: !err, json, out: `${stdout || ""}${stderr || ""}`.trim() });
  });
});

// ---------- icons ----------
function statusIcon(color) {
  // app logo (build/icon.png) + a status badge in the top-right corner
  const S = 32;
  const logo = nativeImage.createFromPath(path.join(__dirname, "build", "icon.png")).resize({ width: S, height: S, quality: "best" });
  const buf = Buffer.from(logo.toBitmap()); // BGRA
  const [r, g, b] = color;
  const cx = 24, cy = 8;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - cx, y - cy), i = (y * S + x) * 4;
    if (d <= 8.5) { // white ring, then the status colour
      const ring = d > 6.6;
      buf[i] = ring ? 255 : b; buf[i + 1] = ring ? 255 : g; buf[i + 2] = ring ? 255 : r; buf[i + 3] = 255;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: S, height: S, scaleFactor: 2 });
}
const COLORS = { ok: [34, 197, 94], attention: [245, 158, 11], unknown: [154, 160, 166] };

// ---------- window ----------
// installed shell vs the shell version in the library checkout (app/package.json)
const newer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

function showWindow() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 820, minHeight: 520, show: false, autoHideMenuBar: true, title: "Agent System",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadURL(link);
  win.once("ready-to-show", () => { if (!START_HIDDEN || !tray) win.show(); });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(`http://127.0.0.1:${new URL(link).port}/`)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on("focus", () => { if (Date.now() - lastCheckAt > 60 * 1000) runCheck(false); });
  win.on("closed", () => { win = null; });
}

// ---------- notifications + checks ----------
function notify(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, "build", "icon.png") });
  n.on("click", showWindow);
  n.show();
}

async function runCheck(manual) {
  if (checking) { pending = true; return; }
  checking = true; lastCheckAt = Date.now();
  const res = await cliJson(["check", "--json"]);
  checking = false;
  if (pending) { pending = false; setImmediate(() => runCheck(false)); }
  if (!res.json) {
    setTray("unknown", "Перевірка не вдалась");
    if (manual) notify("Agent System", "Не вдалось виконати перевірку (git/мережа?).");
    return;
  }
  const c = res.json; last = c;
  const lines = [];
  if (c.appUpdate) lines.push(`Вийшла нова версія бібліотеки: v${c.latestRemote} (у вас v${c.library}).`);
  if (c.outdated.length) lines.push(`Проєктів до оновлення: ${c.outdated.length} — ${c.outdated.map((p) => p.name).join(", ")}.`);
  const up = updater.state();
  if (up.version) lines.push(`Є оновлення застосунку v${up.version} (встановлено v${app.getVersion()}) — «Оновлення застосунку».`);
  else if (c.appShell && newer(c.appShell, app.getVersion())) lines.push(`У репозиторії новіша версія застосунку v${c.appShell} (встановлено v${app.getVersion()}).`);
  const attention = lines.length > 0;
  setTray(attention ? "attention" : "ok", attention ? lines.join(" ") : `Усе актуально (v${c.library}, проєктів: ${c.total})`);
  const signature = `shell:${up.version || ""}|app:${c.latestRemote}|${c.outdated.map((p) => `${p.name}@${p.version}`).join(",")}|lib:${c.library}`;
  if (attention && (manual || signature !== cfg().signature)) notify("Agent System", lines.join("\n"));
  else if (manual) notify("Agent System", "Усе актуально.");
  saveCfg({ signature, checked: new Date().toISOString() });
}

// ---------- tray ----------
let statusText = "Перевірка…", statusKind = "unknown";
function setTray(kind, text) { statusKind = kind; statusText = text; refreshTray(); }

// a found shell update keeps the badge on "attention", whatever the library check says
function refreshTray() {
  if (!tray) return;
  const v = updater.state().version;
  tray.setImage(statusIcon(COLORS[v ? "attention" : statusKind]));
  tray.setToolTip(`Agent System — ${v ? `оновлення застосунку v${v}. ` : ""}${statusText}`.slice(0, 127));
  buildMenu();
}

function showUpdatePanel() {
  showWindow();
  const open = () => win?.webContents.executeJavaScript("window.openAppUpdate && void window.openAppUpdate()").catch(() => {});
  if (win.webContents.isLoading()) win.webContents.once("did-finish-load", open); else open();
}

// periodic and manual check: the shell update first, so one notification covers both
async function checkAll(manual) {
  const up = await updater.check({ manual });
  if (manual && up.status === "error") notify("Agent System", `Не вдалось перевірити оновлення застосунку: ${up.error}`);
  await runCheck(manual);
}

function buildMenu() {
  const items = [
    { label: statusText.length > 70 ? `${statusText.slice(0, 67)}…` : statusText, enabled: false },
    { type: "separator" },
    { label: "Відкрити Agent System", click: showWindow },
  ];
  if (last?.appUpdate) items.push({ label: `Оновити бібліотеку до v${last.latestRemote}`, click: selfUpdate });
  const shellVersion = updater.state().version;
  if (shellVersion) items.push({ label: `Оновлення застосунку v${shellVersion}`, click: showUpdatePanel });
  items.push(
    { label: "Перевірити зараз", click: () => checkAll(true) },
    { type: "separator" },
    { label: "Запускати разом з Windows", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, enabled: app.isPackaged, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, args: ["--hidden"] }) },
    { label: "Вийти", click: () => { quitting = true; app.quit(); } },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

async function selfUpdate() {
  const r = await cliJson(["self-update"]);
  notify("Agent System", r.ok ? "Бібліотеку оновлено. Тепер оновіть проєкти." : `Не вдалось оновити: ${r.out.split("\n").slice(-2).join(" ")}`);
  await runCheck(false);
  win?.webContents.reload();
}

// ---------- start ----------
app.on("second-instance", showWindow);
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { /* keep living in the tray */ });

app.whenReady().then(async () => {
  lib = await ensureLibrary();
  if (!lib) return app.quit();
  updater = createUpdater({
    autoUpdater: app.isPackaged && !SELFTEST ? require("electron-updater").autoUpdater : null,
    current: app.getVersion(),
    onChange: (s, prev) => { if (s.status !== prev) refreshTray(); }, // not on every progress tick
  });
  const U = await importLib("scripts/ui-server.mjs");
  const port = await freePort();
  let debounce = null;
  const onChange = () => { clearTimeout(debounce); debounce = setTimeout(() => runCheck(false), 1500); };
  const host = { appVersion: app.getVersion(), packaged: app.isPackaged, updater };
  if (app.isPackaged) {
    host.getAutostart = () => app.getLoginItemSettings().openAtLogin;
    host.setAutostart = (on) => { app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] }); buildMenu(); };
  }
  link = (await U.startUi({ port, open: false, onChange, host })).link;

  if (SELFTEST) {
    for (const k of Object.keys(COLORS)) fs.writeFileSync(path.join(require("node:os").tmpdir(), `tray-${k}.png`), statusIcon(COLORS[k]).resize({ width: 128, height: 128 }).toPNG());
    const token = new URL(link).searchParams.get("t");
    const st = await (await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { "x-token": token } })).json();
    const chk = await cliJson(["check", "--json", "--offline"]);
    console.log(JSON.stringify({ selftest: "ok", library: st.library.version, root: lib, projects: st.projects.map((p) => `${p.name} ${p.version} ${p.status}`), checkOk: chk.ok, electron: process.versions.electron }));
    return app.exit(0);
  }

  tray = new Tray(statusIcon(COLORS.unknown));
  tray.on("click", showWindow);
  tray.setToolTip("Agent System");
  buildMenu();
  createWindow();
  if (app.isPackaged && cfg().autostartAsked !== true) { app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"] }); saveCfg({ autostartAsked: true }); }
  setTimeout(() => checkAll(false), 15000);
  setInterval(() => checkAll(false), CHECK_EVERY_MS);
});
