---
name: design-thumbnail
description: >-
  Design YouTube thumbnail concepts with composition, short text and generation prompts. Use when a video needs a cover.
x-generated-from: skills/video/design-thumbnail/SKILL.md
---

# Design Thumbnail

## Steps
1. Read the script, the chosen hook and, if present, `style.json`.
2. Make 3 distinct concepts: focal subject, emotion or tension, composition, colors, 2-4 words of text.
3. Specify 1280x720, under 2 MB; keep text and faces away from the corner with the duration badge.
4. Check each at phone size (about 160x90): subject and text must still read.
5. Check that the text complements the title instead of repeating it.
6. Write `thumbnail.md` with the concepts, a recommendation and a generation prompt for each
   (as in `write-generation-prompts`).

## Rules
- The thumbnail shows only what the video delivers.
- No real faces, logos or protected characters without rights (`check-media-rights`).
- Confirm current platform limits instead of relying on memory.
- A concept is not an image file; say which was delivered.
