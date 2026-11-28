# Laporan Pengujian

> Dibuat otomatis oleh `npm run report` dari hasil eksekusi nyata. Jangan diedit tangan.

- Waktu: 2026-11-28T04:55:29.309Z
- Node: v22.23.5 (linux)
- Hasil keseluruhan: **LULUS**

## Ringkasan

| Pemeriksaan | Hasil | Detail |
|---|---|---|
| Lint (`scripts/lint.js`) | lulus | lint: OK (102 files checked) |
| Validasi repo (`scripts/validate.js`) | lulus | validate: 14 tools, 9 skills, 7 agents, 5 providers inspected / validate: OK |
| Tes otomatis (`node --test`) | lulus | 91/91 lulus, 0 gagal, 0 dilewati, 2552 ms |

## Per file

| File | Tes | Lulus | Gagal |
|---|---|---|---|
| `agents.test.js` | 13 | 13 | 0 |
| `core.test.js` | 15 | 15 | 0 |
| `frontend.test.js` | 7 | 7 | 0 |
| `mcp-skills.test.js` | 10 | 10 | 0 |
| `providers.test.js` | 10 | 10 | 0 |
| `server.test.js` | 17 | 17 | 0 |
| `tools.test.js` | 19 | 19 | 0 |

## Daftar tes

- [x] parseToolCall: valid, invalid JSON, missing tool, none; stripToolBlock
- [x] planTask: keyword routing (id + en), ordering, cap, default, QA always last
- [x] agent executes a tool request, feeds the result back and returns the final answer
- [x] agent cannot call a tool outside its allow-list, and denied permissions surface as tool errors
- [x] tool-call loop is bounded
- [x] tool results are wrapped as data and system prompt lists tools and skill text
- [x] director: plans, delegates in order, passes results along, QA verdict, step history
- [x] director: QA fails the verdict when the deliverable leaks a credential
- [x] director: a failing step is recorded and the run continues; nothing is invented
- [x] director with no working provider fails the task honestly
- [x] mock-provider output is always flagged to the user
- [x] single agent keeps conversation history; unknown agent is rejected
- [x] /tool command runs a tool directly with schema and permission checks
- [x] schema: types, required, enum, pattern, nested, additionalProperties
- [x] schema: applyDefaults fills missing properties only
- [x] config: parseEnv and loadEnvFile never override existing vars
- [x] config: real config/ files load and validate; broken ones are rejected
- [x] providers.json never contains API key values
- [x] permissions: allow / ask / deny semantics and grants
- [x] tool registry: registration requires every documented field
- [x] tool registry: input validation, defaults, output validation, unknown tool
- [x] tool registry: permissions enforced, errors contained, timeouts enforced
- [x] sanitizeToolName keeps double underscores for MCP namespacing
- [x] context manager: budget keeps newest messages and reports drops
- [x] task manager: lifecycle, persistence and interrupted-task recovery
- [x] settings store: validates and persists without secrets
- [x] paths: traversal, absolute escape and symlink escape are rejected
- [x] secrets: detection and redaction
- [x] api contract: each frontend API call matches a backend route
- [x] frontend never uses innerHTML/outerHTML/eval/document.write (XSS hardening)
- [x] views mount content with the null-safe helper (regression: native append printed "null")
- [x] frontend has no inline scripts or styles (CSP) and loads only same-origin assets
- [x] frontend contains no credentials and never reads provider keys from state
- [x] every required UI feature has a view module wired into the router
- [x] dashboard lists unimplemented features honestly
- [x] all nine required skills load, with no errors and valid allowed-tools
- [x] agent skills and agent tool lists reference things that exist
- [x] skills that describe missing capabilities say so (no false capability claims)
- [x] skill loader: invalid skills are reported, not loaded; frontmatter parsing
- [x] adding a skill folder extends the system without code changes
- [x] skill allowed-tools pointing at unknown tools are flagged
- [x] MCP: bundled server connects, lists tools, calls them through the registry, disconnects
- [x] MCP: unknown, disabled and non-bundled servers are gated
- [x] MCP client: failing, hanging and crashing servers produce errors, not hangs
- [x] MCP servers do not inherit the host environment (API keys stay private)
- [x] openai-compatible: sends bearer key to /chat/completions and parses the reply
- [x] anthropic: x-api-key header, system prompt split out, alternating turns merged
- [x] fallback: failing provider is skipped and the next one answers; attempts are reported
- [x] fallback can be disabled, and unavailable providers are reported as skipped
- [x] mock provider is never used as an automatic fallback for a failed real provider
- [x] mock provider is used when nothing real is configured, and is clearly marked
- [x] provider errors never leak credentials; descriptions never include keys
- [x] session key overrides the environment and can be cleared; malformed responses and timeouts fail cleanly
- [x] settings: default provider, per-provider model and enable overrides drive routing
- [x] MockProvider supports scripted responses for tests
- [x] serves the frontend with strict security headers
- [x] static serving cannot escape the frontend folder
- [x] malformed URL encoding is a 400, not a 500
- [x] health, state, providers, agents, tools, skills, mcp, repos, tasks, permissions, settings endpoints respond
- [x] chat endpoint validates input and runs the orchestrator
- [x] oversized request bodies are rejected
- [x] unknown routes and wrong methods
- [x] tool invoke endpoint enforces permissions; grants via API take effect; deny policy cannot be granted
- [x] API keys: session key is accepted, never echoed back, never written to disk, used for requests
- [x] settings endpoint validates provider ids and persists
- [x] MCP endpoints connect and disconnect the bundled server
- [x] repo endpoints validate names and URLs
- [x] without a token: foreign Host header (DNS rebinding) and cross-origin writes are rejected
- [x] with a token: /api requires the bearer token, static files stay public
- [x] refuses to bind to a non-loopback address without a token
- [x] internal errors never leak stack traces or file paths
- [x] createHttpServer is exported for embedding
- [x] every registered tool has full documentation fields
- [x] fs tools: read/list/info work; traversal and symlink escapes are blocked
- [x] fs_write needs the fs.write grant and refuses silent overwrite
- [x] run_command: permission, allow-list, git subcommands and script confinement
- [x] run_command: git cannot read or write outside the workspace (regression: --no-index / --output)
- [x] run_command does not pass API keys to child processes
- [x] http_request: network permission, allow-list, https-only, no redirects, size cap
- [x] http_request refuses plain http to loopback unless explicitly enabled
- [x] declarative API tool: URL params are encoded, token added server-side, output picked
- [x] python tools run through the registry and validate input/output
- [x] image_info reads PNG/JPEG/GIF/WebP headers and flags metadata without modifying files
- [x] video_info parses MP4 duration, resolution and detects a C2PA box
- [x] qa checks: empty, secrets, placeholders, mock marker, json
- [x] github url parsing accepts only https github.com/owner/repo
- [x] repo_clone requires exec+network permissions and a valid URL
- [x] repo inspector: license, lifecycle scripts, pipe-to-shell, secrets; never executes code
- [x] repo inspector does not follow symlinks out of the repository
- [x] external repo tools: only registered when vetted, licensed and inside the workspace
- [x] default external registry is empty: nothing external is trusted out of the box

