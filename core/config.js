import fs from 'node:fs';
import path from 'node:path';
import { AMError } from './errors.js';
import { validate } from './schema.js';

/** Parse KEY=VALUE lines (no interpolation). */
export function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = val;
  }
  return out;
}

/** Load a .env file into `env` without overriding variables that are already set. Returns loaded key names. */
export function loadEnvFile(file, env = process.env) {
  if (!fs.existsSync(file)) return [];
  const loaded = [];
  for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(file, 'utf8')))) {
    if (env[k] === undefined && v !== '') {
      env[k] = v;
      loaded.push(k);
    }
  }
  return loaded;
}

export function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new AMError('CONFIG_INVALID', `Cannot read ${path.basename(file)}: ${err.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new AMError('CONFIG_INVALID', `Invalid JSON in ${path.basename(file)}: ${err.message}`);
  }
}

const PROVIDERS_SCHEMA = {
  type: 'object',
  required: ['providers'],
  properties: {
    defaultProvider: { type: 'string' },
    fallbackOrder: { type: 'array', items: { type: 'string' } },
    timeoutMs: { type: 'integer', minimum: 1000 },
    providers: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['id', 'type', 'defaultModel'],
        properties: {
          id: { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,31}$' },
          type: { type: 'string', enum: ['anthropic', 'openai-compatible', 'mock'] },
          enabled: { type: 'boolean' },
          baseUrl: { type: 'string' },
          apiKeyEnv: { type: ['string', 'null'] },
          requiresKey: { type: 'boolean' },
          defaultModel: { type: 'string', minLength: 1 },
          models: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  }
};

const PERMISSIONS_SCHEMA = {
  type: 'object',
  required: ['policy'],
  properties: {
    policy: { type: 'object' },
    network: { type: 'object' },
    exec: { type: 'object' }
  }
};

function check(name, schema, data) {
  const r = validate(schema, data);
  if (!r.valid) throw new AMError('CONFIG_INVALID', `config/${name}: ${r.errors.join('; ')}`);
}

/** Load and validate every file in config/. */
export function loadConfig(rootDir) {
  const dir = path.join(rootDir, 'config');
  const config = {
    rootDir,
    providers: readJson(path.join(dir, 'providers.json')),
    permissions: readJson(path.join(dir, 'permissions.json')),
    mcp: readJson(path.join(dir, 'mcp.json')),
    apiTools: readJson(path.join(dir, 'api-tools.json')),
    externalTools: readJson(path.join(dir, 'external-tools.json'))
  };
  check('providers.json', PROVIDERS_SCHEMA, config.providers);
  check('permissions.json', PERMISSIONS_SCHEMA, config.permissions);
  const ids = config.providers.providers.map((p) => p.id);
  if (new Set(ids).size !== ids.length) throw new AMError('CONFIG_INVALID', 'config/providers.json: duplicate provider ids');
  return config;
}
