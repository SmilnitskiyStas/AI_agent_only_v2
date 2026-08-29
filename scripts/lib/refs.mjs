// Rewrite intra-library path references for "project mode" — when the generated files
// land in a consuming project's .claude/ instead of this repo's root.
//
// library mode (self-hosting): agents/skills reference `workflow/x.md` and it resolves
//   because workflow/ sits at the repo root.
// project mode: everything the agents need is copied under <project>/.claude/, so
//   `workflow/x.md` must become `.claude/workflow/x.md`, and skill paths must point at
//   the flat generated `.claude/skills/<slug>/SKILL.md`.

export function rewriteRefs(text, { projectMode }) {
  if (!projectMode) return text;
  return text
    // skills/<domain>/<slug>.md  or  skills/<domain>/<slug>
    .replace(/\bskills\/[a-z0-9-]+\/([a-z0-9-]+)(\/SKILL)?\.md\b/g, ".claude/skills/$1/SKILL.md")
    .replace(/\bskills\/[a-z0-9-]+\/([a-z0-9-]+)\b(?!\/|\.)/g, ".claude/skills/$1")
    // workflow/ schemas/ templates/  ->  .claude/<x>/
    .replace(/\b(workflow|schemas|templates)\/([a-z0-9-]+\.(?:md|json))\b/g, ".claude/$1/$2");
}
