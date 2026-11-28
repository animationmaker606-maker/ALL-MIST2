import { AMError } from '../core/errors.js';
import { safeFetch } from '../shared/http.js';

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function pick(obj, keys) {
  if (!keys || typeof obj !== 'object' || obj === null || Array.isArray(obj)) return obj;
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

/**
 * Turn declarative entries from config/api-tools.json into registry tools.
 * Path parameters `{name}` in `url` are filled with URL-encoded input values. Credentials come
 * from the environment variable named by `authEnv` and are added server-side only.
 */
export function registerApiTools(registry, apiConfig, { config, env = process.env, fetchImpl, logger }) {
  const net = config.permissions.network ?? {};
  const report = { registered: [], skipped: [] };
  for (const t of apiConfig?.tools ?? []) {
    try {
      registry.register({
        name: t.name,
        source: 'api',
        description: t.description,
        inputSchema: t.inputSchema,
        outputSchema: {
          type: 'object', required: ['status', 'data'],
          properties: { status: { type: 'integer' }, data: { type: ['object', 'array', 'string', 'number', 'boolean', 'null'] } }
        },
        permissions: ['network'],
        timeoutMs: 30000,
        docs: t.docs ?? `Declarative API tool calling ${t.method} ${t.url}.`,
        handler: async (input) => {
          const url = t.url.replace(PLACEHOLDER, (_, key) => {
            if (typeof input[key] !== 'string' && typeof input[key] !== 'number') throw new AMError('INVALID_INPUT', `Missing URL parameter: ${key}`);
            return encodeURIComponent(String(input[key]));
          });
          const headers = { ...(t.headers ?? {}) };
          const token = t.authEnv ? env[t.authEnv] : null;
          if (token) headers.Authorization = `${t.authScheme ?? 'Bearer'} ${token}`;
          const r = await safeFetch(url, {
            method: t.method ?? 'GET', headers, allowedHosts: net.allowedHosts ?? [],
            allowLoopbackHttp: net.allowLoopbackHttp === true, fetchImpl
          });
          if (!r.ok) throw new AMError('API_ERROR', `${t.name}: HTTP ${r.status}`, { status: r.status });
          let data;
          try { data = JSON.parse(r.body); } catch { data = r.body; }
          return { status: r.status, data: pick(data, t.pick) };
        }
      });
      report.registered.push(t.name);
    } catch (err) {
      logger?.warn(`Skipping API tool ${t?.name}: ${err.message}`);
      report.skipped.push({ name: t?.name, reason: err.message });
    }
  }
  return report;
}
