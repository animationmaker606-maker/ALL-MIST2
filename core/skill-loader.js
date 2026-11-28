import fs from 'node:fs';
import path from 'node:path';
import { AMError } from './errors.js';

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function unquote(v) {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
}

/**
 * Parse the YAML subset used by SKILL.md frontmatter: `key: value` scalars and one nested
 * map (`metadata:` with indented `key: value` lines). Returns { data, body }.
 */
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new AMError('SKILL_INVALID', 'SKILL.md must start with --- frontmatter ---');
  const data = {};
  let current = null;
  for (const raw of m[1].split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const nested = /^\s+([A-Za-z0-9_.-]+):\s*(.*)$/.exec(raw);
    if (nested && current) {
      data[current][nested[1]] = unquote(nested[2]);
      continue;
    }
    const top = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(raw);
    if (!top) throw new AMError('SKILL_INVALID', `Cannot parse frontmatter line: ${raw}`);
    if (top[2] === '') {
      data[top[1]] = {};
      current = top[1];
    } else {
      data[top[1]] = unquote(top[2]);
      current = null;
    }
  }
  return { data, body: m[2] };
}

/**
 * Loads Agent Skills (https://agentskills.io format): one folder per skill containing SKILL.md.
 * Only name/description are held in memory for listing; the body is read on demand
 * (progressive disclosure).
 */
export class SkillLoader {
  #skills = new Map();
  errors = [];

  constructor(skillsDir) { this.skillsDir = skillsDir; }

  loadAll() {
    this.#skills.clear();
    this.errors = [];
    if (!fs.existsSync(this.skillsDir)) return this.list();
    for (const entry of fs.readdirSync(this.skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(this.skillsDir, entry.name, 'SKILL.md');
      if (!fs.existsSync(file)) {
        this.errors.push({ skill: entry.name, message: 'missing SKILL.md' });
        continue;
      }
      try {
        const { data } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
        const problems = [];
        if (!data.name || !NAME_RE.test(data.name) || data.name.length > 64) problems.push('name must be lowercase-hyphen, max 64 chars');
        if (data.name !== entry.name) problems.push(`name "${data.name}" must equal folder name "${entry.name}"`);
        if (!data.description || data.description.length > 1024) problems.push('description is required and max 1024 chars');
        if (problems.length) throw new AMError('SKILL_INVALID', problems.join('; '));
        this.#skills.set(data.name, {
          name: data.name,
          description: data.description,
          license: data.license ?? null,
          compatibility: data.compatibility ?? null,
          allowedTools: data['allowed-tools'] ? data['allowed-tools'].split(/\s+/).filter(Boolean) : [],
          metadata: typeof data.metadata === 'object' ? data.metadata : {},
          path: file
        });
      } catch (err) {
        this.errors.push({ skill: entry.name, message: err.message });
      }
    }
    return this.list();
  }

  list() { return [...this.#skills.values()].sort((a, b) => a.name.localeCompare(b.name)); }
  has(name) { return this.#skills.has(name); }
  get(name) { return this.#skills.get(name) ?? null; }

  /** Full instructions (SKILL.md body without frontmatter). */
  getBody(name) {
    const s = this.#skills.get(name);
    if (!s) throw new AMError('NOT_FOUND', `Unknown skill: ${name}`);
    return parseFrontmatter(fs.readFileSync(s.path, 'utf8')).body.trim();
  }

  /** Cross-check allowed-tools against a registry. Returns a list of problems. */
  validateAgainst(registry) {
    const problems = [];
    for (const s of this.list()) {
      for (const t of s.allowedTools) {
        if (!registry.has(t)) problems.push({ skill: s.name, message: `allowed-tools references unknown tool "${t}"` });
      }
    }
    return problems;
  }
}
