## Rule: start protocol

At the first message of every session, branch or worktree (and after `/clear`) — without waiting to be told:

1. Read `.ai/lessons.md` (mistakes not to repeat), `.ai/memory/activeContext.md` (if filled in), the project section of `CLAUDE.md` / `AGENTS.md`, and the docs they point to for the area you will touch.
2. Classify the task. Tiny (one file, ~10 lines, no contract / security / data impact) → just do it. Anything else → steps 3–4.
3. Do not implement non-trivial work in the main session. Unclear scope → `task-intake` / `project-researcher` first; then hand the work to the named roster agent (`.claude/agents`, `.codex/agents`) — the main session only coordinates. Never use a catch-all (`general-purpose`, `claude`) where a roster agent fits: it costs far more. Subagents do not spawn subagents.
4. Before reporting done, run `qa-engineer`, and `review-orchestrator` for risky changes.
5. Pick the cheapest model/effort that works (rule `model-budget`); do not ask the user whether to use agents — this is the default.
6. Learn from mistakes: when the user points out an error, or a command/tool fails and you then fix it, append ONE line to `.ai/lessons.md` before moving on: `- <symptom> → <rule that prevents it>`. No duplicates, ≤30 lines; a repeated mistake → sharpen its line and move it first.
7. Non-trivial task and no `.ai/plugins.md` → skill `recommend-plugins`: ask the user once which plugins to install; never install without a yes.
