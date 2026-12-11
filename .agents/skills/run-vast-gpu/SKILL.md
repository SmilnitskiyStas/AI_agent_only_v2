---
name: run-vast-gpu
description: >-
  Work with a rented Vast.ai GPU safely - setup, offers, launch request, Blender render, destroy. Use when frames should be rendered or generated on a Vast.ai instance.
x-generated-from: skills/gpu/run-vast-gpu/SKILL.md
---

# Run a Vast.ai GPU

The command is `node .agent-system/scripts/vast.mjs` (in the agent library itself:
`node scripts/vast.mjs`). It cannot start an instance; only the user can, in the app.

## One-time setup (the user does this)
1. Agent System app → "Vast.ai (GPU)": install `vastai`.
2. Create an API key in the Vast.ai console and run `vastai set api-key <key>` in their own
   terminal. Never ask them to paste the key into chat or a file in the project.
3. Set the limits: maximum price per hour, self-destruct time, minimum GPU memory.
4. Add the "Vast.ai (GPU)" role to the project.

## Each session
1. `status`: stop if there is no key or price limit, or an instance of ours already runs.
2. Prepare everything before renting: prompts, sizes, file names, and the Docker image.
3. `offers`, pick the cheapest that fits the model's memory needs. State price per hour, the
   self-destruct time and the largest expected cost (traffic is billed on top).
4. `request --offer <id> --image <name:tag> --disk <GB> --reason "<what and how many>"`,
   then tell the user to approve it in the app and stop.
5. After approval, check `instances` until it is running. Check
   `/var/log/agsys-selfdestruct.log` on the instance and that `vastai` is available there.
6. Run the whole batch, download the results, verify count, size and that files open.
7. `destroy <instance-id>`, then `instances` to confirm it is gone.

## Rendering a Blender scene (Cycles or EEVEE)
Before renting: textures are packed (Blender: File > External Data > Pack
Resources), the file is saved by Blender 5.3, and the frame numbers are known. The user's public SSH
key must be added in the Vast.ai console. One request covers all scenes of the batch.

`request --offer <id> --disk 20 --reason "<scene, frames>"` (the image defaults to `ubuntu:22.04`;
Blender is installed on the instance). After approval:

`render --instance <id> --blend <scene.blend> --frames 1..24 --out <empty folder>`

It waits for SSH, uploads, installs Blender, renders on the GPU, downloads, checks the frame count
and destroys the instance, also on failure. Use `--keep` only to render another scene right after,
and destroy it yourself. Report `device`, `secondsPerFrame` and `approxCost`.

Frames come back every 100 (`--chunk`). If the deadline or an error stops the job, request a new
instance and repeat with `--resume`: only missing frames are rendered. Before a long job, render a
short range first, and estimate the time from `secondsPerFrame` against the self-destruct limit.

For a comparison, time one frame locally: `blender -b scene.blend -f 1`.

EEVEE needs the instance's graphics driver; the script stops if the frames are not drawn by the
NVIDIA card. Godot is not supported on the instance; render it locally.

## Running an Ollama model (e.g. qwen3.8:27b)
Needs a 24 GB card: `offers --min-vram 24 --max-traffic-cost 0.01 --min-down 300` (traffic $/GB and speed; 18 GB of download can cost from cents to about $1 depending on the host; offers show `trafficCostPerGb` and `downMbps`), `request --offer <id> --disk 50 --reason "ollama qwen3.8:27b"`; the user approves.
Then `ollama-up --instance <id> [--model qwen3.8:27b | hf.co/<owner>/<repo>:Q4_K_M]`: installs Ollama, pulls the model
(about 18 GB, paid time), checks it runs on the GPU, opens a tunnel to `127.0.0.1:11435`. It destroys the instance if it
fails. Tell the user how to use it (`$env:OLLAMA_HOST="127.0.0.1:11435"; ollama run <model>`) and the deadline. When the
user is done: `ollama-down`. Public models only; never ask for a Hugging Face token in chat.

## Rules
- `stop` is not enough: a stopped instance still bills its disk. Always destroy.
- Every instance destroys itself at the deadline and its data is lost: download as you go.
- If anything fails, destroy first, then investigate.
- If the instance cannot be destroyed or listed, tell the user at once to check the Vast.ai console.
- Report what was not verified. Which model and image to use is a decision for the user.
