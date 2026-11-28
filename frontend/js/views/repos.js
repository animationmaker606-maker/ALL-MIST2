import { h, badge, clear, json, toast, mount } from '../dom.js';
import { api } from '../api.js';

const sev = { high: 'bad', medium: 'warn', low: '', info: '' };

function report(r) {
  return h('div', {},
    h('div', { class: 'row' }, badge(`${r.fileCount} file`), badge(`lisensi: ${r.license.spdx ?? r.license.category}`, r.license.category === 'permissive' || r.license.category === 'public-domain' ? 'ok' : 'warn'),
      badge(r.readme ? 'README ada' : 'tanpa README', r.readme ? 'ok' : 'warn'), badge('tidak aman dijalankan otomatis', 'warn')),
    r.notes.map((n) => h('p', { class: 'small', text: n })),
    h('h3', { text: `Temuan risiko (${r.risks.length})` }),
    r.risks.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {}, r.risks.slice(0, 60).map((x) =>
      h('tr', {}, h('td', {}, badge(x.severity, sev[x.severity])), h('td', {}, h('code', { text: x.file })), h('td', { text: `${x.rule}: ${x.detail}` })))))) : h('p', { class: 'muted small', text: 'Tidak ada temuan dari pola yang diperiksa (ini bukan bukti aman).' }),
    h('details', {}, h('summary', { text: 'Dependensi & bahasa' }), json({ dependencies: r.dependencies, languages: r.languages, manifests: r.manifests })));
}

export async function render(root) {
  const { cloned, external, externalReport } = await api.repos();
  const out = h('div', { class: 'card hidden' });
  const url = h('input', { placeholder: 'https://github.com/owner/repo', maxlength: '300', class: 'grow' });

  const call = async (btn, fn, title) => {
    btn.disabled = true;
    try {
      const r = await fn();
      clear(out); out.classList.remove('hidden');
      mount(out, h('h2', { text: title }));
      if (r.ok === false) mount(out, badge(`gagal: ${r.error.code}`, 'bad'), h('p', { text: r.error.message }));
      else if (title.startsWith('Analisis')) mount(out, report(r.output));
      else mount(out, json(r.output));
      out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { toast(err.message, 'bad'); } finally { btn.disabled = false; }
  };

  const info = h('button', { class: 'btn secondary', text: 'Info GitHub (API)' });
  const clone = h('button', { class: 'btn', text: 'Clone (dangkal)' });
  info.addEventListener('click', () => call(info, () => api.repoInfo(url.value.trim()), 'Info repository'));
  clone.addEventListener('click', async () => { await call(clone, () => api.cloneRepo(url.value.trim()), 'Hasil clone'); clear(root); await render(root); });

  mount(root, 
    h('h1', { text: 'Repository manager' }),
    h('div', { class: 'card' }, h('h2', { text: 'Tambah repository GitHub' }),
      h('p', { class: 'muted small', text: 'Clone hanya mengunduh file ke workspace/repos; tidak ada kode yang dijalankan. Butuh izin "exec" dan "network" (Pengaturan > Izin). Periksa lisensi dan hasil analisis sebelum memakai apa pun.' }),
      h('div', { class: 'row' }, url, info, clone)),
    h('div', { class: 'card' }, h('h2', { text: `Repository ter-clone (${cloned.length})` }),
      cloned.length ? cloned.map((name) => h('div', { class: 'row' }, h('code', { class: 'grow', text: name }),
        (() => { const b = h('button', { class: 'btn small', text: 'Analisis' }); b.addEventListener('click', () => call(b, () => api.analyzeRepo(name), `Analisis ${name}`)); return b; })()))
        : h('p', { class: 'muted', text: 'Belum ada.' })),
    out,
    h('div', { class: 'card' }, h('h2', { text: 'Tool dari repository eksternal (ter-vetting)' }),
      external.length ? external.map((e) => h('div', { class: 'row' }, h('strong', { text: e.id }), badge(e.vetted ? 'vetted' : 'belum vetted', e.vetted ? 'ok' : 'warn'), badge(e.license ?? 'tanpa lisensi', e.license ? '' : 'bad'), h('span', { class: 'muted small', text: e.repoUrl ?? '' })))
        : h('p', { class: 'muted', text: 'Kosong. Tidak ada kode eksternal yang dipercaya sampai Anda mem-vetting-nya (docs/EXTERNAL-REPOS.md).' }),
      externalReport.skipped.length ? externalReport.skipped.map((s) => h('p', { class: 'small', text: `Dilewati ${s.id}: ${s.reason}` })) : null));
}
