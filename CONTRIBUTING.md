# Berkontribusi

## Persiapan
Node.js ≥ 22 dan Python 3. Tidak ada `npm install`. Jalankan `npm run check` sebelum setiap commit; harus lulus (lint + validate + tes).

## Prinsip
1. **Jangan mengklaim yang belum teruji.** Fitur baru butuh tes; keterbatasan dicatat di `docs/LIMITATIONS.md` dan, bila terlihat di UI, di daftar status Dashboard.
2. **Tanpa dependensi runtime** kecuali ada alasan kuat (`npm run validate` akan gagal jika `dependencies` tidak kosong).
3. **Satu jalur untuk tool**: semua kemampuan lewat `ToolRegistry` (validasi skema, izin, timeout).
4. **Rahasia tidak pernah masuk repo.** Hanya nama variabel env di `config/`; nilai di `.env`.
5. **Frontend**: bangun DOM dengan helper `h()`/`mount()` (bukan HTML string); semua panggilan API lewat `frontend/js/api.js` dan harus punya route backend (dijaga `tests/frontend.test.js`).

## Menambah tool
Definisi wajib: `name` (`^[a-z][a-z0-9_]{1,63}$`), `description`, `inputSchema`, `outputSchema`, `permissions` (dari `fs.read fs.write network exec mcp`), `handler`, `docs`, `source`. Daftarkan di `tools/index.js` (atau manifest Python / `config/api-tools.json`), tambahkan baris di `docs/TOOLS.md`, dan tulis tes (jalur sukses, input tidak valid, izin ditolak).

## Menambah skill
Folder `skills/<nama>/SKILL.md` dengan frontmatter `name` (sama dengan nama folder, huruf kecil-tanda hubung), `description` (≤ 1024), opsional `allowed-tools` (harus nama tool yang ada). Tulis bagian "apa yang berfungsi" dan "apa yang TIDAK ada". Jangan menjanjikan kemampuan yang tool-nya belum ada.

## Menambah provider
Entri baru di `config/providers.json`. Untuk API yang kompatibel OpenAI cukup `type: "openai-compatible"`. Untuk API lain, buat kelas turunan `Provider` di `providers/` dan daftarkan di `providers/index.js`, plus tes terhadap stub (lihat `tests/providers.test.js`).

## Menyertakan kode pihak lain
Ikuti `docs/EXTERNAL-REPOS.md`: periksa lisensi, pertahankan atribusi dan file lisensi, jangan hapus provenance/watermark.

## Commit
Pesan ringkas dalam bentuk perintah ("Tambah tool X"). Satu perubahan logis per commit.
