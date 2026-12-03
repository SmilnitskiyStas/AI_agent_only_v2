---
name: write-game-design-doc
description: >-
  Write or update the game design document - pillars, core loop, systems, progression and the order of work. Use when a game idea or a major system has to be written down.
x-generated-from: skills/gamedev/write-game-design-doc/SKILL.md
---

# Write Game Design Doc

## Steps
1. Read the existing design docs. Ask the human about anything that decides the game and is not written down.
2. Write `docs/design/GDD.md` in the game project:
   - pitch in two sentences, audience, platform, 3-4 design pillars;
   - core loop (what the player does every minute), mid loop (every session), long loop (growth);
   - genre, 2D or 3D, and the genre pack (`select-genre-pack`);
   - starting state, what limits the player and what unlocks progress;
   - systems and how they feed each other;
   - win, loss and recovery states; difficulty; what is explicitly out of scope.
3. Give each system its own file in `docs/design/` once it outgrows a section.
4. Mark every open question and every number that is a guess.

## Order of work for a feature
design -> architecture decision (`create-adr`) when it is costly to change -> code -> tests -> playtest.
Stop for the human's approval after the design and after the playtest.

## Rules
- A system earns its place only if it changes a player decision.
- Record changes of decision with the reason; do not silently rewrite.
