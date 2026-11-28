import { safeFetch } from '../shared/http.js';

export function createHttpTools({ config, fetchImpl }) {
  const net = config.permissions.network ?? {};
  return [
    {
      name: 'http_request',
      source: 'api',
      description: 'Make an HTTPS GET/POST request to a host in the network allow-list (config/permissions.json). Redirects are not followed; the response is capped at 1 MB.',
      inputSchema: {
        type: 'object', required: ['url'], additionalProperties: false,
        properties: {
          url: { type: 'string', minLength: 8, maxLength: 2000 },
          method: { type: 'string', enum: ['GET', 'POST'], default: 'GET' },
          headers: { type: 'object', default: {} },
          body: { type: 'string', maxLength: 100000 }
        }
      },
      outputSchema: {
        type: 'object', required: ['status', 'ok', 'body'],
        properties: { status: { type: 'integer' }, ok: { type: 'boolean' }, contentType: { type: 'string' }, body: { type: 'string' }, truncated: { type: 'boolean' } }
      },
      permissions: ['network'],
      timeoutMs: 30000,
      docs: 'Requires the network permission and the host in network.allowedHosts. Do not put secrets in headers you pass here; use a declarative API tool (config/api-tools.json) with authEnv instead. Blocked headers: host, authorization, cookie.',
      handler: async ({ url, method, headers, body }) => {
        const safeHeaders = Object.fromEntries(
          Object.entries(headers).filter(([k, v]) => typeof v === 'string' && !['host', 'authorization', 'cookie', 'proxy-authorization'].includes(k.toLowerCase()))
        );
        const r = await safeFetch(url, {
          method, headers: safeHeaders, body: method === 'POST' ? body : undefined,
          allowedHosts: net.allowedHosts ?? [], allowLoopbackHttp: net.allowLoopbackHttp === true, fetchImpl
        });
        return { status: r.status, ok: r.ok, contentType: r.contentType, body: r.body, truncated: r.truncated };
      }
    }
  ];
}
