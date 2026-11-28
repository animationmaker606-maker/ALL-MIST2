# Dokumentasi Tools

Setiap tool memiliki: nama, deskripsi, skema input, skema output, izin yang dibutuhkan, penanganan error, dan dokumentasi pemakaian (`docs`). Skema lengkap dapat dilihat di UI (Tool manager) atau lewat `GET /api/tools`. `npm run validate` gagal jika ada tool yang tidak tercantum di berkas ini.

**Format hasil** `registry.invoke` dan `POST /api/tools/<nama>/invoke`: `{ ok: true, output, durationMs }` atau `{ ok: false, error: { code, message }, durationMs }`. Tool tidak melempar error ke pemanggil.

**Kode error umum:** `TOOL_NOT_FOUND`, `INVALID_INPUT`, `PERMISSION_DENIED`, `OUTPUT_INVALID`, `TIMEOUT`, `PATH_OUTSIDE_WORKSPACE`, `NOT_FOUND`, `EXEC_ERROR`.

**Izin:** `fs.read` (allow), `fs.write` / `network` / `exec` / `mcp` (ask: diblokir sampai di-grant di Pengaturan). Kebijakan dasar di `config/permissions.json`.

## Tool bawaan

| Tool | Sumber | Izin | Fungsi |
|---|---|---|---|
| `fs_read` | builtin | fs.read | Baca file teks UTF-8 di workspace (maks 1 MB; menolak biner) |
| `fs_list` | builtin | fs.read | Daftar isi folder workspace (maks 500 entri) |
| `fs_write` | builtin | fs.write | Tulis file teks (maks 2 MB); tidak menimpa tanpa `overwrite:true` |
| `file_info` | builtin | fs.read | Ukuran, MIME (dari ekstensi), teks/biner, jumlah baris, SHA-256 |
| `image_info` | builtin | fs.read | Header PNG/JPEG/GIF/WebP: ukuran piksel, flag EXIF/XMP/C2PA. **Tidak memahami isi gambar** |
| `video_info` | builtin | fs.read | MP4/MOV: brand, durasi, track, resolusi, box C2PA. WebM hanya terdeteksi. **Tidak menganalisis isi video** |
| `qa_check` | builtin | – | Pemeriksaan mekanis teks: kosong, kredensial, placeholder, marker mock, JSON valid |
| `run_command` | local | exec | Perintah ber-allow-list tanpa shell (lihat di bawah) |
| `http_request` | api | network | GET/POST HTTPS ke host pada allow-list; tanpa redirect; respons maks 1 MB |
| `github_repo_info` | api (deklaratif) | network | Metadata repo publik via GitHub REST API (`config/api-tools.json`) |
| `repo_clone` | repository | exec + network | `git clone --depth 1` repo GitHub publik ke `workspace/repos` (hanya unduh) |
| `repo_analyze` | repository | fs.read | Analisis statis repo: bahasa, lisensi (heuristik), dependensi, pemindaian risiko |
| `text_stats` | python | – | Statistik kata/kalimat/baris, kata terbanyak (`tools/python/text_stats.py`) |
| `csv_summary` | python | – | Ringkasan per kolom dari teks CSV (`tools/python/csv_summary.py`) |

### Contoh

```jsonc
// fs_read
{"path": "notes/todo.md"}                       // → {path, content, bytes}
// run_command
{"command": "node", "args": ["script.js"]}      // → {exitCode, stdout, stderr}
// http_request  (host harus ada di network.allowedHosts)
{"url": "https://api.github.com/zen"}           // → {status, ok, contentType, body, truncated}
// repo_clone → repo_analyze
{"url": "https://github.com/owner/repo"}        // → {path: "repos/owner__repo", url}
{"path": "repos/owner__repo"}                   // → {license, risks, dependencies, notes, ...}
```

Di Chat, panggil langsung: `/tool text_stats {"text":"halo dunia"}`.

### `run_command`: batasan

- Perintah yang diizinkan (`config/permissions.json → exec.commands`): `git` (subcommand `status log diff show ls-files rev-parse branch`; opsi yang menjalankan program atau keluar workspace ditolak: `-c -C -O --output --no-index --ext-diff --textconv --git-dir --work-tree --pager` dll.; argumen path absolut atau berisi `..` ditolak; `core.fsmonitor` dimatikan otomatis), `node`/`python3` (argumen pertama harus file skrip di dalam workspace; `-e`/`-c` ditolak), `ls`.
- Tanpa shell; environment minimal (`PATH HOME LANG TMPDIR`), sehingga API key tidak diteruskan; timeout 30 s; output maks 200 KB.
- **Ini allow-list, bukan sandbox.** Skrip yang Anda jalankan tetap bisa melakukan apa pun yang boleh dilakukan user OS Anda.

### `http_request` dan tool API

Hanya `https://` (http hanya untuk loopback bila `allowLoopbackHttp: true`, dipakai tes), tanpa kredensial di URL, host harus cocok `network.allowedHosts` (mendukung `*.domain`), redirect tidak diikuti (mencegah lolos dari allow-list), timeout 15 s, respons maks 1 MB. Header `Authorization`/`Cookie`/`Host` dari pemanggil dibuang; kredensial untuk tool deklaratif ditambahkan server dari variabel env (`authEnv`).

## Python utilities

Manifest `tools/python/<nama>.json` (name, description, script, permissions, inputSchema, outputSchema, docs, timeoutMs) + skrip `.py` di folder yang sama. Skrip menerima input tervalidasi sebagai JSON di stdin dan mencetak satu objek JSON di stdout; dijalankan `python3 -I` dengan environment minimal. Output divalidasi terhadap `outputSchema`. Skrip bersifat *first-party*: jangan taruh kode yang tidak Anda percayai di folder ini.

## Tool API deklaratif

Entri di `config/api-tools.json`: `name`, `description`, `method`, `url` (placeholder `{param}` diisi nilai input yang di-URL-encode), `headers`, `authEnv`, `inputSchema`, `pick` (hanya field ini yang dikembalikan), `docs`. Selalu butuh izin `network`.

## Server MCP

Didefinisikan di `config/mcp.json`; dihubungkan dari UI (Tool manager) atau `POST /api/mcp/<nama>/connect`. Tool yang ditemukan terdaftar sebagai `mcp__<server>__<tool>`.

| Tool MCP (server bawaan `example`) | Fungsi |
|---|---|
| `mcp__example__echo` | Mengembalikan teks apa adanya |
| `mcp__example__utc_time` | Waktu UTC ISO 8601 |

- Server `trust: "bundled"` (ada di repo ini) tidak butuh izin. Server lain **butuh izin `mcp`** saat menghubungkan *dan* di setiap pemanggilan tool-nya.
- Proses server **tidak mewarisi environment** induk; hanya variabel yang Anda tulis di `env` (mendukung `${NAMA}` dari env host, per variabel secara eksplisit).
- Diimplementasi: `initialize`, `tools/list` (paginasi), `tools/call`, transport stdio. **Tidak** diimplementasi: resources, prompts, sampling, transport HTTP/SSE.

## Repository eksternal

Lihat [EXTERNAL-REPOS.md](EXTERNAL-REPOS.md). Tool dari repo eksternal terdaftar sebagai `ext_<id>_<nama>` hanya setelah vetting manual.
