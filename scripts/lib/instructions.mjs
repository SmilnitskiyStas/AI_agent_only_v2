// The CLAUDE.md / AGENTS.md templates, shared by new-project and the app («Створити CLAUDE.md та AGENTS.md»).
// The marker blocks stay empty here: sync-agents fills them.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const SUMMARY = "[одне речення: що це за продукт і для кого]";
const PROTOCOL = `## Старт кожної сесії / гілки
<!-- start-protocol:start -->
<!-- start-protocol:end -->`;
const LIMITS = `## Економія лімітів
- Не перевіряй UI чи ігри клацанням і скриншотами в основному чаті: використовуй тести або командний рядок; за потреби попроси в користувача один скриншот.
- Субагентів запускай лише для великих задач, по одному, без копіювання всієї історії чату.
- Кожен етап починай у новому чаті.`;

function claudeMd({ name, summary, version }) {
  return `# ${name}

${summary}

Оркестратор: agent-system v${version} (\`.agent-system/\`, версія — \`.agent-system/.vendor.json\`).
Оновлення: \`/update-agents\` (Claude Code) або \`node .agent-system/scripts/update-agent-system.mjs\`.

${PROTOCOL}

## Правила роботи
- Відповідай українською. Малі кроки, один PR = одна задача.
- Спершу переюзай наявне; мінімум нового коду (правило minimal-change). Модель/effort підвищуй
  лише після конкретної невдачі і на один рівень за раз (\`.agent-system/workflow/rules/model-budget.md\`).
- Для доменних задач використовуй іменованих агентів з \`.claude/agents/\` (Codex: \`.codex/agents/\`).
- Контекст між сесіями: \`.ai/memory/activeContext.md\` (memory bank).
- Уроки з помилок: \`.ai/lessons.md\` — читай на старті; після помилки, яку вказав користувач або яка зламала команду, допиши рядок «симптом → правило».
- Не змінюй \`.agent-system/\` вручну: проєктні розширення живуть у \`.ai/agents\`, \`.ai/skills\`, \`.ai/agent-overlay.yaml\`.

${LIMITS}

## Проєкт
<!-- Заповніть: стек, структура, команди збірки/тестів, посилання на spec. -->
`;
}

function agentsMd({ name, summary }) {
  return `# ${name} — інструкції для Codex

${summary}

Працюй малими кроками. Віддавай перевагу іменованому агенту з ростера нижче (\`.codex/agents/\`)
замість generic \`worker\`: модель і effort уже задані. Правила проєкту — \`CLAUDE.md\`.

${PROTOCOL}

${LIMITS}

## Ростер агентів
<!-- roster:start -->
<!-- roster:end -->

## Model budget
<!-- model-budget:start -->
<!-- model-budget:end -->
`;
}

// Writes only the files that are absent ("wx": an existing file or link is never overwritten). Returns their names.
export function createMissingInstructions(dir, { name, summary = SUMMARY, version }) {
  const created = [];
  for (const [file, template] of [["CLAUDE.md", claudeMd], ["AGENTS.md", agentsMd]]) {
    try {
      writeFileSync(join(dir, file), template({ name, summary, version }), { flag: "wx" });
      created.push(file);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  return created;
}
