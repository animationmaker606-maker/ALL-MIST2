---
name: advanced-reasoning
description: Structured problem analysis - decomposition, assumptions, alternatives, trade-offs and sanity checks. Use for decisions, strategy, logic and multi-step analysis.
license: MIT
compatibility: Works with any model provider; no tools required.
allowed-tools: text_stats
metadata:
  am-agents: reasoning
  status: prompt-only
---

# Advanced Reasoning

## What this skill is
A reasoning procedure the agent follows. It is **prompt-only**: it adds no code execution. Do not claim to have computed or verified something you only estimated.

## Procedure
1. Restate the question in one sentence and list what is known vs. unknown.
2. State assumptions explicitly. Mark each as given, reasonable, or risky.
3. Break the problem into sub-questions; answer them in dependency order.
4. For decisions, list at least two alternatives with concrete pros, cons and what would change the choice.
5. Check arithmetic and logic a second time before concluding. Show the calculation.
6. Give the conclusion first in the final answer, then the supporting reasoning, then remaining uncertainty.

## Limits
- No code interpreter: large or precise numeric work must be flagged as approximate.
- No live data: do not assert current facts without a source supplied in context.
