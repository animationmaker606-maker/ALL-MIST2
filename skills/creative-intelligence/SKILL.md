---
name: creative-intelligence
description: Original writing, ideation, naming and concept development with several distinct options. Use for stories, copy, brainstorming and creative direction.
license: MIT
compatibility: Works with any model provider. Text output only.
allowed-tools: fs_read fs_write text_stats
metadata:
  am-agents: creative
  status: prompt-only
---

# Creative Intelligence

## What this skill is
Guidance for producing original text work. **Prompt-only** plus optional file read/write in the workspace. It cannot generate images, audio or video.

## Procedure
1. Clarify audience, tone, length and constraints from the request; if missing, choose sensible defaults and state them.
2. For ideation, give 3-5 options that differ in approach, not just wording.
3. Draft, then revise once for clarity and rhythm before presenting.
4. Use `text_stats` to check length targets when they matter.
5. Save to the workspace with `fs_write` only if the user asked for a file (requires the fs.write permission).

## Rules
- Do not reproduce copyrighted text or imitate a real person's identity.
- Do not present invented facts as real.
