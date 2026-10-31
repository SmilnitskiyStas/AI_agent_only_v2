import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(import.meta.dirname, "..", "..", "scripts", "integrate-worktrees.mjs");
const sh = (cwd, ...args) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const tool = (repo, ...args) => spawnSync(process.execPath, [SCRIPT, ...args, "--repo", repo], { encoding: "utf8" });

function fixture() {
  const repo = mkdtempSync(join(tmpdir(), "integ-"));
  sh(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "shared.txt"), "base\n");
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", "base");
  return repo;
}
function branchWithFile(repo, name, file, content, from = "main") {
  sh(repo, "checkout", "-q", "-b", name, from);
  writeFileSync(join(repo, file), content);
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", `add ${file}`);
  sh(repo, "checkout", "-q", "main");
}

test("plan: clean branches pass; stale base and overlap are reported", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "a.txt", "a");
  branchWithFile(repo, "worktree-b", "b.txt", "b");
  let r = tool(repo, "plan", "--base", "main");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // main moves on; a new branch forked from the OLD main is stale
  sh(repo, "checkout", "-q", "-b", "stale", "main~0");
  sh(repo, "checkout", "-q", "main");
  writeFileSync(join(repo, "m.txt"), "m");
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", "main moves");
  r = tool(repo, "plan", "--base", "main", "--branches", "worktree-a");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /STALE_BASE/);
  rmSync(repo, { recursive: true, force: true });
});

test("plan: overlapping files flagged", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "same.txt", "1");
  branchWithFile(repo, "worktree-b", "same.txt", "2");
  const r = tool(repo, "plan", "--base", "main");
  assert.match(r.stdout, /overlap worktree-a <-> worktree-b: same\.txt/);
  rmSync(repo, { recursive: true, force: true });
});

test("merge: integrates into integrate/*, leaves main untouched", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "a.txt", "a");
  branchWithFile(repo, "worktree-b", "b.txt", "b");
  const mainBefore = sh(repo, "rev-parse", "main");
  const r = tool(repo, "merge", "--base", "main", "--into", "integrate/x", "--branches", "worktree-a,worktree-b");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(sh(repo, "rev-parse", "main"), mainBefore, "main must not move");
  assert.ok(existsSync(join(repo, "a.txt")) && existsSync(join(repo, "b.txt")));
  assert.equal(sh(repo, "rev-parse", "--abbrev-ref", "HEAD"), "integrate/x");
  rmSync(repo, { recursive: true, force: true });
});

test("merge: refuses protected/base targets and non-integrate names", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "a.txt", "a");
  for (const into of ["main", "master", "feature/x"]) {
    const r = tool(repo, "merge", "--base", "main", "--into", into, "--branches", "worktree-a");
    assert.equal(r.status, 2, into);
  }
  rmSync(repo, { recursive: true, force: true });
});

test("merge: conflict stops, aborts cleanly and names the files", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "shared.txt", "from a\n");
  branchWithFile(repo, "worktree-b", "shared.txt", "from b\n");
  const r = tool(repo, "merge", "--base", "main", "--into", "integrate/c", "--branches", "worktree-a,worktree-b");
  assert.equal(r.status, 3);
  assert.match(r.stdout, /CONFLICT merging worktree-b.*shared\.txt/);
  assert.match(r.stdout, /merged so far: worktree-a/);
  assert.equal(sh(repo, "status", "--porcelain"), "", "no half-merged state left");
  rmSync(repo, { recursive: true, force: true });
});

test("merge: a failing --test rolls the integration branch back", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "ok.txt", "a");
  branchWithFile(repo, "worktree-b", "bad.txt", "b");
  const cmd = `node -e "process.exit(require('fs').existsSync('bad.txt')?1:0)"`;
  const r = tool(repo, "merge", "--base", "main", "--into", "integrate/t", "--branches", "worktree-a,worktree-b", "--test", cmd);
  assert.equal(r.status, 3);
  assert.match(r.stdout, /TESTS FAILED after merging worktree-b/);
  assert.ok(existsSync(join(repo, "ok.txt")) && !existsSync(join(repo, "bad.txt")));
  rmSync(repo, { recursive: true, force: true });
});

test("merge: refuses a dirty working tree", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "a.txt", "a");
  writeFileSync(join(repo, "wip.txt"), "uncommitted");
  const r = tool(repo, "merge", "--base", "main", "--into", "integrate/d", "--branches", "worktree-a");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not clean/);
  rmSync(repo, { recursive: true, force: true });
});

test("cleanup: removes integrated branches, keeps unmerged ones", () => {
  const repo = fixture();
  branchWithFile(repo, "worktree-a", "a.txt", "a");
  branchWithFile(repo, "worktree-lone", "lone.txt", "l");
  tool(repo, "merge", "--base", "main", "--into", "integrate/e", "--branches", "worktree-a");
  const r = tool(repo, "cleanup", "--branches", "worktree-a,worktree-lone");
  assert.match(r.stdout, /removed worktree-a/);
  assert.match(r.stdout, /kept worktree-lone/);
  assert.ok(!sh(repo, "branch", "--list", "worktree-a"));
  assert.ok(sh(repo, "branch", "--list", "worktree-lone"));
  rmSync(repo, { recursive: true, force: true });
});
