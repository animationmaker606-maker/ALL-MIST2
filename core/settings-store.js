import fs from 'node:fs';
import path from 'node:path';
import { AMError } from './errors.js';
import { validate } from './schema.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    defaultProvider: { type: 'string', maxLength: 32 },
    defaultModel: { type: ['string', 'null'], maxLength: 100 },
    fallbackOrder: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 32 } },
    providerModels: { type: 'object' },
    providerEnabled: { type: 'object' }
  }
};

/** User-editable runtime settings persisted to data/settings.json. Contains no secrets. */
export class SettingsStore {
  #data = {};

  constructor(file = null) {
    this.file = file;
    if (file && fs.existsSync(file)) {
      try { this.#data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.#data = {}; }
    }
  }

  get() { return structuredClone(this.#data); }

  update(patch) {
    const merged = { ...this.#data, ...patch };
    const r = validate(SCHEMA, merged);
    if (!r.valid) throw new AMError('INVALID_INPUT', r.errors.join('; '));
    for (const key of ['providerModels', 'providerEnabled']) {
      for (const [k, v] of Object.entries(merged[key] ?? {})) {
        if (!/^[a-z][a-z0-9_-]{0,31}$/.test(k)) throw new AMError('INVALID_INPUT', `Invalid provider id in ${key}: ${k}`);
        if (key === 'providerModels' && (typeof v !== 'string' || v.length > 100)) throw new AMError('INVALID_INPUT', `providerModels.${k} must be a string`);
        if (key === 'providerEnabled' && typeof v !== 'boolean') throw new AMError('INVALID_INPUT', `providerEnabled.${k} must be boolean`);
      }
    }
    this.#data = merged;
    this.#persist();
    return this.get();
  }

  #persist() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.#data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}
