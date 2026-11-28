import { h, badge, clear, json, toast, mount } from '../dom.js';
import { api } from '../api.js';

export async function render(root) {
  const [{ tools }, { servers }] = await Promise.all([api.tools(), api.mcp()]);
  const detail = h('div', { class: 'card hidden' });

  function show(tool) {
    clear(detail);
    detail.classList.remove('hidden');
    const input = h('textarea', { spellcheck: 'false' });
    input.value = '{}';
    const out = h('div', {});
    const run = h('button', { class: 'btn', text: 'Jalankan', onClick: async () => {
      let parsed;
      try { parsed = JSON.parse(input.value || '{}'); } catch { toast('Input bukan JSON valid', 'bad'); return; }
      run.disabled = true;
      clear(out);
      try {
        const r = await api.invokeTool(tool.name, parsed);
        mount(out, badge(r.ok ? `ok (${r.durationMs} ms)` : `gagal: ${r.error.code}`, r.ok ? 'ok' : 'bad'), json(r.ok ? r.output : r.error));
      } catch (err) { toast(err.message, 'bad'); } finally { run.disabled = false; }
    } });
    mount(detail, 
      h('h2', { text: tool.name }), h('p', { text: tool.description }), h('p', { class: 'small muted', text: tool.docs }),
      h('div', { class: 'row' }, badge(tool.source), tool.permissions.length ? tool.permissions.map((p) => badge(p, 'warn')) : badge('tanpa izin khusus', 'ok')),
      h('details', {}, h('summary', { text: 'Skema input / output' }), h('h3', { text: 'Input' }), json(tool.inputSchema), h('h3', { text: 'Output' }), json(tool.outputSchema)),
      h('h3', { text: 'Coba jalankan (izin tetap ditegakkan server)' }), input, h('div', { class: 'row' }, run), out);
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function toggle(s, connect) {
    try { connect ? await api.mcpConnect(s.name) : await api.mcpDisconnect(s.name); toast(connect ? 'MCP terhubung' : 'MCP diputus', 'ok'); }
    catch (err) { toast(err.message, 'bad'); }
    clear(root); await render(root);
  }

  mount(root, 
    h('h1', { text: 'Tool manager' }),
    h('div', { class: 'card' }, h('h2', { text: 'MCP servers' }),
      servers.length ? servers.map((s) => h('div', { class: 'row' },
        h('strong', { text: s.name }), badge(s.trust), badge(s.connected ? 'terhubung' : 'terputus', s.connected ? 'ok' : ''),
        h('span', { class: 'muted small grow', text: s.description }),
        s.enabled ? h('button', { class: 'btn small secondary', text: s.connected ? 'Putuskan' : 'Hubungkan', onClick: () => toggle(s, !s.connected) }) : badge('nonaktif', 'warn'))) : h('p', { class: 'muted', text: 'Belum ada MCP server di config/mcp.json.' })),
    h('div', { class: 'card' }, h('h2', { text: `Tools (${tools.length})` }),
      h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Nama', 'Sumber', 'Izin', 'Deskripsi'].map((t) => h('th', { text: t })))),
        h('tbody', {}, tools.map((t) => h('tr', { class: 'clickable', tabindex: '0', onClick: () => show(t), onKeydown: (e) => { if (e.key === 'Enter') show(t); } },
          h('td', {}, h('code', { text: t.name })), h('td', { text: t.source }), h('td', { text: t.permissions.join(', ') || '-' }), h('td', { class: 'muted', text: t.description }))))))),
    detail);
}
