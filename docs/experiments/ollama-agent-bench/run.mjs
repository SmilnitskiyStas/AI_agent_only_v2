// Runs the benchmark tasks with Claude Code pointed at an Ollama endpoint.
//   node run.mjs <model> [--tasks t1-bugfix,t2-parse,t3-cli] [--port 11435] [--timeout 480]
// Each task runs in a fresh temp copy; the score is `node --test` (t3 also runs the hidden tests).
import { cpSync, mkdtempSync, readFileSync, appendFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const [model, ...rest] = process.argv.slice(2);
const opt = (n, d) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : d);
if (!model) { console.error("usage: run.mjs <model> [--tasks a,b] [--port 11435] [--timeout 480]"); process.exit(2); }
const tasks = opt("tasks", "t1-bugfix,t2-parse,t3-cli").split(",");
const port = opt("port", "11435");
const timeoutS = Number(opt("timeout", "480"));
const log = join(here, "results.jsonl");

const env = {
  ...process.env,
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
  ANTHROPIC_AUTH_TOKEN: "ollama",
  ANTHROPIC_API_KEY: "ollama",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
};

function score(dir, task) {
  const files = ["--test"];
  const hidden = join(here, "hidden", `${task.split("-")[0]}.test.mjs`); // t3-cli -> t3.test.mjs
  if (existsSync(hidden)) { cpSync(hidden, join(dir, "hidden.test.mjs")); files.push("hidden.test.mjs"); }
  else files.push("test.mjs");
  const r = spawnSync(process.execPath, files, { cwd: dir, encoding: "utf8", timeout: 60000 });
  const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, "m").exec(r.stdout)?.[1] ?? NaN);
  return { pass: n("pass"), fail: n("fail"), ok: r.status === 0 };
}

for (const task of tasks) {
  const dir = mkdtempSync(join(tmpdir(), `bench-${task}-`));
  cpSync(join(here, "tasks", task), dir, { recursive: true });
  const prompt = readFileSync(join(dir, "PROMPT.txt"), "utf8");
  const started = Date.now();
  const r = spawnSync("claude", ["-p", prompt, "--bare", "--model", model, "--output-format", "json",
    "--permission-mode", "acceptEdits", "--allowedTools", "Read", "Write", "Edit", "Glob", "Grep", "Bash(node:*)"],
  { cwd: dir, env, encoding: "utf8", timeout: timeoutS * 1000, maxBuffer: 64 * 1024 * 1024 });
  const seconds = Math.round((Date.now() - started) / 1000);
  let out = {};
  try { out = JSON.parse(r.stdout); } catch { /* timeout or crash */ }
  const rec = {
    model, task, seconds, timedOut: r.error?.code === "ETIMEDOUT", exit: r.status,
    turns: out.num_turns ?? null, isError: out.is_error ?? null,
    outputTokens: out.usage?.output_tokens ?? null, inputTokens: out.usage?.input_tokens ?? null,
    ...score(dir, task), dir, answer: String(out.result || r.stderr || "").slice(0, 300),
  };
  appendFileSync(log, JSON.stringify(rec) + "\n");
  console.log(JSON.stringify({ ...rec, answer: undefined }));
}
