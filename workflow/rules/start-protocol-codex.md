## Rule: start protocol

Codex, economy mode (limits are shared and small). Ignore the start-protocol block in `CLAUDE.md` — it is for Claude.

1. Read `.ai/lessons.md` and `.ai/memory/activeContext.md` if present. `AGENTS.md` is already loaded; read other files only in the parts the task needs, never many files in one output.
2. Do the task yourself in this chat. Spawn a roster agent (`.codex/agents`, never a generic `worker`) only for a large independent part or when the user asks: `fork_turns: none`, short brief, one at a time. Subagents do not spawn subagents.
3. Verify with tests / command line. A QA agent (`qa-engineer`, `game-qa-engineer`) once at the end of a stage or for risky changes (data, saves, money, security), not after each edit.
4. Do not poll: wait for long commands and agents with one call and a long timeout.
5. Use the cheapest model/effort that works (rule `model-budget`); do not ask the user about it.
6. Mistake pointed out, or a failed command fixed → one line in `.ai/lessons.md`: `- <symptom> → <rule>`. No duplicates, ≤30 lines.
7. Feature finished → write `.ai/memory/activeContext.md` (≤30 lines: state, next step, how to test) and suggest a new chat.
8. Unity project and no `.ai/plugins.md` → skill `recommend-plugins`: ask once; never install without a yes.
