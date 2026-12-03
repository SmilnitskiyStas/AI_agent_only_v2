---
name: design-game-core
description: >-
  Design the engine-independent core of game rules - separate from presentation, with tests, saves and reproducible randomness. Use before implementing core game systems.
x-generated-from: skills/unity/design-game-core/SKILL.md
---

# Design Game Core

## Steps
1. Decide which rules must be independent of the engine (economy, turns, combat, inventory, puzzle state)
   and keep them in their own C# assembly with no `UnityEngine` reference. Physics-driven action code
   may stay in the engine; record that.
2. Define the update model: fixed tick, turns or frame-driven, and the order of systems.
3. Randomness comes from a seeded source stored in the state.
4. State is plain serializable data with a version number; saves migrate between versions.
5. The view reads state and sends commands.
6. Tests for the rules, save then load, and determinism where the game needs it; a headless runner when
   balancing needs many runs.
7. Set a time budget per update and measure it.

## Rules
- Costly architecture choices (for example DOTS/ECS) are recorded decisions (`create-adr`) based on a measurement.
