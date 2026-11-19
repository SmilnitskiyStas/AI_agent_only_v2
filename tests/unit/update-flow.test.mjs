import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { nextVersion, promoteChangelog } from "../../scripts/release.mjs";
import { changelogBetween } from "../../scripts/update-agent-system.mjs";
import { cacheIsStale, parseLatestTag, compareSemver, refreshNow } from "../../hooks/scripts/lib/update-check.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
const esc = (s) => s.replace(/\./g, "\\.");
const tmp = (p = "upd-") => mkdtempSync(join(tmpdir(), p));
const git = (cwd, ...a) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd, stdio: "pipe" }).toString();
const node = (args, opts = {}) => spawnSync(process.execPath, args, { encoding: "utf8", ...opts });

// a local "remote" with release tags — git ls-remote works on a plain path
function remoteWithTags(tags) {
  const d = tmp("remote-");
  git(d, "init", "-q");
  writeFileSync(join(d, "f"), "x");
  git(d, "add", "-A");
  git(d, "commit", "-q", "-m", "init");
  for (const t of tags) git(d, "tag", t);
  return d;
}

test("semver: highest tag wins numerically, not lexically; non-release tags are ignored", () => {
  const out = ["refs/tags/v2.9.0", "refs/tags/v2.10.0", "refs/tags/v2.2.1", "refs/tags/nightly", "refs/tags/v3.0.0-rc1"].map((t) => `abc\t${t}`).join("\n");
  assert.equal(parseLatestTag(out), "2.10.0");
  assert.ok(compareSemver("2.10.0", "2.9.9") > 0);
  assert.equal(parseLatestTag(""), null);
});

test("release helpers: bump kinds, promote Unreleased, refuse empty/missing", () => {
  assert.equal(nextVersion("2.1.9", "patch"), "2.1.10");
  assert.equal(nextVersion("2.1.9", "minor"), "2.2.0");
  assert.equal(nextVersion("2.1.9", "major"), "3.0.0");
  assert.throws(() => nextVersion("2.1.9", "huge"));
  const cl = "# Changelog\n\n## Unreleased\n\n- new thing\n\n## 2.1.0\n\n- old\n";
  const r = promoteChangelog(cl, "2.2.0");
  assert.match(r.text, /## 2\.2\.0\n\n- new thing\n\n## 2\.1\.0/);
  assert.equal(r.notes, "- new thing");
  assert.throws(() => promoteChangelog("## 2.1.0\n- old\n", "2.2.0"), /no "## Unreleased"/);
  assert.throws(() => promoteChangelog("## Unreleased\n\n## 2.1.0\n- old\n", "2.2.0"), /empty/);
});

test("changelogBetween returns only the releases after the installed one, newest first", () => {
  const cl = "# C\n\n## Unreleased\n- wip\n\n## 2.2.0\n- b\n\n## 2.1.0\n- a\n\n## 2.0.0\n- z\n";
  const s = changelogBetween(cl, "2.0.0", "2.2.0");
  assert.ok(s.indexOf("## 2.2.0") < s.indexOf("## 2.1.0"));
  assert.doesNotMatch(s, /2\.0\.0|wip/);
  assert.equal(changelogBetween(cl, "2.2.0", "2.2.0"), "");
});

test("update-check: refresh reads the remote tags into the cache; staleness follows the TTL and the repo", () => {
  const remote = remoteWithTags(["v2.1.0", "v2.10.0", "v2.2.1"]);
  const d = tmp();
  assert.equal(refreshNow(d, remote), "2.10.0");
  const c = JSON.parse(readFileSync(join(d, ".ai/state/update-check.json"), "utf8"));
  assert.equal(c.latest, "2.10.0");
  assert.equal(cacheIsStale(d, remote), false);
  assert.equal(cacheIsStale(d, remote, Date.now() + 25 * 3600e3), true);
  assert.equal(cacheIsStale(d, "https://elsewhere/x.git"), true, "a different repo invalidates the cache");
  // offline: the attempt is recorded, the last known latest is kept
  assert.equal(refreshNow(d, join(d, "no-such-remote")), "2.10.0");
  for (const x of [remote, d]) rmSync(x, { recursive: true, force: true });
});

test("session-context shows the update notice from a fresh cache, only when newer, and respects the off switch", () => {
  const remote = remoteWithTags(["v9.0.0"]);
  const d = tmp();
  mkdirSync(join(d, ".claude"), { recursive: true });
  writeFileSync(join(d, ".claude/agent-system.json"), JSON.stringify({ agent_system: "2.1.0", runtime: "claude" }));
  refreshNow(d, remote);
  const run = (env = {}) =>
    node([join(ROOT, "hooks/scripts/session-context.mjs")], {
      input: JSON.stringify({ cwd: d }),
      env: { ...process.env, AGENT_SYSTEM_UPDATE_URL: remote, AGENT_SYSTEM_UPDATE_CHECK: "on", ...env },
    });
  assert.equal(JSON.parse(run().stdout).systemMessage, "agent-system v2.1.0 · update 9.0.0 available → /update-agents");
  assert.equal(JSON.parse(run({ AGENT_SYSTEM_UPDATE_CHECK: "off" }).stdout).systemMessage, "agent-system v2.1.0");
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/hooks.config.yaml"), "update_check: off\n");
  assert.equal(JSON.parse(run({ AGENT_SYSTEM_UPDATE_CHECK: "" }).stdout).systemMessage, "agent-system v2.1.0", "config off switch");
  rmSync(join(d, ".ai/hooks.config.yaml"));
  writeFileSync(join(d, ".claude/agent-system.json"), JSON.stringify({ agent_system: "9.0.0", runtime: "claude" }));
  assert.equal(JSON.parse(run().stdout).systemMessage, "agent-system v9.0.0", "up to date → no notice");
  rmSync(d, { recursive: true, force: true });
  rmSync(remote, { recursive: true, force: true });
});

function vendoredProject({ installed = "2.0.0" } = {}) {
  const d = tmp("proj-");
  mkdirSync(join(d, ".ai"), { recursive: true });
  writeFileSync(join(d, ".ai/keep.md"), "mine\n");
  writeFileSync(join(d, "CLAUDE.md"), "# project rules\n");
  assert.equal(node([join(ROOT, "scripts/vendor-into.mjs"), d]).status, 0);
  assert.equal(node([join(d, ".agent-system/scripts/sync-agents.mjs"), "--project", d]).status, 0);
  // simulate an older install: lower version where it is recorded, and a project without session-context wired
  writeFileSync(join(d, ".agent-system/VERSION"), `${installed}\n`);
  writeFileSync(join(d, ".claude/agent-system.json"), JSON.stringify({ agent_system: installed, runtime: "claude" }, null, 2) + "\n");
  const f = join(d, ".claude/settings.hooks.json");
  const frag = JSON.parse(readFileSync(f, "utf8"));
  frag.hooks.SessionStart = frag.hooks.SessionStart.filter((e) => !e.hooks.some((h) => h.command.includes("session-context")));
  writeFileSync(f, JSON.stringify(frag, null, 2) + "\n");
  git(d, "init", "-q");
  git(d, "add", "-A");
  git(d, "commit", "-q", "-m", "baseline");
  return d;
}
const update = (d, ...a) => node([join(d, ".agent-system/scripts/update-agent-system.mjs"), "--project", d, "--source", ROOT, ...a]);

test("update-agents previews by default (changelog, no writes) and refuses outside a vendoring project", () => {
  const d = vendoredProject();
  const r = update(d);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`installed 2\\.0\\.0, source ${esc(VERSION)}`));
  assert.match(r.stdout, /What's new/);
  assert.match(r.stdout, /Preview only/);
  assert.equal(readFileSync(join(d, ".agent-system/VERSION"), "utf8").trim(), "2.0.0", "preview must not write");
  assert.equal(git(d, "status", "--porcelain").trim(), "");
  // in the library checkout itself the script refuses
  const lib = node([join(ROOT, "scripts/update-agent-system.mjs"), "--project", d, "--source", ROOT]);
  assert.notEqual(lib.status, 0);
  assert.match(lib.stderr, /vendors the library/);
  rmSync(d, { recursive: true, force: true });
});

