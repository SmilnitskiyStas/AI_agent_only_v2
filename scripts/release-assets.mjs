#!/usr/bin/env node
// Build the desktop installer and attach it to the GitHub release of the current library version.
// The installed app reads <repo>/releases/latest/download/latest.yml, so EVERY release marked "latest"
// must carry the installer, its .blockmap and latest.yml — otherwise updates silently stop.
//
//   node scripts/release-assets.mjs              after release.mjs: build, create/update release v<VERSION>, upload
//   node scripts/release-assets.mjs --dry-run    show what would happen; builds and uploads nothing
//   node scripts/release-assets.mjs --no-upload  build and verify only (no tag/clean-tree checks)
//   options: --repo owner/name, --keep (keep the temporary build folder)
//
// Needs `npm install` done in app/ and `gh auth login`. Release notes shown by the app ("Що нового")
// are the section of app/CHANGELOG.md for the version in app/package.json.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { p } from "./lib/core.mjs";
import { libraryInfo } from "./lib/version.mjs";

const REPO = "SmilnitskiyStas/AI_agent_only_v2"; // must match build.publish.url in app/package.json

// Body of the "## <version> ..." section of a changelog; throws when it is missing or empty.
export function notesFor(text, version) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const i = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (i === -1) throw new Error(`the changelog has no "## ${version}" section`);
  let end = lines.findIndex((l, k) => k > i && l.startsWith("## "));
  if (end === -1) end = lines.length;
  const notes = lines.slice(i + 1, end).join("\n").trim();
  if (!notes) throw new Error(`the "## ${version}" section of the changelog is empty`);
  return notes;
}

function main() {
  const argv = process.argv.slice(2);
  const has = (f) => argv.includes(f);
  const repo = has("--repo") ? argv[argv.indexOf("--repo") + 1] : REPO;
  const upload = !has("--no-upload");
  const fail = (m) => { throw new Error(m); };
  const git = (...a) => execFileSync("git", a, { cwd: p("."), stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  const run = (cmd, args, cwd = p(".")) => {
    const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
    if (r.status !== 0) fail(`${[cmd, ...args].join(" ")} failed`);
  };

  const appDir = p("app");
  const appVersion = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).version;
  const tag = `v${libraryInfo().version}`;
  const appNotes = notesFor(readFileSync(join(appDir, "CHANGELOG.md"), "utf8"), appVersion);
  const names = [`Agent-System-Setup-${appVersion}.exe`, `Agent-System-Setup-${appVersion}.exe.blockmap`, "latest.yml"];
  console.log(`shell ${appVersion} → release ${tag} of ${repo}\nassets: ${names.join(", ")}\n\n${appNotes}\n`);

  if (upload) {
    if (git("status", "--porcelain")) fail("working tree is not clean");
    if (!git("tag", "--list", tag)) fail(`tag ${tag} does not exist — run scripts/release.mjs first`);
    if (git("rev-parse", "HEAD") !== git("rev-parse", `${tag}^{commit}`)) fail(`HEAD is not ${tag}; the installer must be built from the released commit`);
  }
  if (has("--dry-run")) return console.log("dry run — nothing built or uploaded.");

  const out = mkdtempSync(join(tmpdir(), "agent-system-dist-"));
  try {
    const notesFile = join(out, "release-notes.md");
    writeFileSync(notesFile, `${appNotes}\n`);
    run(process.execPath, [join(appDir, "prebuild.js")]); // no --local: no developer path in the installer
    run(process.execPath, [join(appDir, "node_modules", "electron-builder", "cli.js"), "--win", "nsis", "--publish", "never",
      `-c.directories.output=${out}`, `-c.releaseInfo.releaseNotesFile=${notesFile}`], appDir);

    const files = names.map((n) => join(out, n));
    for (const f of files) if (!existsSync(f)) fail(`the build did not produce ${f}`);
    // privacy guard: nothing from this machine inside the shipped application files
    const asar = readFileSync(join(out, "win-unpacked", "resources", "app.asar"));
    for (const s of [homedir(), p(".")].flatMap((d) => [d, d.replaceAll("\\", "\\\\"), d.replaceAll("\\", "/")])) {
      if (asar.includes(s)) fail(`app.asar contains the local path "${s}" — not publishing`);
    }
    console.log("✓ installer, blockmap and latest.yml built; no local path in app.asar");
    if (!upload) return console.log("not uploaded (--no-upload).");

    const exists = spawnSync("gh", ["release", "view", tag, "-R", repo], { stdio: "ignore" }).status === 0;
    if (exists) {
      run("gh", ["release", "upload", tag, ...files, "-R", repo, "--clobber"]);
      run("gh", ["release", "edit", tag, "-R", repo, "--draft=false", "--prerelease=false", "--latest"]);
    } else {
      const libNotes = join(out, "library-notes.md");
      writeFileSync(libNotes, `${notesFor(readFileSync(p("CHANGELOG.md"), "utf8"), tag.slice(1))}\n`);
      // gh publishes the release only after all assets are uploaded
      run("gh", ["release", "create", tag, ...files, "-R", repo, "--verify-tag", "--latest", "--title", tag, "--notes-file", libNotes]);
    }
    console.log(`✓ ${tag} is the latest release of ${repo} and carries the update files`);
  } finally {
    if (has("--keep")) console.log(`build folder kept: ${out}`);
    else rmSync(out, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`✗ ${e.message}`); process.exitCode = 1; }
}
