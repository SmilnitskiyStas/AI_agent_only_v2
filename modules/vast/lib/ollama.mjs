// Run an Ollama model on a rented instance and reach it from this PC through an SSH tunnel.
// Same rules as the render: only an instance of ours that the user already approved; the instance still
// destroys itself at its deadline; `ollamaDown` closes the tunnel and destroys it.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import * as V from "./vast.mjs";
import { connect } from "./ssh.mjs";

export const OLLAMA_VERSION = "0.40.21"; // qwen3.8 needs >= 0.32.12
export const DEFAULT_MODEL = "qwen3.8:27b";
export const DEFAULT_PORT = 11435; // not 11434: a local Ollama usually owns that one
const CONTEXT = 32768; // the model's default 256K context does not fit a 24 GB card; `--context` changes it

// registry name (qwen3.8:27b, owner/name:tag) or a Hugging Face GGUF (hf.co/owner/repo:Q4_K_M)
const MODEL = /^(hf\.co\/[\w.-]+\/[\w.-]+(:[\w.-]+)?|[a-z0-9][\w.-]*(\/[\w.-]+)?:[\w.-]+)$/i;

export function checkModel(model) {
  if (!MODEL.test(String(model || ""))) throw new Error("model: назва Ollama (qwen3.8:27b) або hf.co/<автор>/<репозиторій>:<квант>");
  return String(model);
}

export const setupScript = (model, context = CONTEXT) => `set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
mkdir -p /root/job
if ! command -v ollama >/dev/null 2>&1; then
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq curl ca-certificates zstd >/dev/null
  curl -fsSL https://ollama.com/install.sh | OLLAMA_VERSION=${OLLAMA_VERSION} sh
fi
command -v nvidia-smi >/dev/null 2>&1 || { echo "agsys: nvidia-smi not found"; exit 3; }
if ! curl -fsS http://127.0.0.1:11434/api/version >/dev/null 2>&1; then
  OLLAMA_HOST=127.0.0.1:11434 OLLAMA_CONTEXT_LENGTH=${Number(context)} OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 \\
    nohup ollama serve >/var/log/ollama.log 2>&1 &
fi
for i in $(seq 1 60); do curl -fsS http://127.0.0.1:11434/api/version >/dev/null 2>&1 && break; sleep 2; done
curl -fsS http://127.0.0.1:11434/api/version >/dev/null
ollama pull ${model}
# a short generation loads the model; a silent CPU run would burn paid hours, so stop if it is not on the GPU
curl -fsS http://127.0.0.1:11434/api/generate -d '{"model":"${model}","prompt":"Say OK.","stream":false,"options":{"num_predict":8}}' >/dev/null
proc="$(ollama ps | tail -n +2 | head -n 1)"
echo "agsys: ollama ps: $proc"
case "$proc" in *GPU*) ;; *) echo "agsys: model is not on the GPU, stopping"; exit 4;; esac
case "$proc" in *CPU*) echo "agsys: model is partly on the CPU, stopping"; exit 4;; esac
`;

// --- tunnel ---

const stateFile = () => join(process.env.AGENT_SYSTEM_HOME || join(homedir(), ".agent-system"), "vast", "tunnel.json");
const readState = () => { try { return JSON.parse(readFileSync(stateFile(), "utf8")); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export const tunnelStatus = () => { const t = readState(); return t && alive(t.pid) ? t : null; };

export function closeTunnel() {
  const t = readState();
  if (t && alive(t.pid)) { try { process.kill(t.pid); } catch { /* already gone */ } }
  if (existsSync(stateFile())) unlinkSync(stateFile());
  return !!t;
}

function openTunnel(conn, instance, port) {
  closeTunnel();
  const args = conn.sshArgs(["-N", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=15", "-L", `127.0.0.1:${port}:127.0.0.1:11434`]);
  const fake = process.env.AGENT_SYSTEM_SSH; // tests
  const child = fake ? spawn(process.execPath, [fake, ...args], { detached: true, stdio: "ignore", windowsHide: true })
    : spawn("ssh", args, { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  mkdirSync(join(stateFile(), ".."), { recursive: true });
  writeFileSync(stateFile(), JSON.stringify({ pid: child.pid, port, instance: Number(instance) }));
  return child.pid;
}

// --- start / stop ---

export async function ollamaUp({ instance, model = DEFAULT_MODEL, port = DEFAULT_PORT, context = CONTEXT, keepOnError = false, connectMinutes = 10, retrySeconds = 10, log = () => {} }) {
  const name = checkModel(model);
  const localPort = Number(port);
  if (!Number.isInteger(localPort) || localPort < 1024 || localPort > 65535) throw new Error("port: від 1024 до 65535");
  const ctx = Number(context);
  if (!Number.isInteger(ctx) || ctx < 2048 || ctx > 262144) throw new Error("context: від 2048 до 262144 токенів");
  const started = Date.now();
  const conn = await connect(instance, { connectMinutes, retrySeconds, log });
  const job = mkdtempSync(join(tmpdir(), "agsys-ollama-"));
  let failure;
  try {
    await conn.waitForSsh();
    log(`ставлю Ollama ${OLLAMA_VERSION} і качаю ${name} (кілька хвилин, оплачується)…`);
    writeFileSync(join(job, "setup.sh"), setupScript(name, ctx));
    await conn.must("передача файлів", conn.scp(["setup.sh", `${conn.host}:/root/job/`], job));
    const r = await conn.must("запуск Ollama", conn.ssh("bash /root/job/setup.sh"));
    const processor = /agsys: ollama ps: (.*)/.exec(r.out)?.[1]?.trim() || null;
    openTunnel(conn, instance, localPort);
    const seconds = Math.round((Date.now() - started) / 1000);
    return {
      instance: conn.target.id, model: name, context: ctx, processor, setupSeconds: seconds,
      endpoint: `http://127.0.0.1:${localPort}`, pricePerHour: conn.target.pricePerHour,
      deadline: new Date(conn.target.deadline * 1000).toISOString(),
      use: `$env:OLLAMA_HOST="127.0.0.1:${localPort}"; ollama run ${name}`,
      note: "Інстанс ПРАЦЮЄ і тарифікується. Зупинити: ollama-down. Сам знищиться на дедлайні.",
    };
  } catch (e) {
    failure = e;
  } finally {
    rmSync(job, { recursive: true, force: true });
    if (failure && !keepOnError) {
      closeTunnel();
      try { await V.destroyInstance(conn.target.id); failure = new Error(`${failure.message}\nІнстанс ${conn.target.id} знищено.`); }
      catch (e) { failure = new Error(`${failure.message}\nУВАГА: інстанс ${conn.target.id} не знищено: ${e.message}`); }
    }
  }
  throw failure;
}

export async function ollamaDown({ instance } = {}) {
  const tunnel = tunnelStatus();
  const id = instance ?? tunnel?.instance;
  const closed = closeTunnel();
  if (id == null) {
    // no tunnel record: nothing to name, so look at what is ours
    const ours = (await V.listInstances()).filter((i) => i.ours);
    if (!ours.length) return { tunnelClosed: closed, destroyed: [] };
    throw new Error(`Вкажіть --instance: наші інстанси ${ours.map((i) => i.id).join(", ")}`);
  }
  const r = await V.destroyInstance(id);
  return { tunnelClosed: closed, destroyed: [Number(id)], gone: r.gone };
}
