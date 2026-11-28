import { h, clear, badge, toast } from './dom.js';
import { api, ApiError, getToken, setToken } from './api.js';
import { render as dashboard } from './views/dashboard.js';
import { render as chat } from './views/chat.js';
import { render as tools } from './views/tools.js';
import { render as skills } from './views/skills.js';
import { render as repos } from './views/repos.js';
import { render as tasks } from './views/tasks.js';
import { renderSettings, renderApiConfig } from './views/settings.js';

const ROUTES = [
  ['dashboard', 'Dashboard', dashboard],
  ['chat', 'Chat', chat],
  ['tools', 'Tools & MCP', tools],
  ['skills', 'Skills', skills],
  ['repos', 'Repository', repos],
  ['tasks', 'Riwayat task', tasks],
  ['api', 'Konfigurasi API', renderApiConfig],
  ['settings', 'Pengaturan', renderSettings]
];

const view = document.getElementById('view');
const nav = document.getElementById('nav');
let renderToken = 0;

function tokenForm(message) {
  const input = h('input', { type: 'password', placeholder: 'API token', autocomplete: 'off', 'aria-label': 'API token' });
  const form = h('form', { class: 'card' },
    h('h1', { text: 'Token diperlukan' }), h('p', { text: message }), h('div', { class: 'row' }, input, h('button', { class: 'btn', type: 'submit', text: 'Masuk' })));
  form.addEventListener('submit', (e) => { e.preventDefault(); setToken(input.value.trim()); route(); });
  return form;
}

async function refreshStatus() {
  const badgeBox = document.getElementById('status-badge');
  const banner = document.getElementById('banner');
  try {
    const s = await api.state();
    clear(badgeBox);
    badgeBox.append(s.mockActive ? 'MOCK' : (s.defaultProvider ?? '-'));
    badgeBox.className = `badge ${s.mockActive ? 'warn' : 'ok'}`;
    banner.classList.toggle('hidden', !s.mockActive);
    banner.textContent = s.mockActive ? 'Belum ada provider AI nyata. Jawaban yang tampil berasal dari provider MOCK (bukan AI). Atur API key di Konfigurasi API atau file .env.' : '';
  } catch { badgeBox.textContent = 'offline'; badgeBox.className = 'badge bad'; }
}

async function route() {
  const key = (location.hash.replace(/^#\/?/, '') || 'dashboard');
  const entry = ROUTES.find(([k]) => k === key) ?? ROUTES[0];
  const mine = ++renderToken;
  clear(nav);
  for (const [k, label] of ROUTES) nav.append(h('a', { href: `#/${k}`, text: label, 'aria-current': k === entry[0] ? 'page' : null }));
  clear(view);
  try {
    const holder = h('div', {});
    await entry[2](holder);
    if (mine !== renderToken) return;
    view.append(holder);
    refreshStatus();
  } catch (err) {
    if (mine !== renderToken) return;
    clear(view);
    if (err instanceof ApiError && err.status === 401) { view.append(tokenForm(getToken() ? 'Token salah.' : 'Server ini dilindungi token API.')); return; }
    view.append(h('div', { class: 'card' }, h('h2', { text: 'Gagal memuat halaman' }), h('p', { text: err.message }), badge(err.code ?? 'ERROR', 'bad')));
    toast(err.message, 'bad');
  }
}

window.addEventListener('hashchange', route);
route();
