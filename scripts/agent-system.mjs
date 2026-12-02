#!/usr/bin/env node
// agent-system — manage the orchestrator across projects.
//   agent-system ui [--port 4777] [--no-open]     web interface (recommended)
//   agent-system list                             registered projects, versions, status
//   agent-system scan <dir>                       find installed projects under <dir> and register them
//   agent-system add <dir>                        install into an existing project and register it
//   agent-system upgrade [<dir>...|--all] [--force]   update projects to this library's version (never commits)
//   agent-system check [--json] [--offline]       outdated projects + newer library release (used by the tray app)
//   agent-system self-update                      fast-forward the library checkout to the latest release
//   agent-system forget <dir>                     remove from the registry (files untouched)
import { resolve } from "node:path";
import * as R from "./lib/registry.mjs";
import { startUi } from "./ui-server.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const args = rest.filter((a) => !a.startsWith("--"));
const flag = (n) => rest.includes(`--${n}`);
const fail = (m) => { console.error(`✗ ${m}`); process.exit(1); };

switch (cmd) {
  case "ui": {
    const i = rest.indexOf("--port");
    await startUi({ port: i >= 0 ? Number(rest[i + 1]) : 4777, open: !flag("no-open") }).catch((e) => fail(e.code === "EADDRINUSE" ? "port is busy — use --port <n>" : e.message));
    break;
  }
  case "list": {
    const s = R.state();
    console.log(`library ${s.library.version} · registry ${s.registry}`);
    for (const p of s.projects) console.log(`${p.status.padEnd(13)} ${String(p.version || "-").padEnd(7)} ${p.path}${p.dirtyGenerated ? "  (generated files modified)" : ""}`);
    if (!s.projects.length) console.log("(empty — agent-system scan <dir> or add <dir>)");
    break;
  }
  case "scan": {
    if (!args[0]) fail("usage: agent-system scan <dir>");
    const found = R.scan(args[0]);
    for (const p of found) console.log(`${R.register(p) ? "+" : "="} ${p}`);
    if (!found.length) console.log("nothing found");
    break;
  }
  case "add": {
    if (!args[0]) fail("usage: agent-system add <dir>");
    const r = R.install(args[0]);
    console.log(r.log.join("\n"));
    process.exit(r.ok ? 0 : 1);
    break;
  }
  case "upgrade": {
    const list = flag("all") || !args.length ? R.loadRegistry().projects.map((p) => p.path) : args.map((a) => resolve(a));
    let bad = 0;
    for (const p of list) {
      const r = R.upgrade(p, { force: flag("force"), overwriteDirty: flag("force") });
      console.log(`${r.ok ? "✓" : "✗"} ${p}  ${r.from || ""}${r.to && r.to !== r.from ? ` → ${r.to}` : ""}${r.ok ? "" : `\n  ${r.log.join("\n  ")}`}`);
      if (!r.ok) bad++;
    }
    process.exit(bad ? 1 : 0);
    break;
  }
  case "check": {
    const c = R.check({ remote: !flag("offline") });
    if (flag("json")) console.log(JSON.stringify(c));
    else console.log(`library ${c.library}${c.appUpdate ? ` → ${c.latestRemote} available (agent-system self-update)` : ""} · outdated projects: ${c.outdated.length}/${c.total}${c.outdated.map((p) => `\n  ${p.name} ${p.version}`).join("")}`);
    break;
  }
  case "self-update": {
    const r = R.selfUpdate();
    console.log(r.log.join("\n"));
    process.exit(r.ok ? 0 : 1);
    break;
  }
  case "forget": {
    if (!args[0]) fail("usage: agent-system forget <dir>");
    console.log(R.forget(args[0]) ? "removed" : "not in the registry");
    break;
  }
  default:
    console.log("usage: agent-system <ui|list|scan|add|upgrade|forget> — start with: agent-system ui");
}
