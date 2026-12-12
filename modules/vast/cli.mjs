#!/usr/bin/env node
// Vast.ai for agents. There is deliberately no command that starts a paid instance: `request` only
// records what is wanted, and the user approves it in the Agent System app.
//
//   node scripts/vast.mjs status | offers [--disk 20] [--min-vram 24] [--max-traffic-cost $/GB] [--min-down Mbps] | instances | requests
//   node scripts/vast.mjs request --offer <id> [--image <name:tag>] [--disk 20] [--reason "..."]
//   node scripts/vast.mjs render --instance <id> --blend <scene.blend> --frames 1..24 --out <empty dir> [--keep] [--resume] [--chunk 100]
//   node scripts/vast.mjs ollama-up --instance <id> [--model qwen3.8:27b | hf.co/<owner>/<repo>:Q4_K_M] [--port 11435] [--context 32768] [--keep]
//   node scripts/vast.mjs ollama-down [--instance <id>] | tunnel
//   node scripts/vast.mjs destroy <instance-id> | destroy-all
import * as V from "./lib/vast.mjs";
import { renderBlender } from "./lib/render.mjs";
import { ollamaUp, ollamaDown, tunnelStatus } from "./lib/ollama.mjs";

const [cmd, ...args] = process.argv.slice(2);
const opt = (n) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);

const commands = {
  status: () => V.status(),
  offers: async () => (await V.searchOffers({ disk: Number(opt("disk") || 20), minGpuRamGb: opt("min-vram"), maxTrafficCostPerGb: opt("max-traffic-cost"), minDownMbps: opt("min-down") })).slice(0, 20),
  instances: () => V.listInstances(),
  requests: () => V.listRequests(),
  request: async () => ({ ...(await V.createRequest({ offer: opt("offer"), image: opt("image"), disk: opt("disk") || 20, reason: opt("reason") })), next: "Waiting: the user approves it in the Agent System app (Vast.ai)." }),
  render: () => renderBlender({ instance: opt("instance"), blend: opt("blend"), frames: opt("frames"), out: opt("out"), keep: args.includes("--keep"), resume: args.includes("--resume"), chunk: opt("chunk") || 100, log: (m) => console.error(m) }),
  "ollama-up": () => ollamaUp({ instance: opt("instance"), model: opt("model"), port: opt("port"), context: opt("context") || undefined, keepOnError: args.includes("--keep"), log: (m) => console.error(m) }),
  "ollama-down": () => ollamaDown({ instance: opt("instance") }),
  tunnel: () => tunnelStatus() || { open: false },
  destroy: () => V.destroyInstance(args[0]),
  "destroy-all": () => V.destroyAll(),
};

if (!Object.hasOwn(commands, cmd)) {
  console.error("usage: vast.mjs status|offers|instances|requests|request|render|ollama-up|ollama-down|tunnel|destroy <id>|destroy-all");
  process.exit(2);
}
try {
  const result = await commands[cmd]();
  console.log(JSON.stringify(result, null, 2));
  if (result?.failed?.length) process.exitCode = 1;
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
}
