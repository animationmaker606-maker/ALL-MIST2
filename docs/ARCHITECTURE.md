# Arsitektur

```
Browser (frontend/)  ──HTTP/JSON──►  backend/server.js ──► backend/routes.js
                                              │
                                              ▼
                                     core/system.js  (perakitan semua komponen)
 ┌──────────────┬───────────────┬──────────────┬──────────────┬──────────────┐
 │ Orchestrator │ Model Router  │ Tool Registry│ Skill Loader │ Permission Mgr│
 │ Task Manager │ Context Mgr   │ MCP Manager  │ Settings     │ Config loader │
 └──────┬───────┴───────┬───────┴──────┬───────┴──────────────┴──────────────┘
        ▼               ▼              ▼
     agents/         providers/    tools/ + integrations/ + mcp-servers/
```

## Alur permintaan chat

1. `POST /api/chat` divalidasi (panjang pesan, id agent/provider, `conversationId`).
2. **Orchestrator** membuat *task* (riwayat) lalu memilih mode:
   - `/tool <nama> {json}` → langsung memanggil tool (skema dan izin tetap ditegakkan).
   - agent `auto`/`director` → **Director**: `planTask` memilih spesialis berdasarkan kata kunci (ID + EN), menjalankannya berurutan (hasil sebelumnya menjadi konteks), lalu **QA**.
   - agent lain → satu agent menjawab dengan riwayat percakapan.
3. Setiap agent membangun *system prompt* (persona + daftar tool miliknya + isi skill yang ditugaskan) dan memanggil **Model Router**.
4. Router membuat rencana urut `provider default → fallbackOrder`, melewati provider yang nonaktif/tanpa key (tercatat sebagai "dilewati"), dan mencoba satu per satu sampai berhasil. Semua percobaan dikembalikan ke UI.
5. Jika model meminta tool (blok ```` ```am-tool ````), agent menjalankannya lewat **Tool Registry** (maks. 3 putaran), memasukkan hasilnya sebagai data tak tepercaya, dan melanjutkan.
6. Director menjalankan `qa_check` deterministik + tinjauan model (advisory). Verdict: `pass` / `pass_with_warnings` / `fail`; hanya temuan severity *error* yang menggagalkan.

## Komponen

| Komponen | File | Tanggung jawab |
|---|---|---|
| Orchestrator | `core/orchestrator.js`, `agents/director.js` | Mode eksekusi, perencanaan, delegasi, pelaporan |
| Model Router | `core/model-router.js`, `providers/*` | Pemilihan provider/model, fallback, redaksi error |
| Tool Registry | `core/tool-registry.js` | Validasi definisi, input/output, izin, timeout, log panggilan (tanpa isi) |
| Skill Loader | `core/skill-loader.js` | Parsing `SKILL.md`, validasi nama/deskripsi, pemuatan body saat dibutuhkan |
| Task Manager | `core/task-manager.js` | Riwayat task + langkah, persist atomik ke `data/tasks.json`, pemulihan task terputus |
| Context Manager | `core/context-manager.js` | Riwayat per percakapan dengan anggaran token (perkiraan chars/4) |
| Permission Manager | `core/permission-manager.js` | `allow`/`ask`/`deny`, grant per sesi di memori |
| MCP | `core/mcp-client.js`, `core/mcp-manager.js` | Klien stdio JSON-RPC; tool MCP dicerminkan ke registry sebagai `mcp__<server>__<tool>` |

## Keputusan desain

- **Tanpa dependensi.** Satu-satunya hal yang diperlukan adalah Node ≥ 22. Mengurangi permukaan rantai pasok dan membuat repo mudah diaudit. Konsekuensinya validator skema (`core/schema.js`) hanya mendukung subset JSON Schema yang dipakai proyek ini.
- **Konfigurasi dipisah dari kode.** `config/*.json` divalidasi saat start; key tidak pernah ada di sana, hanya *nama* variabel env.
- **Tool selalu lewat registry.** Satu tempat untuk validasi, izin, timeout, dan pencatatan; UI, agent, dan perintah `/tool` memakai jalur yang sama.
- **Pemanggilan tool berbasis teks** (blok `am-tool`) agar bekerja identik di semua provider. Konsekuensi: tidak memakai function-calling native, sehingga kurang andal dibanding yang native pada model tertentu.
- **Mock bukan fallback.** Kegagalan provider nyata tidak pernah diam-diam diganti jawaban palsu.
- **Frontend tanpa build step.** ES modules, DOM dibangun lewat `textContent` (tanpa HTML parsing), CSP ketat tanpa skrip/gaya inline.

## Data yang disimpan

| Lokasi | Isi | Rahasia? |
|---|---|---|
| `data/settings.json` | provider default, urutan fallback, model/aktif per provider | Tidak |
| `data/tasks.json` | riwayat task (input dipotong 4000 karakter) | Bisa berisi teks yang Anda ketik |
| memori proses | grant izin, key sesi, riwayat percakapan | Key sesi hanya di memori |
