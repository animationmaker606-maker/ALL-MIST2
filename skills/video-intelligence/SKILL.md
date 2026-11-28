---
name: video-intelligence
description: Technical inspection of MP4/MOV files - brand, duration, tracks, resolution and C2PA provenance box. Does not decode or interpret video content.
license: MIT
compatibility: Needs fs.read. No ffmpeg required.
allowed-tools: video_info file_info fs_list
metadata:
  am-agents: media
  status: partial
---

# Video Intelligence

## What works today
`video_info` walks the MP4/MOV box structure and reports container brand, duration, track list (video/audio, resolution) and whether a C2PA box is present. WebM/Matroska is only detected.

## NOT implemented
- No frame analysis, scene detection, transcription, transcoding, trimming or generation.
- No duration or track parsing for WebM, MKV or AVI.

## Rules
- Never claim to know what happens in a video.
- Provenance boxes are reported, never removed.
