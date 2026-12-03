---
name: select-genre-pack
description: >-
  Choose the genre of a game project and connect its genre skill pack to the agents through .ai/agent-overlay.yaml. Use once when a game project is set up or its genre changes.
x-generated-from: skills/gamedev/select-genre-pack/SKILL.md
---

# Select Genre Pack

The game agents are genre-neutral. A pack adds genre skills to them for one project.

## Steps
1. Confirm the genre, 2D or 3D, and platforms with the human; write them into the design doc.
2. If a pack below fits, merge its block into `.ai/agent-overlay.yaml` of the game project, keeping what
   is already there.
3. Regenerate: `node .agent-system/scripts/sync-agents.mjs --project .` and show the human what changed.
4. No fitting pack: work with the neutral skills. Write a project skill under `.ai/skills/` only for a
   practice that has actually come up twice.

## Packs

### strategy-sim: strategy, tycoon, city and business simulation
```yaml
agents:
  game-designer:
    skills_add: [stacks/game-strategy-sim/design-city-events]
  narrative-designer:
    skills_add: [stacks/game-strategy-sim/design-city-events]
  balance-designer:
    skills_add: [stacks/game-strategy-sim/model-game-economy]
  level-designer:
    skills_add: [stacks/game-strategy-sim/design-city-layout]
  game-systems-engineer:
    skills_add: [stacks/game-strategy-sim/simulate-traffic, stacks/game-strategy-sim/model-game-economy]
  game-ui-developer:
    skills_add: [stacks/game-strategy-sim/build-strategy-ui]
```
Drop `simulate-traffic` and `design-city-layout` when the game has no city.
