# templates/

Fill-in-the-blank skeletons. Two groups.

## v2 process templates (this directory)

| Template | For | Schema |
|---|---|---|
| `agent-template.md` | a new shared agent definition | `schemas/agent.schema.json` |
| `task-template.md` | a task in the DAG | `schemas/task.schema.json` |
| `handoff` | *(currently `.claude/templates/handoff-template.md` — consolidates here in Phase 3)* | `schemas/handoff.schema.json` |
| `context-package-template.md` | context-manager output | `schemas/context-package.schema.json` |
| `artifact-template.md` | artifact metadata header | `schemas/artifact.schema.json` |
| `research-report-template.md` | project-researcher output | artifact `RESEARCH_REPORT` |
| `requirements-template.md` | requirements-analyst output | artifact `REQUIREMENTS` |
| `adr-template.md` | architecture decision record | artifact `ARCHITECTURE_DECISION` |
| `review` | *(currently `.claude/templates/review-template.md` — consolidates here in Phase 3)* | `schemas/review.schema.json` |
| `known-issue-template.md` | one known-issues.md entry | — |

## Existing templates (still in `.claude/templates/` until Phase 3)

`task-log`, `handoff`, `bug-report`, `review`, `decision` (process) and `case-study`,
`service-page`, `blog-post`, `industry-page` (content), plus `known-issues-doc` (the
whole-file skeleton). These move under `templates/` when the Claude adapter is wired and
`.claude/` becomes generated. `adr-template.md` supersedes `decision-template.md`.

## Rule

A template is a skeleton, not documentation. Keep them terse. The reasoning behind a
field belongs in the matching `workflow/*.md` or `schemas/*.json`, not repeated here.
