---
name: create-game-asset
description: >-
  Create or prepare a game asset - Blender model, sprite, texture, icon or sound - and import it into Unity with budgets and a licence record. Use when the game needs art or audio.
x-generated-from: skills/unity/create-game-asset/SKILL.md
---

# Create Game Asset

## Steps
1. Brief: purpose, style reference, size in game units, camera distance, triangle, sprite and texture budget.
2. Concept or texture generation: `write-generation-prompts`.
3. Blender: apply transforms, real-world scale, sensible pivot, clean names, LODs where the camera distance needs them. 2D: consistent pixels per unit, pivots, atlases.
   Scripted exports go to new files; the `.blend` source is kept.
4. Import to Unity: check scale and axes, materials for URP, colliders, import settings, prefab.
5. Record source, tool, model or author and licence in `docs/assets-register.md`.
6. Check it in the engine at game camera distance.

## Rules
- `check-media-rights` before an asset enters the repository; no real brands or recognizable people.
- No paid generation or purchases without the human's approval of the cost.
