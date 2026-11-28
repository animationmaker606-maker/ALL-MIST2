---
name: software-engineering
description: Read, write, review and test code in the workspace with small verified steps. Use for implementing features, fixing bugs, refactoring and explaining code.
license: MIT
compatibility: File writes need fs.write; command execution needs exec. Runtimes available depend on the host machine.
allowed-tools: fs_read fs_list fs_write file_info run_command repo_analyze
metadata:
  am-agents: coding
  status: partial
---

# Software Engineering

## What works today
- Inspect the project: `fs_list`, `fs_read`, `file_info`, `repo_analyze`.
- Write files with `fs_write` (needs the fs.write permission; will not overwrite unless asked).
- Run an allow-listed command with `run_command` (needs the exec permission): `node` or `python3` on a script inside the workspace, read-only `git` subcommands, `ls`.

## Not available
- No arbitrary shell, no package installation, no `node -e` / `python3 -c`.
- No debugger, profiler or container runtime.

## Procedure
1. Read the relevant code and tests before changing anything.
2. Make the smallest change that solves the problem; keep style consistent.
3. If you ran a script or test command, report its real exit code and output. If you could not run it (permission denied, no runtime), say "not run" - never claim it passes.
4. Mention risks: edge cases, missing tests, security-sensitive changes.
