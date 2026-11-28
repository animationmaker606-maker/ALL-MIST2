# Keamanan

## Melaporkan kerentanan
Buka *security advisory* privat di repository GitHub proyek ini (Security → Report a vulnerability), atau hubungi pemelihara secara privat. Jangan membuka issue publik berisi detail eksploit.

## Model ancaman
AM dirancang untuk **satu operator tepercaya** yang menjalankannya di mesin sendiri. Ancaman yang ditangani: situs web jahat yang mencoba menyuruh server lokal Anda, input model/tool yang berisi instruksi atau markup berbahaya, kode repository eksternal yang tidak tepercaya, dan kebocoran API key. **Bukan** ancaman yang ditangani: penyerang yang sudah menjalankan kode di mesin yang sama, atau banyak pengguna yang saling tidak percaya.

## Kontrol yang diterapkan (semua dicakup tes otomatis)

| Area | Kontrol |
|---|---|
| API key | Hanya dari variabel env server (atau memori proses untuk key sesi). Tidak pernah dikirim ke browser, ditulis ke disk, atau muncul di respons API; `.env` ada di `.gitignore`; error provider dan log diredaksi |
| Jaringan server | Bind `127.0.0.1` default; bind lain **wajib** `AM_API_TOKEN` (perbandingan waktu-konstan); tanpa token: header `Host` harus loopback (anti DNS-rebinding) dan `Origin` harus sama dengan `Host` pada request non-GET (anti CSRF) |
| Browser | CSP ketat (`default-src 'self'`, tanpa inline), `X-Frame-Options: DENY`, `nosniff`; DOM dibangun dengan `textContent` — tidak ada `innerHTML`/`eval` |
| File | Semua tool file dikurung di `workspace/`; `..`, path absolut, NUL, dan symlink keluar ditolak (termasuk untuk file yang belum ada) |
| Eksekusi | Izin `exec` default "ask"; tanpa shell; allow-list perintah + subcommand; skrip harus di workspace; environment minimal; timeout dan batas output |
| Jaringan keluar | Izin `network` default "ask"; hanya HTTPS; allow-list host; redirect tidak diikuti; batas ukuran; tanpa kredensial di URL |
| MCP | Server non-bundled butuh izin `mcp`; proses tidak mewarisi env induk |
| Repo eksternal | Tidak ada eksekusi otomatis; registrasi hanya bila `vetted:true` + lisensi tercatat + path di workspace; analisis statis tidak mengikuti symlink dan tidak mencetak nilai rahasia |
| Input | Semua body JSON divalidasi (tipe, panjang, pola); body maks 1 MB; error internal tidak membocorkan stack/path |
| Provenance | Tool gambar/video hanya *melaporkan* EXIF/XMP/C2PA; tidak ada kode yang menghapus metadata |

## Risiko sisa yang perlu Anda ketahui
- Jika Anda meng-grant `exec` dan mengizinkan agent menjalankan skrip, skrip itu berjalan dengan hak user OS Anda. Allow-list bukan sandbox.
- Prompt injection: isi file, respons API, dan hasil tool bisa memuat instruksi yang mencoba membajak model. Mitigasi: hasil tool dibungkus sebagai data, agent hanya punya tool yang relevan, dan operasi berbahaya butuh grant manual. Mitigasi ini mengurangi, tidak menghilangkan, risikonya. Jangan grant `fs.write`/`exec`/`network` saat memproses konten yang tidak Anda percayai.
- Tanpa TLS dan tanpa rate limiting. Jangan ekspos ke internet.
- Pemindai repo berbasis pola; tidak menjamin keamanan.
