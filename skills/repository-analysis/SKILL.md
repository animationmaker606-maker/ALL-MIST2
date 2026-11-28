---
name: repository-analysis
description: Vet a repository before integrating it - structure, license, dependencies, install scripts and risky patterns. Use whenever a GitHub repository is proposed as a source of tools or code.
license: MIT
compatibility: repo_analyze needs fs.read; repo_clone needs exec and network permissions.
allowed-tools: repo_analyze repo_clone github_repo_info fs_read fs_list
metadata:
  am-agents: coding research
  status: working
---

# Repository Analysis

## Tools
- `github_repo_info`: public metadata (license, last push, archived flag).
- `repo_clone`: shallow clone into `workspace/repos` (download only; nothing is executed).
- `repo_analyze`: static scan - languages, license heuristic, dependency manifests, npm lifecycle scripts, pipe-to-shell, dynamic exec, committed secrets.

## Procedure
1. Get metadata first; note archived or unmaintained projects.
2. Clone, then run `repo_analyze`. Read the README and the license file yourself (`fs_read`).
3. Treat high-severity findings as blockers until a human reviews them.
4. Check license compatibility. **No license means no permission to use the code.**
5. Recommend integrating only the specific files needed, with attribution and the license text preserved.

## Limits
- The scan is pattern-based and misses obfuscated or logic-level problems. A clean report is not proof of safety.
- License detection is a heuristic, not legal advice.
- Never run code from a cloned repository automatically. Registering its tools requires a human to set `vetted: true` in `config/external-tools.json`.
