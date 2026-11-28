#!/usr/bin/env node
/** Runs lint, validate and the test suite for real and writes docs/TEST-REPORT.md from the actual results. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib.js';

const run = (args) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
const started = new Date();

const lint = run(['scripts/lint.js']);
const validate = run(['scripts/validate.js']);
const testFiles = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.js')).sort();
const tests = run(['--test', '--test-reporter=tap', ...testFiles.map((f) => `tests/${f}`)]);

const out = tests.stdout;
const num = (k) => Number(new RegExp(`^# ${k} (\\d+)`, 'm').exec(out)?.[1] ?? NaN);
const summary = { tests: num('tests'), pass: num('pass'), fail: num('fail'), skipped: num('skipped'), durationMs: Math.round(Number(/^# duration_ms ([\d.]+)/m.exec(out)?.[1] ?? NaN)) };

// Per-file results: re-run each file separately for an accurate per-file count.
const perFile = testFiles.map((f) => {
  const r = run(['--test', '--test-reporter=tap', `tests/${f}`]);
  const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, 'm').exec(r.stdout)?.[1] ?? NaN);
  return { file: f, tests: n('tests'), pass: n('pass'), fail: n('fail') };
});
const names = [...out.matchAll(/^(ok|not ok) \d+ - (.+)$/gm)].map((m) => ({ ok: m[1] === 'ok', name: m[2] }));

const allOk = lint.status === 0 && validate.status === 0 && tests.status === 0 && summary.fail === 0;
const md = `# Laporan Pengujian

> Dibuat otomatis oleh \`npm run report\` dari hasil eksekusi nyata. Jangan diedit tangan.

- Waktu: ${started.toISOString()}
- Node: ${process.version} (${process.platform})
- Hasil keseluruhan: **${allOk ? 'LULUS' : 'GAGAL'}**

## Ringkasan

| Pemeriksaan | Hasil | Detail |
|---|---|---|
| Lint (\`scripts/lint.js\`) | ${lint.status === 0 ? 'lulus' : 'GAGAL'} | ${(lint.stdout + lint.stderr).trim().split('\n')[0]} |
| Validasi repo (\`scripts/validate.js\`) | ${validate.status === 0 ? 'lulus' : 'GAGAL'} | ${(validate.stdout + validate.stderr).trim().split('\n').join(' / ')} |
| Tes otomatis (\`node --test\`) | ${tests.status === 0 ? 'lulus' : 'GAGAL'} | ${summary.pass}/${summary.tests} lulus, ${summary.fail} gagal, ${summary.skipped} dilewati, ${summary.durationMs} ms |

## Per file

| File | Tes | Lulus | Gagal |
|---|---|---|---|
${perFile.map((p) => `| \`${p.file}\` | ${p.tests} | ${p.pass} | ${p.fail} |`).join('\n')}

## Daftar tes

${names.map((n) => `- ${n.ok ? '[x]' : '[ ]'} ${n.name}`).join('\n')}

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
- \`repo_clone\` ke GitHub sungguhan dan \`github_repo_info\` ke api.github.com (hanya validasi input/izin dan stub lokal).
- Perilaku UI di browser nyata secara otomatis di dalam \`npm test\` (diperiksa manual, lihat di bawah).
- Beban tinggi, konkurensi berat, dan keamanan terhadap penyerang yang sudah menjalankan kode di mesin yang sama.

## Pemeriksaan manual saat pembangunan (tidak ikut \`npm test\`)

- **UI di Chromium headless** (desktop 1280 px dan lebar Android 390 px): 8 halaman render tanpa scroll horizontal dan tanpa error konsol; kirim chat, perintah \`/tool\`, jalankan tool dari UI, dan hubungkan MCP dari UI berhasil. Pemeriksaan ini menemukan dan memperbaiki dua cacat nyata (teks "null" nyasar di Dashboard; menu samping tidak menempel). Regresi "null" kini dijaga tes statis.
- **Tinjauan keamanan manual** menemukan celah pada \`run_command\` + \`git\` (\`--no-index\` membaca dan \`--output\` menulis di luar workspace). Terbukti dengan exploit, diperbaiki, exploit diulang dan diblokir, ditambah tes regresi.
- Belum diuji: perangkat Android fisik, Firefox/Safari.
`;
fs.writeFileSync(path.join(ROOT, 'docs', 'TEST-REPORT.md'), md);
console.log(`report: ${allOk ? 'PASS' : 'FAIL'} - ${summary.pass}/${summary.tests} tests; written to docs/TEST-REPORT.md`);
process.exit(allOk ? 0 : 1);
