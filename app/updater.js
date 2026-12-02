"use strict";
// Software update of the desktop shell: a small state machine over electron-updater's autoUpdater.
// status: unavailable | idle | checking | none | available | downloading | downloaded | installing | error.
// Nothing is downloaded or installed without an explicit call. `autoUpdater` is null when the app is not packaged.

// A latest release without latest.yml (or no release at all) is not an error, just "no update information".
const noInfo = (e) => e?.code === "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND" || e?.code === "ERR_UPDATER_LATEST_VERSION_NOT_FOUND" || e?.statusCode === 404;
const message = (e) => String(e?.message || e).split("\n")[0].slice(0, 300);
const notesText = (n) => (Array.isArray(n) ? n.map((x) => `${x.version}\n${x.note || ""}`).join("\n\n") : String(n || ""));
const BUSY = ["checking", "downloading", "downloaded", "installing"];

function createUpdater({ autoUpdater, current, onChange = () => {} }) {
  let s = { status: autoUpdater ? "idle" : "unavailable", current };
  const set = (next) => {
    const prev = s.status;
    s = next;
    try { onChange({ ...s }, prev); } catch { /* a tray problem must not break the update */ }
  };
  const patch = (p) => set({ ...s, ...p });
  const state = () => ({ ...s });

  if (autoUpdater) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on("download-progress", (p) => { if (s.status === "downloading") patch({ percent: p.percent, transferred: p.transferred, total: p.total }); });
    autoUpdater.on("update-downloaded", () => { if (s.status === "downloading") patch({ status: "downloaded", percent: 100 }); });
    // check/download failures are handled where they are called; this catches a failed install
    autoUpdater.on("error", (e) => { if (s.status === "installing") patch({ status: "error", error: message(e) }); });
  }

  async function check({ manual = false } = {}) {
    if (!autoUpdater || BUSY.includes(s.status)) return state();
    const before = s;
    set({ status: "checking", current });
    const checkedAt = new Date().toISOString();
    try {
      const r = await autoUpdater.checkForUpdates();
      const info = r?.updateInfo;
      if (!r?.isUpdateAvailable || !info) set({ status: "none", current, checkedAt });
      else set({ status: "available", current, checkedAt, version: info.version, size: info.files?.[0]?.size || null, notes: notesText(info.releaseNotes) });
    } catch (e) {
      if (noInfo(e)) set({ status: "none", current, checkedAt, noInfo: true });
      // a background check that fails (offline) keeps the update already found
      else if (!manual && before.version) set(before);
      else set({ status: "error", current, checkedAt, error: message(e) });
    }
    return state();
  }

  function download() {
    // after a failed download or install the found version is still known, so it can be retried
    if (!autoUpdater || !(s.status === "available" || (s.status === "error" && s.version))) return state();
    patch({ status: "downloading", percent: 0, transferred: 0, total: s.size, error: undefined });
    const failed = (e) => patch({ status: "error", error: message(e) });
    autoUpdater.downloadUpdate().then(() => { if (s.status === "downloading") patch({ status: "downloaded", percent: 100 }); }, failed);
    return state();
  }

  function install() {
    if (!autoUpdater || s.status !== "downloaded") return state();
    patch({ status: "installing" });
    // delayed so the HTTP answer reaches the window before the app quits; not silent, so the NSIS stages show
    setTimeout(() => {
      try { autoUpdater.quitAndInstall(false, true); } catch (e) { patch({ status: "error", error: message(e) }); }
    }, 500);
    return state();
  }

  return { state, check, download, install };
}

module.exports = { createUpdater };
