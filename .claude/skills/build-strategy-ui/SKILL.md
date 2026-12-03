---
name: build-strategy-ui
description: >-
  Interface patterns for a strategy or management game - overlays, breakdown tooltips, tables, charts and alerts. Use with build-game-ui in a strategy or business sim.
x-generated-from: skills/stacks/game-strategy-sim/build-strategy-ui/SKILL.md
---

# Build Strategy UI

Follow `build-game-ui`, and add:

## Steps
1. Layers: always-visible totals, panels on demand, a tooltip with the breakdown of every total.
2. Map overlays (traffic load, land price, risk) that can be switched without losing the camera.
3. Charts over game time for money, prices and demand; virtualize long lists of businesses.
4. Alerts have priority, link to their cause and do not stack into noise.

## Rules
- The player can always find out why a number changed.