test("--apply updates generated files only, validates, reports new hooks, commits nothing", () => {
  const d = vendoredProject();
  const r = update(d, "--apply");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /updated 2\.0\.0 → /);
  assert.match(r.stdout, /New hook\(s\).*session-context/);
  assert.equal(readFileSync(join(d, ".agent-system/VERSION"), "utf8").trim(), VERSION);
  assert.equal(JSON.parse(readFileSync(join(d, ".claude/agent-system.json"), "utf8")).agent_system, VERSION);
  assert.equal(readFileSync(join(d, ".ai/keep.md"), "utf8"), "mine\n");
  assert.equal(readFileSync(join(d, "CLAUDE.md"), "utf8"), "# project rules\n");
  assert.equal(git(d, "log", "--oneline").trim().split("\n").length, 1, "no commit made");
  // a second run is a no-op
  assert.match(update(d, "--apply").stdout, /up to date/);
  rmSync(d, { recursive: true, force: true });
});

test("--apply refuses when generated files carry uncommitted edits (and --force overrides)", () => {
  const d = vendoredProject();
  writeFileSync(join(d, ".claude/agents/backend-developer.md"), "hand edit\n");
  const r = update(d, "--apply");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /uncommitted changes/);
  assert.equal(readFileSync(join(d, ".agent-system/VERSION"), "utf8").trim(), "2.0.0");
  assert.equal(update(d, "--apply", "--force").status, 0);
  rmSync(d, { recursive: true, force: true });
});

test("update-agents skill is user-only, previews by default, and stays out of plugins", () => {
  const skill = readFileSync(join(ROOT, "skills/workflow/update-agents/SKILL.md"), "utf8");
  assert.match(skill, /disable-model-invocation: true/);
  assert.doesNotMatch(skill, /^model:/m);
  assert.match(skill, /allowed-tools: Bash\(node \.agent-system\/scripts\/update-agent-system\.mjs \*\)/);
  const out = tmp("plug-");
  assert.equal(node([join(ROOT, "scripts/build-plugin.mjs"), "--out", join(out, "p")]).status, 0);
  assert.ok(!existsSync(join(out, "p/skills/update-agents")));
  assert.ok(existsSync(join(out, "p/skills/agent-stats")));
  rmSync(out, { recursive: true, force: true });
});
