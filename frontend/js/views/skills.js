import { h, badge, clear, toast, mount } from '../dom.js';
import { api } from '../api.js';

export async function render(root) {
  const { skills, errors, toolProblems } = await api.skills();
  const detail = h('div', { class: 'card hidden' });

  async function show(name) {
    try {
      const { skill, body } = await api.skill(name);
      clear(detail);
      detail.classList.remove('hidden');
      mount(detail, h('h2', { text: skill.name }), h('p', { text: skill.description }),
        h('div', { class: 'row' }, badge(`status: ${skill.metadata.status ?? 'n/a'}`, skill.metadata.status === 'prompt-only' ? '' : 'ok'),
          skill.allowedTools.map((t) => badge(t, 'warn'))),
        h('p', { class: 'small muted', text: `Kompatibilitas: ${skill.compatibility ?? '-'} - Lisensi: ${skill.license ?? '-'}` }),
        h('pre', { text: body }));
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { toast(err.message, 'bad'); }
  }

  mount(root, 
    h('h1', { text: 'Skill manager' }),
    (errors.length || toolProblems.length) ? h('div', { class: 'card' }, h('h2', { text: 'Masalah' }), [...errors, ...toolProblems].map((e) => h('p', { class: 'small', text: `${e.skill}: ${e.message}` }))) : null,
    h('p', { class: 'muted', text: 'Skill dimuat dari folder skills/ (format Agent Skills). Menambah skill = menambah folder dengan SKILL.md; tidak perlu membangun ulang sistem. Restart server untuk memuat ulang.' }),
    h('div', { class: 'grid' }, skills.map((s) => h('div', { class: 'card clickable', tabindex: '0', onClick: () => show(s.name), onKeydown: (e) => { if (e.key === 'Enter') show(s.name); } },
      h('h2', { text: s.name }), h('p', { class: 'small muted', text: s.description }), badge(s.metadata.status ?? 'n/a')))),
    detail);
}
