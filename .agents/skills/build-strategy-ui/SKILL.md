---
name: build-strategy-ui
description: >-
  Build the interface of a strategy game - HUD, panels, tables, charts, tooltips, alerts and localization. Use when adding or changing game UI.
x-generated-from: skills/unity/build-strategy-ui/SKILL.md
---

# Build Strategy UI

## Steps
1. List the decisions the screen supports and the numbers each needs.
2. Layers: always-visible HUD, panel on demand, tooltip with the breakdown of every total.
3. Use one UI technology across the game (UI Toolkit or uGUI), recorded as a decision.
4. Bind to read-only simulation state; send commands back. No game rules in UI code.
5. Update on change or at a low rate; virtualize long lists.
6. Alerts have priority and do not stack into noise.
7. All text through localization keys (uk and en); check long strings and common resolutions.

## Rules
- Never convey meaning by colour alone; keep text readable and scalable.
