import { h, badge, clear, toast, mount } from '../dom.js';
import { api } from '../api.js';

const reload = async (root, fn) => { clear(root); await fn(root); };

/** Pengaturan: provider default, fallback, model per provider, aktif/nonaktif, dan izin sesi. */
export async function renderSettings(root) {
  const [{ settings, defaults }, { providers, fallbackOrder, defaultProvider }, { permissions }] = await Promise.all([api.settings(), api.providers(), api.permissions()]);
  const defSel = h('select', {}, h('option', { value: 'auto', text: 'auto (provider nyata pertama yang tersedia)' }), providers.map((p) => h('option', { value: p.id, text: p.label })));
  defSel.value = settings.defaultProvider ?? defaults.defaultProvider ?? 'auto';
  const order = h('input', { value: (settings.fallbackOrder ?? fallbackOrder).join(', '), class: 'grow', 'aria-label': 'Urutan fallback' });
  const models = new Map();
  const enabled = new Map();

  const save = async () => {
    try {
      await api.saveSettings({
        defaultProvider: defSel.value,
        fallbackOrder: order.value.split(',').map((s) => s.trim()).filter(Boolean),
        providerModels: Object.fromEntries([...models].filter(([, el]) => el.value.trim()).map(([id, el]) => [id, el.value.trim()])),
        providerEnabled: Object.fromEntries([...enabled].map(([id, el]) => [id, el.checked]))
      });
      toast('Pengaturan disimpan', 'ok');
      await reload(root, renderSettings);
    } catch (err) { toast(err.message, 'bad'); }
  };

  const perm = (p) => {
    const b = h('button', { class: `btn small ${p.allowed ? 'secondary' : ''}`, text: p.allowed ? 'Cabut' : 'Izinkan', disabled: p.mode === 'deny' || p.mode === 'allow' });
    b.addEventListener('click', async () => {
      try { p.allowed ? await api.revoke(p.permission) : await api.grant(p.permission); } catch (err) { toast(err.message, 'bad'); }
      await reload(root, renderSettings);
    });
    return h('tr', {}, h('td', {}, h('code', { text: p.permission })), h('td', { text: p.policy }), h('td', {}, badge(p.allowed ? 'diizinkan' : 'diblokir', p.allowed ? 'ok' : 'warn')), h('td', {}, b));
  };

  mount(root, 
    h('h1', { text: 'Pengaturan' }),
    h('div', { class: 'card' }, h('h2', { text: 'Model & fallback' }),
      h('p', { class: 'muted small', text: `Provider default saat ini: ${defaultProvider ?? '(tidak ada)'}. Provider mock tidak pernah dipakai sebagai fallback otomatis.` }),
      h('label', { text: 'Provider default' }), defSel,
      h('label', { text: 'Urutan fallback (id dipisah koma)' }), h('div', { class: 'row' }, order),
      h('h3', { text: 'Per provider' }),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Provider', 'Aktif', 'Model default'].map((t) => h('th', { text: t })))),
        h('tbody', {}, providers.map((p) => {
          const m = h('input', { value: settings.providerModels?.[p.id] ?? '', placeholder: p.defaultModel, maxlength: '100' });
          const e = h('input', { type: 'checkbox', checked: p.enabled, 'aria-label': `Aktifkan ${p.label}` });
          models.set(p.id, m); enabled.set(p.id, e);
          return h('tr', {}, h('td', { text: p.label }), h('td', {}, e), h('td', {}, m));
        })))),
      h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Simpan', onClick: save }))),
    h('div', { class: 'card' }, h('h2', { text: 'Izin (berlaku untuk sesi server ini)' }),
      h('p', { class: 'muted small', text: 'Kebijakan dasar ada di config/permissions.json. "ask" = diblokir sampai Anda mengizinkan di sini; izin hilang saat server di-restart. "allow"/"deny" tidak bisa diubah dari UI.' }),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Izin', 'Kebijakan', 'Status', ''].map((t) => h('th', { text: t })))), h('tbody', {}, permissions.map(perm))))));
}

/** Konfigurasi API: status key per provider, key sesi (hanya di memori server), tes koneksi. */
export async function renderApiConfig(root) {
  const { providers } = await api.providers();
  mount(root, 
    h('h1', { text: 'Konfigurasi API' }),
    h('div', { class: 'card' },
      h('p', { text: 'Cara yang disarankan: isi key di file .env pada server (lihat .env.example). Key tidak pernah dikirim ke browser.' }),
      h('p', { class: 'muted small', text: 'Alternatif: tempel key di bawah untuk sesi ini. Key disimpan HANYA di memori proses server (tidak ditulis ke disk, tidak ditampilkan kembali) dan hilang saat server restart. Pakai hanya jika Anda mempercayai koneksi ke server ini (default: localhost).' })),
    providers.map((p) => {
      const key = h('input', { type: 'password', autocomplete: 'off', placeholder: 'API key', 'aria-label': `API key ${p.label}`, class: 'grow' });
      const result = h('div', { class: 'small' });
      const act = async (fn, okMsg) => { try { await fn(); toast(okMsg, 'ok'); await reload(root, renderApiConfig); } catch (err) { toast(err.message, 'bad'); } };
      const test = h('button', { class: 'btn small secondary', text: 'Tes koneksi' });
      test.addEventListener('click', async () => {
        test.disabled = true; clear(result); result.append('Menguji...');
        try {
          const r = await api.testProvider(p.id);
          clear(result);
          result.append(badge(r.ok ? `berhasil (${r.latencyMs} ms)` : 'gagal', r.ok ? (r.mock ? 'warn' : 'ok') : 'bad'), r.ok ? (r.mock ? ' mock: bukan AI nyata' : ` ${r.model}`) : ` ${r.error}`);
        } catch (err) { toast(err.message, 'bad'); } finally { test.disabled = false; }
      });
      return h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h2', { text: p.label }), badge(p.type), badge(p.available ? 'tersedia' : p.enabled ? 'belum dikonfigurasi' : 'nonaktif', p.available ? 'ok' : 'warn'), badge(`key: ${p.keySource}`)),
        h('p', { class: 'small muted', text: `${p.baseUrl ?? 'tanpa URL'} - env: ${p.apiKeyEnv ?? '-'} - model default: ${p.defaultModel}. ${p.notes}` }),
        p.type === 'mock' || p.apiKeyEnv === null ? null : h('div', { class: 'row' }, key,
          h('button', { class: 'btn small', text: 'Pakai untuk sesi ini', onClick: () => key.value.trim() ? act(() => api.setKey(p.id, key.value.trim()), 'Key disimpan di memori server') : toast('Isi key dulu', 'bad') }),
          p.keySource === 'session' ? h('button', { class: 'btn small danger', text: 'Hapus key sesi', onClick: () => act(() => api.clearKey(p.id), 'Key sesi dihapus') }) : null),
        h('div', { class: 'row' }, test, result));
    }));
}
