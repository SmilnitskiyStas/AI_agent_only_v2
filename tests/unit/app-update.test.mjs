import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notesFor } from "../../scripts/release-assets.mjs";

const { createUpdater } = createRequire(import.meta.url)("../../app/updater.js");
const tick = () => new Promise((r) => setTimeout(r, 20));

test("app-update endpoints: token and Host protected, forwarded to host.updater, unavailable without it", async () => {
  const home = mkdtempSync(join(tmpdir(), "upd-home-"));
  process.env.AGENT_SYSTEM_HOME = home;
  const { startUi } = await import("../../scripts/ui-server.mjs");
  const calls = [];
  const reply = (name, status) => () => { calls.push(name); return { status, current: "1.3.0" }; };
  const updater = { state: reply("state", "idle"), check: async () => reply("check", "available")(), download: reply("download", "downloading"), install: reply("install", "installing") };
  let changes = 0;
  const a = await startUi({ port: 5900 + Math.floor(Math.random() * 40), open: false, host: { appVersion: "1.3.0", updater }, onChange: () => { changes++; } });
  const b = await startUi({ port: 5950 + Math.floor(Math.random() * 40), open: false });
  try {
    const call = async (u, method, path, headers = {}) => {
      const r = await fetch(`http://127.0.0.1:${new URL(u.link).port}${path}`, { method, headers: { "x-token": new URL(u.link).searchParams.get("t"), ...headers } });
      return { status: r.status, j: await r.json() };
    };
    for (const action of ["check", "download", "install"]) {
      assert.equal((await call(a, "POST", `/api/app-update/${action}`, { "x-token": "wrong" })).status, 403);
      assert.equal((await call(a, "GET", `/api/app-update/${action}`)).status, 404, "actions are POST only");
    }
    assert.deepEqual(calls, []);
    assert.equal((await call(a, "GET", "/api/app-update")).j.status, "idle");
    assert.equal((await call(a, "POST", "/api/app-update/check")).j.status, "available");
    assert.equal((await call(a, "POST", "/api/app-update/download")).j.status, "downloading");
    assert.equal((await call(a, "POST", "/api/app-update/install")).j.status, "installing");
    assert.deepEqual(calls, ["state", "check", "download", "install"]);
    await tick();
    assert.equal(changes, 0, "update actions do not trigger the library check");
    for (const [method, path] of [["GET", "/api/app-update"], ["POST", "/api/app-update/check"], ["POST", "/api/app-update/install"]]) {
      assert.equal((await call(b, method, path)).j.status, "unavailable");
    }
  } finally {
    a.server.close(); b.server.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("updater state machine: quiet 404, explicit download and install, unpackaged is unavailable", async () => {
  const off = createUpdater({ autoUpdater: null, current: "1.3.0" });
  assert.equal((await off.check({ manual: true })).status, "unavailable");
  assert.equal(off.install().status, "unavailable");

  const au = new EventEmitter();
  let result, installed = null;
  au.checkForUpdates = async () => { if (result instanceof Error) throw result; return result; };
  au.downloadUpdate = async () => { au.emit("download-progress", { percent: 50, transferred: 5, total: 10 }); };
  au.quitAndInstall = (silent, run) => { installed = [silent, run]; };
  const u = createUpdater({ autoUpdater: au, current: "1.3.0" });
  assert.deepEqual([au.autoDownload, au.autoInstallOnAppQuit], [false, false]);

  result = Object.assign(new Error("HttpError: 404"), { code: "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND" });
  let s = await u.check({ manual: true });
  assert.deepEqual([s.status, s.noInfo, s.error], ["none", true, undefined]);
  result = new Error("net::ERR_INTERNET_DISCONNECTED");
  assert.equal((await u.check({ manual: true })).status, "error");
  assert.equal(u.download().status, "error", "nothing to download");

  result = { isUpdateAvailable: true, updateInfo: { version: "1.4.0", releaseNotes: "<b>x</b>", files: [{ size: 10 }] } };
  s = await u.check();
  assert.deepEqual([s.status, s.version, s.size, s.notes], ["available", "1.4.0", 10, "<b>x</b>"]);
  result = new Error("offline");
  assert.equal((await u.check()).status, "available", "a failed background check keeps the found update");

  assert.equal(u.install().status, "available", "cannot install before downloading");
  assert.equal(u.download().status, "downloading");
  assert.equal(u.state().percent, 50);
  await tick();
  assert.equal(u.state().status, "downloaded");
  assert.equal(u.install().status, "installing");
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(installed, [false, true], "installer UI shown, app started again");
});

test("release notes come from the changelog section of the shell version", () => {
  const log = "# x\n\n## 1.3.0 (not built yet)\n\n- new\n\n## 1.2.0\n\n- old\n";
  assert.equal(notesFor(log, "1.3.0"), "- new");
  assert.equal(notesFor(log, "1.2.0"), "- old");
  assert.throws(() => notesFor(log, "1.3"));
});
