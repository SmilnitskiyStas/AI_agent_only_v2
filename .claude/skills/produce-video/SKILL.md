---
name: produce-video
description: >-
  Run the whole YouTube video pipeline from analysis to metadata, with handoff files and human approvals. Use when asked to make a video end to end.
x-generated-from: skills/video/produce-video/SKILL.md
---

# Produce Video

The main session runs this and delegates each stage to the named role.

## Project folder
`artifacts/video-projects/<slug>/`, outside git: check with `git check-ignore`, and ask before
editing `.gitignore`. Each stage reads the earlier files and writes its own.

| # | Stage | Role | Skills | Output |
|---|---|---|---|---|
| 1 | Brief: topic, audience, format, length, language, references | main session | - | `brief.md` |
| 2 | Analysis (if there are references) | youtube-analyst | analyze-youtube-channel, analyze-video | `analysis.md`, `style.json` |
| 3 | Story, hook, ending | video-scriptwriter | design-story, engineer-hook-and-cta | `script.md` |
| 4 | Frames | storyboard-artist | plan-animation-frames | `storyboard.md` |
| 5 | Frame assets: generation prompts, or Blender/Godot scenes rendered by the project | media-prompt-engineer, gpu-operator | write-generation-prompts, run-vast-gpu | `prompts.md` or rendered frames |
| 6 | Voice | voice-director | direct-voiceover | `voice.md` |
| 7 | Edit | video-editor | plan-video-edit | `edit.md` |
| 8 | Packaging | youtube-packager | design-thumbnail, write-youtube-metadata | `thumbnail.md`, `metadata.md` |

## Human approvals - stop and wait
1. After analysis: direction and format.
2. After the script: story, hook, ending. Stages 4-6 start only then.
3. Before any paid generation: image count, voice length and the cost the human confirms.
4. Before publishing: rights (`check-media-rights`), video, thumbnail, metadata.

## Rules
- A changed script sends the affected later stages back for an update.
- The default video language is English.
- Agents never publish, upload or spend money.
- Report which outputs are text plans and which are verified media files.
