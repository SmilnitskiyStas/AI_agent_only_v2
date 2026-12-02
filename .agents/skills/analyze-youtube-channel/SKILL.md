---
name: analyze-youtube-channel
description: >-
  Analyze a YouTube channel's format, topics, hooks and packaging from public metadata. Use before planning videos modelled on a reference channel.
x-generated-from: skills/video/analyze-youtube-channel/SKILL.md
---

# Analyze YouTube Channel

## Steps
1. Fix the question: which channel, what we want to learn, long-form (16:9), Shorts (9:16) or both.
2. Collect public metadata without downloading media, e.g.
   `yt-dlp --flat-playlist --dump-json <channel-url>/videos` (or `/shorts`); add per-video
   `yt-dlp --skip-download --dump-json <video-url>` only for the sample you study closely.
3. Sample recent and top-performing videos; state the sample size and the collection date.
4. Record patterns: topics, length, upload rhythm, title shapes, thumbnail traits, hook type,
   structure, calls to action, and views relative to the channel's own median.
5. Separate observations (with video links) from your hypotheses about why they work.
6. Write `analysis.md` and `style.json` in the video project folder.

## style.json

```json
{
  "channel": "", "collected_on": "", "sample_size": 0, "language": "en",
  "format": { "aspect": "16:9 | 9:16", "typical_length_s": 0 },
  "hook": { "types": [], "seconds": 0 },
  "structure": [],
  "pacing": { "shot_length_s": null, "words_per_minute": null },
  "visual": { "style": "", "palette": [], "on_screen_text": "" },
  "audio": { "voices": 0, "tone": "", "music": "" },
  "packaging": { "title_patterns": [], "thumbnail_traits": [] },
  "cta": [],
  "do_not_copy": []
}
```

Use `null` or an empty value for anything not observed.

## Rules
- Borrow the format, never the wording, frames, characters, music or voice.
- No invented statistics. Retention and click-through rate of someone else's channel are not public.
- Fields that need watching stay empty after a metadata-only pass (see `analyze-video`).
