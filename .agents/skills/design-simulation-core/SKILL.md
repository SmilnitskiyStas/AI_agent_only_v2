---
name: design-simulation-core
description: >-
  Design the deterministic game simulation core - engine-free C#, fixed tick, seeds, state, saves and tests. Use before implementing economy, traffic or event systems.
x-generated-from: skills/unity/design-simulation-core/SKILL.md
---

# Design Simulation Core

## Steps
1. Keep the core in its own C# assembly with no `UnityEngine` reference.
2. Fixed tick; separate game speed and pause from frame rate; a defined update order of systems.
3. One seeded random source stored in the state; no wall-clock time or unordered iteration in logic.
4. State is plain serializable data with a version number; saves migrate between versions.
5. The view reads state and sends commands; it never changes state directly.
6. Provide a headless runner for balancing, and tests: same seed and commands give the same state,
   save then load gives the same state.
7. Set a time budget per tick for the target city size and measure it.

## Rules
- Plain C# versus DOTS/ECS is a recorded decision (`create-adr`) based on a measurement, not on fashion.
