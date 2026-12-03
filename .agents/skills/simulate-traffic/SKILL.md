---
name: simulate-traffic
description: >-
  Design and implement city traffic with congestion - road graph, routing, flow model and visible vehicles. Use when building or tuning traffic.
x-generated-from: skills/stacks/game-strategy-sim/simulate-traffic/SKILL.md
---

# Simulate Traffic

## Steps
1. Model roads as a graph: lanes or capacity, speed, intersections, signals.
2. Separate two layers: aggregate flow per road segment (drives the economy) and visible vehicles
   (presentation near the camera, spawned from the flow).
3. Travel time grows with load on a segment; document the formula.
4. Routing with A* or similar; cache and spread rerouting across ticks.
5. Connect effects: deliveries, customers, accidents, road works, disasters.
6. Add a debug overlay for load, and tests for a bottleneck, a closed road and gridlock recovery.
7. Measure tick time at the target number of vehicles and roads.

## Rules
- Do not simulate every vehicle across the whole map unless a measurement shows it fits the budget.
