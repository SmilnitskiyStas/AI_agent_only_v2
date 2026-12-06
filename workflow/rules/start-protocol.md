## Rule: start protocol

At the first message of every session, branch or worktree (and after `/clear`) — without waiting to be told:

1. Read `.ai/lessons.md` (if present: mistakes already made in this project — do not repeat them), `.ai/memory/activeContext.md` (if filled in), the project section of `CLAUDE.md` / `AGENTS.md`, and the docs they point to for the area you will touch.
2. Classify the task. Tiny (one file, ~10 lines, no contract / security / data impact) → just do it. Anything else → steps 3–4.
3. Do not implement non-trivial work in the main session. Unclear scope → `task-intake` / `project-researcher` first; then hand the work to the named roster agent (`.claude/agents`, `.codex/agents`) — the main session only coordinates. Subagents do not spawn subagents.
4. Before reporting done, run `qa-engineer`, and `review-orchestrator` for risky changes.
5. Pick the cheapest model/effort that works (rule `model-budget`); do not ask the user whether to use agents — this is the default.
6. Learn from mistakes: when the user points out an error, or a command/tool fails and you then fix it, append ONE line to `.ai/lessons.md` before moving on: `- <symptom> → <rule that prevents it>` (e.g. `- ran a script from a temp/scratchpad folder, it vanished → keep helper scripts in the repo under scripts/`). Check the file first, merge duplicates, keep it under ~30 lines (drop what is obsolete). If a lesson is already there and you repeated it, rewrite it sharper and put it first.
