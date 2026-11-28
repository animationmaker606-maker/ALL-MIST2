# Memakai repository GitHub eksternal

Prinsip: **kode eksternal tidak pernah diunduh-dan-dijalankan otomatis.** AM menyediakan alat bantu untuk memeriksa, tetapi keputusan mempercayai ada di tangan manusia.

## Alur

1. **Metadata** — Repository manager → *Info GitHub*, atau tool `github_repo_info`. Perhatikan lisensi, `archived`, tanggal push terakhir.
2. **Unduh (tanpa eksekusi)** — *Clone (dangkal)* / `repo_clone`. Butuh izin `exec` + `network`; hanya `https://github.com/<owner>/<repo>`; hook git dimatikan; tujuan `workspace/repos/<owner>__<repo>`.
3. **Analisis statis** — *Analisis* / `repo_analyze`. Melaporkan struktur, lisensi (heuristik), dependensi, skrip lifecycle npm, pola berisiko (pipe-to-shell, `child_process`/`eval`, `os.system`/`pickle`, `.env` ter-commit, kredensial). Tidak menjalankan apa pun dari repo; tidak mengikuti symlink.
4. **Baca sendiri** — README, file lisensi, dan kode yang akan dipakai. Pemindai berbasis pola dan **akan melewatkan** kode yang di-obfuskasi atau berbahaya secara logika; laporan bersih ≠ aman.
5. **Putuskan** — Tanpa lisensi berarti tidak ada izin memakai kodenya. Lisensi copyleft (GPL/AGPL/LGPL) dapat membebani proyek ini. Hasil deteksi lisensi bukan nasihat hukum.
6. **Vetting dan registrasi** — tambahkan entri di `config/external-tools.json`, lalu restart:

```json
{
  "entries": [{
    "id": "contoh",
    "repoUrl": "https://github.com/owner/repo",
    "license": "MIT",
    "commit": "<sha yang Anda tinjau>",
    "vetted": true,
    "localPath": "repos/owner__repo",
    "tools": [{
      "name": "ringkas",
      "description": "Meringkas teks (dari repo eksternal).",
      "command": "python3",
      "script": "tools/summarize.py",
      "inputSchema": { "type": "object", "required": ["text"], "properties": { "text": { "type": "string" } } },
      "outputSchema": { "type": "object", "required": ["summary"] },
      "docs": "Input: {text}. Output: {summary}."
    }]
  }]
}
```

## Syarat registrasi (ditegakkan kode)

Entri hanya didaftarkan bila: `vetted === true`, `license` dan `repoUrl` terisi, `localPath` ada **di dalam workspace**, `command` ∈ {`node`, `python3`}, dan `script` berada di dalam folder repo tersebut. Entri yang gagal dilewati dengan alasan, ditampilkan di Repository manager.

Tool terdaftar sebagai `ext_<id>_<nama>`, selalu butuh izin `exec` di setiap pemanggilan, menerima input JSON via stdin, mengembalikan JSON via stdout, berjalan dengan environment minimal (tanpa API key), dan deskripsinya memuat sumber + lisensi.

## Atribusi dan lisensi

- Pertahankan file `LICENSE`/`NOTICE` dan header hak cipta asli. Jika Anda menyalin berkas ke repo ini, taruh di folder sendiri dengan lisensinya dan catat di `NOTICE`.
- Jangan menghapus metadata provenance atau watermark milik pihak lain.
- Satu-satunya jaminan yang bisa diberikan alat ini: tidak ada yang berjalan sebelum Anda mem-vetting. Keamanan kode yang Anda setujui menjadi tanggung jawab Anda.

## Status

`config/external-tools.json` **kosong** secara bawaan; tidak ada repository eksternal yang dipercaya atau diintegrasikan dalam rilis ini. `repo_clone` terhadap GitHub sungguhan belum diuji di lingkungan pembangunan (tanpa jaringan); logika validasi URL/izin dan analisis diuji secara lokal.
