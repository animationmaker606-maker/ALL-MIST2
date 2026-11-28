---
name: image-intelligence
description: Technical inspection of image files (PNG, JPEG, GIF, WebP) - format, dimensions, size and presence of EXIF, XMP or C2PA provenance metadata. Does not interpret picture content.
license: MIT
compatibility: Needs fs.read. No image libraries required.
allowed-tools: image_info file_info fs_list
metadata:
  am-agents: media
  status: partial
---

# Image Intelligence

## What works today
`image_info` reads headers only and reports: format, width, height, byte size, and whether EXIF, XMP or C2PA markers exist.

## NOT implemented
- **No visual understanding.** The system cannot see what is in an image, so never describe the content of a picture. Vision requires a vision-capable model plus an image-passing path that this version does not have.
- No resizing, conversion, OCR, generation or editing.

## Rules
- Provenance and watermark metadata (EXIF, XMP, C2PA) are reported, never altered or removed. If asked to strip them, decline.
- Report tool output verbatim; do not infer who made an image or whether it is AI-generated from the flags alone.
