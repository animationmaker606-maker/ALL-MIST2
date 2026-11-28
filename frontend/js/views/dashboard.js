import { h, badge, mount } from '../dom.js';
import { api } from '../api.js';

// Honest implementation status. Update this list together with docs/LIMITATIONS.md.
const FEATURES = [
  ['Model router + fallback', 'ok', 'Berfungsi. Diuji terhadap server stub lokal; belum diuji ke API penyedia sungguhan.'],
  ['Orkestrasi multi-agent', 'ok', 'Berfungsi. Perencana berbasis kata kunci (bukan LLM planner).'],
  ['Tool registry, MCP stdio, Python, API deklaratif', 'ok', 'Berfungsi dan diuji.'],
  ['Agent Skills (SKILL.md)', 'ok', 'Berfungsi sebagai instruksi + allowed-tools; bukan kode.'],
  ['Analisis repository GitHub', 'ok', 'Statis dan read-only; pola risiko dapat terlewat.'],
  ['Inspeksi file, gambar, video (metadata)', 'warn', 'Hanya metadata/header. Tidak memahami isi gambar atau video.'],
  ['Pemahaman isi gambar (vision)', 'bad', 'Belum diimplementasi.'],
  ['Analisis isi video / transkripsi', 'bad', 'Belum diimplementasi.'],
  ['Pencarian web umum', 'bad', 'Belum diimplementasi. Hanya host pada allow-list.'],
  ['Streaming respons', 'bad', 'Belum diimplementasi.'],
  ['Function-calling native provider', 'bad', 'Belum diimplementasi; memakai blok am-tool berbasis teks.'],
  ['MCP resources, prompts, transport HTTP', 'bad', 'Belum diimplementasi.'],
  ['Akun multi-pengguna', 'bad', 'Belum diimplementasi; hanya satu token API opsional.']
];
const label = { ok: 'Berfungsi', warn: 'Sebagian', bad: 'Belum' };

export async function render(root) {
  const [state, health] = await Promise.all([api.state(), api.health()]);
  const stat = (num, text) => h('div', { class: 'card stat' }, h('div', { class: 'num', text: String(num) }), h('div', { class: 'muted', text }));

  mount(root, 
    h('h1', { text: 'Dashboard' }),
    h('div', { class: 'grid' },
      stat(state.counts.tools, 'Tools'), stat(state.counts.skills, 'Skills'), stat(state.counts.agents, 'Agents'),
      stat(state.counts.tasks, 'Task'), stat(state.counts.mcpServers, 'MCP server')),
    h('div', { class: 'card' },
      h('h2', { text: 'Model' }),
      h('p', {}, 'Provider default: ', h('strong', { text: state.defaultProvider ?? '(tidak ada)' }), ' ',
        state.mockActive ? badge('MOCK - bukan AI nyata', 'warn') : badge('provider nyata', 'ok')),
      h('div', { class: 'row' }, state.providers.map((p) =>
        badge(`${p.label}: ${p.available ? 'tersedia' : p.enabled ? 'tanpa API key' : 'nonaktif'}`, p.available && p.type !== 'mock' ? 'ok' : ''))),
      h('p', { class: 'muted small', text: `Server ${health.name} v${health.version}` })),
    h('div', { class: 'card' },
      h('h2', { text: 'Izin sesi' }),
      h('div', { class: 'row' }, state.permissions.map((p) => badge(`${p.permission}: ${p.allowed ? 'diizinkan' : p.mode === 'deny' ? 'ditolak' : 'butuh izin'}`, p.allowed ? 'ok' : 'warn')))),
    (state.skillErrors.length || state.skillToolProblems.length) ? h('div', { class: 'card' },
      h('h2', { text: 'Masalah skill' }),
      [...state.skillErrors, ...state.skillToolProblems].map((e) => h('p', { class: 'small', text: `${e.skill}: ${e.message}` }))) : null,
    h('div', { class: 'card' },
      h('h2', { text: 'Status fitur' }),
      h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', { text: 'Fitur' }), h('th', { text: 'Status' }), h('th', { text: 'Catatan' }))),
        h('tbody', {}, FEATURES.map(([name, kind, note]) => h('tr', {}, h('td', { text: name }), h('td', {}, badge(label[kind], kind)), h('td', { class: 'muted', text: note }))))))));
}
