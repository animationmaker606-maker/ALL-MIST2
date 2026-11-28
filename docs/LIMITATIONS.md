# Keterbatasan (jujur)

## Belum terbukti
- **Provider model sungguhan.** Anthropic, OpenAI-compatible (OpenAI/OpenRouter/Ollama) hanya diuji terhadap *server stub lokal* yang memeriksa bentuk request (header, path, body) dan parsing respons. Belum ada panggilan nyata. Nama model default di `config/providers.json` adalah contoh yang bisa berubah/tidak tersedia untuk akun Anda; ganti di Pengaturan. Klaim "mendukung model X" baru berlaku setelah *Tes koneksi* Anda berhasil.
- **GitHub sungguhan.** `repo_clone` dan `github_repo_info` belum dijalankan ke github.com (tanpa jaringan saat pembangunan).
- **Push ke GitHub.** Repository sudah disiapkan sebagai repo git lokal dengan commit, tetapi **belum diunggah**: tidak ada akses/izin ke akun GitHub Anda.

## Belum diimplementasi
- Pemahaman isi gambar (vision) dan isi video (frame, transkripsi, scene). `image_info`/`video_info` hanya membaca header/metadata.
- Pencarian web umum. Hanya host pada `network.allowedHosts`.
- Streaming respons; function-calling native provider (dipakai blok `am-tool` berbasis teks).
- MCP: resources, prompts, sampling, transport HTTP/SSE.
- Parsing PDF/DOCX/XLSX, OCR, ekstraksi arsip.
- Akun multi-pengguna, penyimpanan percakapan permanen (riwayat percakapan hanya di memori; riwayat *task* tersimpan).
- Hot-reload skill/tool (restart server untuk memuat ulang).
- Pembuatan gambar/audio/video.

## Perilaku yang perlu diketahui
- **Director adalah perencana berbasis kata kunci**, bukan LLM planner. Permintaan ambigu jatuh ke agent *reasoning*. Maks. 4 spesialis + QA.
- **QA bersifat mekanis** (kosong, kredensial, placeholder, marker mock, JSON) ditambah tinjauan model yang hanya advisory. QA tidak bisa memverifikasi kebenaran fakta atau bahwa kode berjalan.
- **Anggaran konteks** memakai perkiraan chars/4, bukan tokenizer sebenarnya.
- **Validator skema** hanya subset JSON Schema (type, enum, properties, required, additionalProperties:false, items, panjang/rentang, pattern).
- **Parser frontmatter SKILL.md** hanya mendukung `key: value` dan satu peta bersarang `metadata:`.
- **Parser video** hanya ISO-BMFF (MP4/MOV), tanpa ekstensi `moov` besar (>32 MB ditolak). Parser gambar membaca ≤ 8 MB pertama.
- **Skor lisensi dan risiko repo** adalah heuristik; ada false positive dan false negative.
- **Grant izin** hanya di memori: hilang saat restart. Kebijakan `allow`/`deny` hanya bisa diubah lewat `config/permissions.json`.
- **Tidak ada TLS.** Server berbicara HTTP biasa. Aman di loopback; untuk jaringan, pakai reverse proxy HTTPS.
- **Satu token API bersama**, tanpa rate limiting atau pemisahan pengguna.
- **Tool Python/repo eksternal bukan sandbox.** `python3 -I` dan environment minimal membatasi kebocoran, bukan kemampuan skrip.
- **Key sesi** yang ditempel di UI dikirim ke server lewat HTTP; aman hanya bila koneksi ke server tepercaya (default: localhost). Cara yang disarankan tetap `.env`.

## Pemeriksaan UI
UI diperiksa manual di Chromium headless (desktop 1280 px dan lebar Android 390 px): 8 halaman render tanpa scroll horizontal dan tanpa error konsol; kirim chat, perintah `/tool`, jalankan tool dari UI, dan hubungkan MCP berhasil. Pemeriksaan ini **tidak** otomatis di dalam `npm test` (tes otomatis memeriksa kontrak API dan pola keamanan sumber frontend). Belum diuji di perangkat Android fisik atau Firefox/Safari.
