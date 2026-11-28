---
name: file-intelligence
description: Inspect and summarise workspace files - size, type, hash, line counts, text statistics and CSV column summaries. Use to understand what a file is before working with it.
license: MIT
compatibility: Needs fs.read. Python 3 is required for text_stats and csv_summary.
allowed-tools: fs_list fs_read file_info text_stats csv_summary
metadata:
  am-agents: media
  status: working
---

# File Intelligence

## What works today
- `fs_list` to browse a folder; `file_info` for size, MIME guess (by extension), text/binary, lines, SHA-256.
- `fs_read` for UTF-8 text up to 1 MB, then `text_stats` or `csv_summary` on the content.

## Not available
- No PDF, DOCX or XLSX parsing; no OCR; no archive extraction.
- Binary files can only be described by `file_info`, `image_info` or `video_info`.

## Procedure
1. `file_info` first; decide from `isText` and size whether to read it.
2. For CSV, read the text and pass it to `csv_summary`; for prose, use `text_stats`.
3. Report what the tools returned. Do not guess contents of files you could not read.
