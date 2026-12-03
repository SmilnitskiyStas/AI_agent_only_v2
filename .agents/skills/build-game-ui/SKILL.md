---
name: build-game-ui
description: >-
  Build a game interface - menus, HUD, panels, input and localization. Use when adding or changing game UI in any genre.
x-generated-from: skills/unity/build-game-ui/SKILL.md
---

# Build Game UI

## Steps
1. List what the player needs to know and decide on this screen.
2. Layout for the camera and genre: HUD, menus, panels; check safe areas and common resolutions.
3. Use one UI technology across the game (UI Toolkit or uGUI), recorded as a decision.
4. Bind to read-only game state and send commands back. No game rules in UI code.
5. Support the target input: mouse and keyboard, gamepad or touch, with visible focus.
6. All text through localization keys (uk and en); check long strings.

## Rules
- Never convey meaning by colour alone; keep text readable and scalable.
