// SSH to an instance of ours. Shared by the Blender render and the Ollama start.
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as V from "./vast.mjs";

// `envName` lets tests replace ssh/scp with a fake script
export const run = (envName, cmd, args, { cwd, timeout }) => new Promise((ok) => {
  const fake = process.env[envName];
  const [bin, argv] = fake ? [process.execPath, [fake, ...args]] : [cmd, args];
  execFile(bin, argv, { cwd, timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
    (err, stdout, stderr) => ok({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") }));
});

export const tail = (r) => `${r.out}\n${r.err}`.trim().split("\n").slice(-8).join("\n");

// The instance must be ours and not past its deadline. Returns helpers bound to it.
export async function connect(instance, { connectMinutes = 10, retrySeconds = 10, log = () => {} } = {}) {
  const target = (await V.listInstances()).find((i) => i.id === Number(instance));
  if (!target?.ours) throw new Error("instance: це не наш інстанс (дивіться команду instances)");
  const left = () => (target.deadline - Math.floor(Date.now() / 1000)) * 1000;
  if (left() <= 0) throw new Error("Термін інстансу минув");
  const url = new URL(await V.sshUrl(target.id));
  const knownHosts = join(homedir(), ".ssh", `agsys-known-hosts-${target.id}`);
  mkdirSync(join(homedir(), ".ssh"), { recursive: true });
  const common = ["-o", "StrictHostKeyChecking=accept-new", "-o", `UserKnownHostsFile="${knownHosts}"`, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15"];
  const host = `${url.username || "root"}@${url.hostname}`;
  const ssh = (command) => run("AGENT_SYSTEM_SSH", "ssh", [...common, "-p", url.port, host, command], { timeout: Math.max(left(), 1000) });
  const scp = (args, cwd) => run("AGENT_SYSTEM_SCP", "scp", [...common, "-P", url.port, ...args], { cwd, timeout: Math.max(left(), 1000) });
  const must = async (what, promise) => { const r = await promise; if (!r.ok) throw new Error(`${what}:\n${tail(r)}`); return r; };
  // ssh arguments for a long-lived process (a tunnel); the caller spawns it
  const sshArgs = (extra) => [...common, "-p", url.port, ...extra, host];

  async function waitForSsh() {
    log("чекаю на SSH…");
    const until = Date.now() + Math.min(connectMinutes * 60000, left());
    for (;;) {
      const r = await ssh("mkdir -p /root/job/out");
      if (r.ok) return;
      if (Date.now() >= until) throw new Error(`SSH недоступний (чи додано ваш SSH-ключ у Vast.ai?):\n${tail(r)}`);
      await new Promise((ok) => setTimeout(ok, retrySeconds * 1000));
    }
  }
  return { target, left, host, ssh, scp, must, sshArgs, waitForSsh };
}
