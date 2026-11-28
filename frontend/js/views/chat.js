import { h, badge, clear, toast, mount } from '../dom.js';
import { api } from '../api.js';

function conversationId() {
  try {
    let id = sessionStorage.getItem('am_conversation');
    if (!id) { id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; sessionStorage.setItem('am_conversation', id); }
    return id;
  } catch { return 'default'; }
}

function assistantMessage(r) {
  const meta = h('div', { class: 'meta' });
  if (r.provider) meta.append(badge(`${r.provider} / ${r.model}`));
  meta.append(badge(r.mode === 'orchestrated' ? 'orkestrasi' : r.mode === 'tool' ? 'tool' : 'satu agent'));
  if (r.qa) meta.append(badge(`QA: ${r.qa.verdict}`, r.qa.verdict === 'pass' ? 'ok' : r.qa.verdict === 'fail' ? 'bad' : 'warn'));
  for (const w of r.warnings ?? []) meta.append(badge(w, 'warn'));
  const box = h('div', { class: 'msg' }, r.text, meta);

  if (r.plan) box.append(h('details', {}, h('summary', { text: 'Rencana & langkah agent' }),
    h('p', { class: 'small', text: `Rencana: ${r.plan.map((p) => p.agent).join(' -> ')}` }),
    r.steps.map((s) => h('div', { class: 'card' },
      h('strong', { text: `${s.agent} (${s.status})` }),
      s.error ? h('p', { class: 'small', text: s.error }) : h('pre', { text: s.text }),
      s.toolCalls?.length ? h('p', { class: 'small muted', text: `Tool: ${s.toolCalls.map((t) => `${t.tool}${t.ok ? '' : ` [${t.error}]`}`).join(', ')}` }) : null)),
    r.qa ? h('div', { class: 'card' }, h('strong', { text: 'Temuan QA' }),
      r.qa.findings.length ? r.qa.findings.map((f) => h('p', { class: 'small', text: `[${f.severity}] ${f.message}` })) : h('p', { class: 'small', text: 'Tidak ada temuan mekanis.' }),
      r.qa.review ? h('pre', { text: r.qa.review.text }) : null) : null));
  const failed = (r.attempts ?? []).filter((a) => !a.ok);
  if (failed.length) box.append(h('details', {}, h('summary', { text: `Percobaan provider yang gagal/dilewati (${failed.length})` }),
    failed.map((a) => h('p', { class: 'small', text: `${a.provider}${a.skipped ? ' (dilewati)' : ''}: ${a.error}` }))));
  return box;
}

export async function render(root) {
  const [{ agents }, { providers }] = await Promise.all([api.agents(), api.providers()]);
  const agentSel = h('select', { id: 'agent' }, h('option', { value: 'auto', text: 'Otomatis (Director)' }), agents.filter((a) => a.id !== 'director').map((a) => h('option', { value: a.id, text: a.name })));
  const providerSel = h('select', { id: 'provider' }, h('option', { value: '', text: 'Default' }), providers.map((p) => h('option', { value: p.id, text: `${p.label}${p.available ? '' : ' (tidak tersedia)'}` })));
  const modelList = h('datalist', { id: 'models' }, [...new Set(providers.flatMap((p) => p.models))].map((m) => h('option', { value: m })));
  const modelInput = h('input', { id: 'model', list: 'models', placeholder: 'Model (opsional)', maxlength: '100' });
  const fallback = h('input', { type: 'checkbox', id: 'fallback', checked: true });
  const list = h('div', { class: 'messages', 'aria-live': 'polite' });
  const input = h('textarea', { id: 'msg', placeholder: 'Tulis pesan. Contoh tool langsung: /tool text_stats {"text":"halo dunia"}', maxlength: '20000' });
  const send = h('button', { class: 'btn', text: 'Kirim' });
  const cid = conversationId();

  providerSel.addEventListener('change', () => {
    const p = providers.find((x) => x.id === providerSel.value);
    modelInput.placeholder = p ? `Model (default: ${p.defaultModel})` : 'Model (opsional)';
  });

  async function submit() {
    const message = input.value.trim();
    if (!message) return;
    list.append(h('div', { class: 'msg user', text: message }));
    input.value = '';
    send.disabled = true;
    const pending = h('div', { class: 'msg muted', text: 'Memproses...' });
    list.append(pending);
    list.scrollTop = list.scrollHeight;
    try {
      const r = await api.chat({ message, agent: agentSel.value, provider: providerSel.value || undefined, model: modelInput.value.trim() || undefined, fallback: fallback.checked, conversationId: cid });
      pending.replaceWith(assistantMessage(r));
    } catch (err) {
      pending.replaceWith(h('div', { class: 'msg error', text: `${err.code ?? 'ERROR'}: ${err.message}` }));
      toast(err.message, 'bad');
    } finally {
      send.disabled = false;
      list.scrollTop = list.scrollHeight;
      input.focus();
    }
  }
  send.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });

  clear(root);
  mount(root, 
    h('h1', { text: 'Chat' }),
    h('div', { class: 'card chat' },
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'agent', text: 'Agent' }), agentSel),
        h('div', {}, h('label', { for: 'provider', text: 'Provider' }), providerSel),
        h('div', { class: 'grow' }, h('label', { for: 'model', text: 'Model' }), modelInput, modelList),
        h('div', {}, h('label', { for: 'fallback', text: 'Fallback' }), fallback)),
      list, input, h('div', { class: 'row' }, send, h('span', { class: 'muted small', text: 'Enter = kirim, Shift+Enter = baris baru' }))));
}
