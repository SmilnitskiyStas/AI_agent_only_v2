---
name: balance-game
description: >-
  Balance game numbers - difficulty, combat, resources, progression and rewards - with formulas, data files and measured runs. Use when designing or tuning values in any genre.
x-generated-from: skills/gamedev/balance-game/SKILL.md
---

# Balance Game

## Steps
1. State the target experience in numbers (for example: time to next unlock, tries per challenge).
2. Write the formulas and their units; list what flows in and out of every resource.
3. Keep the values in data files, not in code.
4. Measure: seeded automated runs where the rules can run without graphics, otherwise a small script with
   the same formulas, and playtests for feel.
5. Report before and after as a table, with seed and version.
6. Change one thing at a time.

## Rules
- Report numbers only from runs that happened.
- A model shows whether numbers hold, not whether the game is fun.
