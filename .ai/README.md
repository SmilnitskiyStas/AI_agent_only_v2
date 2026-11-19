# .ai/ — vendor-neutral runtime state

This directory holds **project state**, not library content. In this repo it contains
only this README and the layout below as a convention; a consuming project fills it in
while agents work, and does **not** commit most of it back to the agent library.

```
.ai/
  hooks.config.yaml   optional — parameters read by generated hooks (templates/hooks-config-template.yaml)
  artifacts/          shared deliverables exchanged between agents (workflow/artifact-policy.md)
    contracts/        API_CONTRACT
    schemas/          DATA_SCHEMA
    decisions/        ARCHITECTURE_DECISION
    ui-specs/         UI_SPEC
    test-plans/       TEST_PLAN
    research/         RESEARCH_REPORT
    requirements/     REQUIREMENTS
    security/         SECURITY_FINDINGS
  memory/             long-term project memory (spec §33)
    activeContext.md              working memory: current focus + next action (workflow/memory-bank.md)
    inbox.md                      raw notes, triaged later
    progress.md                   milestones, one line each
    archive/                      closed phases
    known-issues.md               (skeleton: templates/known-issues-doc-template.md)
    architecture-decisions/       accepted ADRs (templates/adr-template.md)
    implementation-patterns.md
    rejected-approaches.md
    glossary.md
  logs/               optional vendor-neutral home for task logs / handoffs / reviews
    tasks/  handoffs/  reviews/  daily/
```

## Rules

- **Only confirmed information goes into `memory/`** — backed by code, a human decision,
  an accepted ADR, or a genuinely finished task (spec §33). No invented "memory".
- Artifacts carry the header from `templates/artifact-template.md`, validated by
  `schemas/artifact.schema.json`. Only `accepted` artifacts may be depended on for
  parallel work.
- `memory/known-issues.md` is read by **retrieval** (by area / keyword), never top to
  bottom, once it grows (spec §32). The `context-manager` agent does this.
- Claude Code projects may keep task logs under `.claude/logs/` instead; `.ai/logs/` is
  the runtime-neutral option. `scripts/report-agent-usage.mjs` reads either.
- `hooks.config.yaml` is never generated or committed back to the agent library — a
  project copies it once from `templates/hooks-config-template.yaml` and edits its own
  values (`deny_paths`, `approved_packages`, ...). See `hooks/README.md`.

## Why `.ai/` and not `.claude/`

`.claude/` is Claude Code's native directory (generated adapter output lives there).
`.codex/` is Codex's. `.ai/` is neither runtime's — it is where the portable engineering
state lives so both runtimes, and future ones, share it.
