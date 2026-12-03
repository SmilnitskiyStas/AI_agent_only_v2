---
name: profile-unity-performance
description: >-
  Measure and improve Unity game performance - frame time, simulation tick, draw calls, memory. Use when the game is slow or before a milestone.
x-generated-from: skills/unity/profile-unity-performance/SKILL.md
---

# Profile Unity Performance

## Steps
1. Fix the target machine, resolution, frame rate and a repeatable worst-case scene (large city, max speed).
2. Measure first: Profiler or recorded markers; split simulation, scripts, rendering, memory.
3. Fix the largest cost: batching and instancing, LODs, pooling, update frequency, jobs.
4. Measure again with the same scene and report before and after.

## Rules
- No optimization claim without both measurements.
- Editor numbers differ from a player build; say which one was measured.
