---
name: scientific-research
description: Evidence-first research workflow - define the question, gather sources from allowed locations, separate evidence from inference, report confidence and gaps.
license: MIT
compatibility: Needs the network permission for http_request and github_repo_info; workspace files need fs.read.
allowed-tools: fs_read fs_list http_request github_repo_info text_stats csv_summary
metadata:
  am-agents: research
  status: partial
---

# Scientific Research

## What works today
- Read documents and data placed in the workspace (`fs_read`, `fs_list`).
- Summarise CSV data (`csv_summary`) and text (`text_stats`).
- Fetch GitHub repository metadata (`github_repo_info`) and make HTTPS requests to hosts in `network.allowedHosts` (`http_request`).

## What does NOT exist
- **No general web search and no academic database access.** The only reachable hosts are those on the allow-list. Never imply you searched the internet.
- No citation-manager integration, no PDF parsing, no statistical testing library.

## Procedure
1. State the research question and what would count as an answer.
2. List which sources are actually reachable; say so if the question cannot be answered from them.
3. Record each finding with its source (file path or URL). Quote sparingly.
4. Label every claim as *observed in a source*, *inferred*, or *unverified*.
5. End with confidence level and the gaps a human should check.
