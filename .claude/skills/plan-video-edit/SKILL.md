---
name: plan-video-edit
description: >-
  Plan a video edit with pacing, captions, audio levels, export specs and ffmpeg commands. Use when cutting or exporting video.
x-generated-from: skills/video/plan-video-edit/SKILL.md
---

# Plan Video Edit

## Steps
1. Inventory footage and inspect it (e.g. `ffprobe`): resolution, frame rate, codec, audio.
2. Write the cut list: timecode in/out, order, transition, reason for the pace.
3. Captions: timed file (SRT/VTT), at most two short lines, proofread against the audio.
4. Audio: voice clearly above music, no clipping, a stated loudness target per platform.
5. Export spec per platform: aspect ratio, resolution, frame rate, codec, bitrate, container.
6. ffmpeg: new output file names, never the source path; no `-y` over existing files.
7. After running, check duration, streams and a playback sample.

## Rules
- Confirm current platform specs; do not state them from memory as facts.
- Say whether you delivered a plan, a script, or a verified file.
