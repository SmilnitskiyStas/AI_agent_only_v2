## Rule: start protocol

At the first message of every session, branch or worktree (and after `/clear`) — without waiting to be told:

1. Read `.ai/memory/activeContext.md` (if filled in), the project section of `CLAUDE.md` / `AGENTS.md`, and the docs they point to for the area you will touch.
2. Classify the task. Tiny (one file, ~10 lines, no contract / security / data impact) → just do it. Anything else → steps 3–4.
3. Do not implement non-trivial work in the main session. Unclear scope → `task-intake` / `project-researcher` first; then hand the work to the named roster agent (`.claude/agents`, `.codex/agents`) — the main session only coordinates. Subagents do not spawn subagents.
4. Before reporting done, run `qa-engineer`, and `review-orchestrator` for risky changes.
5. Pick the cheapest model/effort that works (rule `model-budget`); do not ask the user whether to use agents — this is the default.