## Apa yang DIUJI dan apa yang TIDAK

Diuji (otomatis, hermetik: folder sementara, env kosong, tanpa jaringan keluar):
- Validator skema, konfigurasi, izin, registry tool, context, task, settings, proteksi path (traversal + symlink).
- Provider OpenAI-compatible dan Anthropic **terhadap server stub lokal** (bentuk request: header, path, body; parsing respons; fallback; timeout; redaksi key).
- Semua tool bawaan, tool Python, tool API deklaratif (stub lokal), parser gambar/video dari fixture biner sintetis, analisis repository (tanpa eksekusi kode), registrasi repo eksternal (hanya jika vetted).
- MCP: klien stdio terhadap server contoh bawaan, termasuk server yang hang/crash dan isolasi environment.
- Skill: 9 skill termuat, referensi tool valid, penambahan skill tanpa perubahan kode.
- Agen: perulangan tool, batas putaran, allow-list tool per agen, perencana Director, verdict QA, kegagalan parsial.
- Server HTTP: header keamanan, token, Host/Origin check, batas ukuran body, tidak ada kebocoran stack/path, key sesi tidak pernah dikembalikan/ditulis.
- Frontend: kontrak API (setiap panggilan UI punya route backend), tidak ada innerHTML/eval, tidak ada skrip inline, tidak ada kredensial.

**Tidak diuji:**
- Panggilan ke API penyedia model sungguhan (Anthropic/OpenAI/OpenRouter/Ollama): tidak ada API key dan jaringan keluar di lingkungan pembangunan. Integrasi ini baru terbukti terhadap stub; klaim "mendukung model X" baru valid setelah Anda mengujinya dengan key Anda (tombol "Tes koneksi" di Konfigurasi API).
- `repo_clone` ke GitHub sungguhan dan `github_repo_info` ke api.github.com (hanya validasi input/izin dan stub lokal).
- Perilaku UI di browser nyata secara otomatis di dalam `npm test` (diperiksa manual, lihat di bawah).
- Beban tinggi, konkurensi berat, dan keamanan terhadap penyerang yang sudah menjalankan kode di mesin yang sama.

## Pemeriksaan manual saat pembangunan (tidak ikut `npm test`)

- **UI di Chromium headless** (desktop 1280 px dan lebar Android 390 px): 8 halaman render tanpa scroll horizontal dan tanpa error konsol; kirim chat, perintah `/tool`, jalankan tool dari UI, dan hubungkan MCP dari UI berhasil. Pemeriksaan ini menemukan dan memperbaiki dua cacat nyata (teks "null" nyasar di Dashboard; menu samping tidak menempel). Regresi "null" kini dijaga tes statis.
- **Tinjauan keamanan manual** menemukan celah pada `run_command` + `git` (`--no-index` membaca dan `--output` menulis di luar workspace). Terbukti dengan exploit, diperbaiki, exploit diulang dan diblokir, ditambah tes regresi.
- Belum diuji: perangkat Android fisik, Firefox/Safari.
