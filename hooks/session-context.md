---
id: session-context
category: lifecycle
version: 1
summary: At session start shows the active agent-system version to the user and injects the memory-bank active context into the session.
event: SessionStart
matcher: startup|resume|clear
script: hooks/scripts/session-context.mjs
applies_to: both
config_keys:
  - session_context
codex_status: unverified
---

# session-context

## What it does

Runs on `SessionStart` (new session, resume, `/clear`; not after compaction — `compact-restore`
covers that).

1. **Version banner** — `systemMessage: agent-system v2.1.0`, read from `.claude/agent-system.json`
   (written by `sync-agents`) or, in a plugin, from the plugin manifest. The banner is shown to
   the user only; it adds no tokens to the model context.
2. **Active context** — if `.ai/memory/activeContext.md` exists and has been filled in, it is
   returned as `additionalContext` (capped at 2000 characters). An empty template is ignored.

Nothing is output when there is neither a version stamp nor an active context.

## Config (`.ai/hooks.config.yaml`)

- `session_context: off` — disable both the banner and the injection.

## Failure mode

Missing files or unreadable JSON — outputs nothing, exits 0. Never blocks a session.
