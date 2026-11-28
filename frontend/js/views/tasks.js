import { h, badge, clear, json, toast, mount } from '../dom.js';
import { api } from '../api.js';

const kind = { completed: 'ok', failed: 'bad', running: 'warn' };

export async function render(root) {
  const { tasks } = await api.tasks();
  const detail = h('div', { class: 'card hidden' });

  async function show(id) {
    try {
      const { task } = await api.task(id);
      clear(detail); detail.classList.remove('hidden');
      mount(detail, h('h2', { text: task.title }), h('div', { class: 'row' }, badge(task.status, kind[task.status]), badge(`agent: ${task.agent}`), badge(task.createdAt)),
        task.error ? h('p', { text: `${task.error.code}: ${task.error.message}` }) : null,
        h('h3', { text: 'Langkah' }), task.steps.length ? json(task.steps) : h('p', { class: 'muted', text: 'Tidak ada.' }),
        task.result ? [h('h3', { text: 'Hasil' }), json(task.result)] : null);
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { toast(err.message, 'bad'); }
  }

  mount(root, 
    h('h1', { text: 'Riwayat task' }),
    h('div', { class: 'card' }, tasks.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Waktu', 'Task', 'Agent', 'Status', 'Langkah'].map((t) => h('th', { text: t })))),
      h('tbody', {}, tasks.map((t) => h('tr', { class: 'clickable', tabindex: '0', onClick: () => show(t.id), onKeydown: (e) => { if (e.key === 'Enter') show(t.id); } },
        h('td', { class: 'small', text: new Date(t.createdAt).toLocaleString() }), h('td', { text: t.title }), h('td', { text: t.agent }), h('td', {}, badge(t.status, kind[t.status])), h('td', { text: String(t.stepCount) })))))) :
      h('p', { class: 'muted', text: 'Belum ada task. Kirim pesan di Chat untuk memulai.' })),
    detail);
}
