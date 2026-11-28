---
name: quality-assurance
description: Review deliverables against the original request - mechanical checks for empty output, leaked credentials, placeholders and mock output, then a critical read for unsupported claims and gaps.
license: MIT
compatibility: No special permissions; qa_check is a pure function.
allowed-tools: qa_check text_stats
metadata:
  am-agents: qa
  status: working
---

# Quality Assurance

## What works today
- `qa_check`: non-empty, credential patterns, placeholder text, mock-provider marker, optional JSON validity.
- The Director runs these checks on every orchestrated result and reports a verdict: `pass`, `pass_with_warnings` or `fail`.

## What it cannot do
- It cannot verify that facts are true or that code works. Only running tests can show the latter.

## Procedure for the model review
1. Compare the deliverable to each part of the request; list anything missing.
2. Flag claims that have no support in the context or tool results.
3. Flag statements that something was run or tested when no tool call shows it.
4. Keep the review short; do not rewrite the deliverable.
