// Local web UI for the project registry. Binds to 127.0.0.1 only; every API call needs a per-run token
// and a localhost Host header (blocks other sites and DNS rebinding). Nothing is committed or pushed.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawn, execFile } from "node:child_process";
import { ROOT } from "./lib/core.mjs";
import * as R from "./lib/registry.mjs";
import * as C from "./lib/custom.mjs";
import { loadModules, renderPage } from "./lib/modules.mjs";
import { libraryInfo, compareSemver } from "./lib/version.mjs";

const PAGE = join(ROOT, "ui", "index.html");
const CLI = join(ROOT, "scripts", "agent-system.mjs");
// Network/git work runs in a child process so a slow connection never freezes the server (or the Electron window).
const cli = (args) => new Promise((ok) => execFile(process.execPath, [CLI, ...args], { env: R.childEnv(), windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => ok({ code: err ? (err.code ?? 1) : 0, out: String(stdout || ""), err: String(stderr || "") })));

// onChange (optional): called after any POST action finished, so a host (the Electron tray) can refresh its status.
// host (optional): { appVersion, packaged, getAutostart(), setAutostart(on), updater: { state(), check(), download(), install() } }
// supplied by the Electron shell.
export async function startUi({ port = 4777, open = true, onChange = null, host = {} } = {}) {
  const settingsView = () => {
    const lib = libraryInfo();
    return {
      settings: R.loadSettings(),
      app: { version: host.appVersion || null, latest: R.appShellVersion(), outdated: !!host.appVersion && !!R.appShellVersion() && compareSemver(R.appShellVersion(), host.appVersion) > 0, packaged: !!host.packaged, autostart: host.getAutostart ? !!host.getAutostart() : null },
      library: { version: lib.version, commit: lib.commit, root: ROOT },
      plugins: R.pluginsInfo(),
    };
  };
  // no host.updater: development run, browser, or a shell older than 1.3.0
  const updateState = () => (host.updater ? host.updater.state() : { status: "unavailable", current: host.appVersion || null });
  const modules = await loadModules();
  const moduleRoutes = Object.assign({}, ...modules.map((m) => m.routes));
  const token = randomBytes(16).toString("hex");
  const hostOk = (h) => new RegExp(`^(127\\.0\\.0\\.1|localhost):${port}$`).test(h || "");
  const send = (res, code, body, type = "application/json; charset=utf-8") => {
    res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  const readBody = (req) => new Promise((ok) => {
    let b = "";
    req.on("data", (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch { ok({}); } });
  });
  const known = (p) => R.loadRegistry().projects.some((x) => resolve(x.path).toLowerCase() === resolve(p).toLowerCase());

  const server = createServer(async (req, res) => {
    if (!hostOk(req.headers.host)) return send(res, 403, { error: "bad host" });
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === "GET" && url.pathname === "/") {
      if (url.searchParams.get("t") !== token) return send(res, 403, "open the link printed by `agent-system ui`", "text/plain; charset=utf-8");
      return send(res, 200, renderPage(readFileSync(PAGE, "utf8"), modules).replace("__TOKEN__", token), "text/html; charset=utf-8");
    }
    if (!url.pathname.startsWith("/api/") || req.headers["x-token"] !== token) return send(res, 403, { error: "forbidden" });
    try {
      const b = req.method === "POST" ? await readBody(req) : {};
      // the shell updater reports its own changes to the tray
      if (req.method === "POST" && onChange && !url.pathname.startsWith("/api/app-update/")) res.on("finish", () => { try { onChange(); } catch { /* host callback must never break the API */ } });
      if (req.method === "GET" && url.pathname.startsWith("/api/jobs/")) {
        const job = R.getJob(decodeURIComponent(url.pathname.slice("/api/jobs/".length)));
        return job ? send(res, 200, job) : send(res, 404, { error: "unknown job" });
      }
      if (req.method === "GET" && url.pathname.startsWith("/api/custom-agents/")) {
        const agent = C.getCustom(decodeURIComponent(url.pathname.slice("/api/custom-agents/".length)));
        return agent ? send(res, 200, agent) : send(res, 404, { error: "unknown custom agent" });
      }
      const moduleRoute = moduleRoutes[`${req.method} ${url.pathname}`];
      if (moduleRoute) {
        try { return send(res, 200, await moduleRoute(b)); } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
      }
      switch (`${req.method} ${url.pathname}`) {
        case "GET /api/custom-agents": return send(res, 200, { agents: C.listCustom() });
        case "POST /api/custom-agents": {
          try { return send(res, 200, { ok: true, agent: C.saveCustom(b) }); } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
        }
        case "POST /api/custom-agents/delete": {
          try { C.deleteCustom(b.id); return send(res, 200, { ok: true }); } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
        }
        case "GET /api/state": return send(res, 200, R.state());
        case "GET /api/check": { const r = await cli(["check", "--json"]); try { return send(res, 200, JSON.parse(r.out)); } catch { return send(res, 200, { error: "check failed" }); } }
        case "POST /api/self-update": { const r = await cli(["self-update"]); return send(res, 200, { ok: r.code === 0, log: [r.out + r.err] }); }
        case "GET /api/changelog": return send(res, 200, R.changelogFor(url.searchParams.get("path")));
        case "POST /api/scan": return send(res, 200, { found: R.scan(b.dir, 3).map((p) => ({ path: p, registered: known(p) })) });
        case "POST /api/register": return send(res, 200, { added: (b.paths || []).filter((p) => R.hasInstall(p)).map((p) => (R.register(p), p)) });
        case "POST /api/forget": return send(res, 200, { ok: R.forget(b.path) });
        case "POST /api/uninstall-plan": {
          if (typeof b.path !== "string" || !known(b.path)) return send(res, 400, { error: "paths must be registered projects" });
          try { return send(res, 200, R.uninstallPlan(b.path)); } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
        }
        case "GET /api/roles": return send(res, 200, R.rolesCatalog());
        case "POST /api/install": return send(res, 200, R.install(b.path, { profile: b.profile, roles: b.roles }));
        case "POST /api/new": return send(res, 200, R.newProject(b.dir, b));
        case "POST /api/upgrade": return send(res, 200, { results: (b.paths || []).filter(known).map((p) => R.upgrade(p, { force: !!b.force })) });
        case "POST /api/commit-generated": return send(res, 200, known(b.path) ? R.commitGenerated(b.path) : { ok: false, log: ["project is not registered"] });
        case "POST /api/protocol": return send(res, 200, known(b.path) ? R.enableStartProtocol(b.path) : { ok: false, log: ["project is not registered"] });
        case "POST /api/jobs": {
          const { kind, ...params } = b;
          const reg = ["upgrade", "protocol", "commit", "roles", "uninstall", "docs"].includes(kind);
          const need = kind === "upgrade" ? (Array.isArray(params.paths) ? params.paths : [null]) : ["protocol", "commit", "roles", "uninstall", "docs"].includes(kind) ? [params.path] : [];
          if (reg && (!need.length || !need.every((p) => typeof p === "string" && p && known(p)))) return send(res, 400, { error: "paths must be registered projects" });
          try { return send(res, 200, { jobId: R.startJob(kind, params, { onDone: onChange }) }); } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
        }
        case "GET /api/app-update": return send(res, 200, updateState());
        case "POST /api/app-update/check": return send(res, 200, host.updater ? await host.updater.check({ manual: true }) : updateState());
        case "POST /api/app-update/download": return send(res, 200, host.updater ? await host.updater.download() : updateState());
        case "POST /api/app-update/install": {
          // restarting in the middle of copying files would leave a project half-updated
          if (R.hasRunningJob()) return send(res, 409, { error: "Дочекайтеся завершення поточної дії з проєктами." });
          return send(res, 200, host.updater ? await host.updater.install() : updateState());
        }
        case "GET /api/settings": return send(res, 200, settingsView());
        case "POST /api/settings": {
          try { R.saveSettings({ autoCommit: b.autoCommit }); } catch (e) { return send(res, 400, { ok: false, error: String(e.message || e) }); }
          if (b.autostart !== undefined && host.setAutostart) host.setAutostart(!!b.autostart);
          return send(res, 200, { ok: true, ...settingsView() });
        }
        default: return send(res, 404, { error: "not found" });
      }
    } catch (e) {
      return send(res, 500, { error: String(e.message || e) });
    }
  });

  return new Promise((ok, fail) => {
    server.on("error", fail);
    server.listen(port, "127.0.0.1", () => {
      // module watchdogs run while the app runs
      for (const w of modules.map((m) => m.watch).filter(Boolean)) {
        const timer = setInterval(() => { Promise.resolve().then(w.run).catch(() => { /* next tick retries */ }); }, w.everyMs);
        timer.unref();
        server.on("close", () => clearInterval(timer));
      }
      const link = `http://127.0.0.1:${port}/?t=${token}`;
      console.log(`agent-system UI: ${link}\n(Ctrl+C щоб зупинити)`);
      if (open) {
        const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", link]] : process.platform === "darwin" ? ["open", [link]] : ["xdg-open", [link]];
        try { spawn(cmd, args, { stdio: "ignore", detached: true }).unref(); } catch { /* the link is printed */ }
      }
      ok({ server, link });
    });
  });
}
