# AM-ECOSYSTEM (ALL MIST)

Ekosistem AI modular: router model dengan fallback, registry tool (MCP, API, Python, repository, lokal), Agent Skills, orkestrasi multi-agent, dan aplikasi web responsif. **Tanpa dependensi runtime** (hanya Node.js ≥ 22 dan, untuk dua tool Python, Python 3).

> **Status jujur.** Seluruh sistem berjalan dan lolos pengujian otomatis (lihat [docs/TEST-REPORT.md](docs/TEST-REPORT.md)). Namun integrasi ke penyedia model (Anthropic, OpenAI, OpenRouter, Ollama) **baru diuji terhadap server stub lokal**, bukan API sungguhan, karena lingkungan pembangunan tidak punya API key maupun jaringan keluar. Tanpa API key, AM memakai provider **MOCK** yang selalu diberi label "bukan AI nyata". Daftar lengkap keterbatasan: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Instalasi dan menjalankan

```bash
# 1. Prasyarat: Node.js >= 22 (cek: node --version). Python 3 untuk tool text_stats / csv_summary.
unzip AM-ECOSYSTEM.zip && cd AM-ECOSYSTEM        # atau: git clone <repo-anda>

# 2. Konfigurasi (API key hanya di server, tidak pernah di browser)
cp .env.example .env
#    isi minimal satu: ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY

# 3. Jalankan
npm start                                         # http://127.0.0.1:3000
```

Tidak ada `npm install` yang diperlukan. Buka `http://127.0.0.1:3000` dari desktop; untuk Android lihat bagian "Akses dari HP".

Setelah berjalan: buka **Konfigurasi API → Tes koneksi** pada provider yang Anda isi key-nya. Itulah satu-satunya bukti bahwa integrasi provider tersebut bekerja dengan akun Anda.

### Akses dari HP / jaringan lokal
Server hanya mengikat `127.0.0.1` secara default. Untuk membuka dari perangkat lain, wajib set token:
```
AM_HOST=0.0.0.0
AM_API_TOKEN=<string-acak-panjang>
```
Server menolak start pada alamat non-loopback tanpa `AM_API_TOKEN`. Koneksi tidak dienkripsi (HTTP); pakai hanya di jaringan tepercaya atau di belakang reverse proxy HTTPS.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm start` | Menjalankan server + UI |
| `npm test` | Tes otomatis (`node --test`) |
| `npm run lint` | Lint tanpa dependensi (sintaks JS/Python/JSON, kredensial bocor, impor tak terpakai) |
| `npm run validate` | Validasi repo: file wajib, konfigurasi, skill, dokumentasi tool, `.env.example` |
| `npm run check` | lint + validate + test |
| `npm run report` | Menjalankan semuanya dan menulis ulang `docs/TEST-REPORT.md` dari hasil nyata |
| `npm run package` | Membuat `dist/AM-ECOSYSTEM.zip` (tanpa `.env`, `data/`, isi `workspace/`) |

## Apa yang ada

- **Core** (`core/`): Orchestrator, Model Router, Tool Registry, Skill Loader, Task Manager, Context Manager, Permission Manager, klien MCP.
- **Provider** (`providers/`): Anthropic Messages API, OpenAI-compatible (OpenAI, OpenRouter, Ollama, vLLM, …), Mock. Fallback otomatis; mock tidak pernah menjadi fallback otomatis.
- **Tools** (`tools/`, `integrations/`, `mcp-servers/`): 14 tool bawaan + server MCP contoh. Dokumentasi: [docs/TOOLS.md](docs/TOOLS.md).
- **Skills** (`skills/`): 9 skill format Agent Skills (`SKILL.md`), masing-masing menyatakan apa yang benar-benar bisa dan tidak bisa dilakukan.
- **Agents** (`agents/`): Director, Research, Reasoning, Coding, Creative, Media, QA.
- **UI** (`frontend/`): Dashboard, Chat, Tool manager (+MCP), Skill manager, Repository manager, Riwayat task, Konfigurasi API, Pengaturan (model, fallback, izin).

## Menambah kemampuan tanpa membangun ulang

| Ingin menambah | Caranya |
|---|---|
| Skill | Buat folder `skills/nama-skill/SKILL.md`, restart server |
| Tool Python | Letakkan `x.py` + `x.json` (manifest) di `tools/python/` |
| Tool API HTTP | Tambah entri di `config/api-tools.json` + host di `network.allowedHosts` |
| Server MCP | Tambah entri di `config/mcp.json`, hubungkan dari UI |
| Provider OpenAI-compatible | Tambah entri di `config/providers.json` + variabel env key |
| Tool dari repo GitHub | Ikuti [docs/EXTERNAL-REPOS.md](docs/EXTERNAL-REPOS.md) (klon → analisis → vetting manual → daftarkan) |

## Keamanan singkat

Izin `fs.write`, `network`, `exec`, `mcp` default-nya "ask": **diblokir sampai Anda izinkan** di Pengaturan, dan reset saat server restart. Tool file terkurung di `workspace/` (traversal dan symlink diblokir). Perintah dijalankan tanpa shell dengan allow-list dan environment minimal (API key tidak diteruskan). Detail dan batasannya: [SECURITY.md](SECURITY.md).

## Dokumentasi

[ARCHITECTURE](docs/ARCHITECTURE.md) · [TOOLS](docs/TOOLS.md) · [EXTERNAL-REPOS](docs/EXTERNAL-REPOS.md) · [LIMITATIONS](docs/LIMITATIONS.md) · [TEST-REPORT](docs/TEST-REPORT.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md)

Lisensi: MIT.
