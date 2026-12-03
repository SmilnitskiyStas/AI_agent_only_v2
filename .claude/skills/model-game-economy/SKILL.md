---
name: model-game-economy
description: >-
  Model and balance a game economy - money flows, prices, inflation and growth - and check it with simulation runs. Use when designing or tuning prices, income, loans or inflation.
x-generated-from: skills/stacks/game-strategy-sim/model-game-economy/SKILL.md
---

# Model Game Economy

## Steps
1. Draw the flows: every source of money, every sink, every store (cash, debt, assets).
2. Write the formulas for demand, price, wages, costs, interest and inflation, with units and the tick length.
3. Keep the values in data files, not in code.
4. Run many simulated game days with fixed seeds. Use the game's headless simulation when it exists;
   before that, a small script that uses the same formulas.
5. Output a table or CSV: money over time, time to each growth step, bankruptcy rate, dominant strategy.
6. Change one thing at a time and compare with the previous run.

## Rules
- Report numbers only from runs that happened, with seed and version.
- A simulation shows whether the numbers hold, not whether the game is fun.
