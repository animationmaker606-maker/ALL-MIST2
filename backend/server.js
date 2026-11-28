#!/usr/bin/env node
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AMError } from '../core/errors.js';
import { createSystem } from '../core/system.js';
import { loadEnvFile } from '../core/config.js';
import { createLogger } from '../shared/logger.js';
import { buildRoutes } from './routes.js';
import { LOOPBACK_HOSTS, hostnameOf, readJsonBody, sendError, sendJson, serveStatic, tokenMatches, SECURITY_HEADERS } from './http-utils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Create the HTTP server (does not listen). Security model:
 *  - Binds to loopback by default; a non-loopback bind requires AM_API_TOKEN (checked by startServer).
 *  - With a token set, every /api request needs `Authorization: Bearer <token>`.
 *  - Without a token, requests must carry a loopback Host header (DNS-rebinding defence) and any
 *    Origin header must match Host (cross-site request defence).
 */
export function createHttpServer({ system, token = null, logger }) {
  const routes = buildRoutes(system);
  const frontendDir = path.join(ROOT, 'frontend');

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const isApi = url.pathname.startsWith('/api/');

      if (!token && !LOOPBACK_HOSTS.has(hostnameOf(req.headers.host))) throw new AMError('FORBIDDEN', 'Unexpected Host header');
      if (req.headers.origin && req.method !== 'GET') {
        let originHost;
        try { originHost = new URL(req.headers.origin).host; } catch { originHost = ''; }
        if (originHost !== req.headers.host) throw new AMError('FORBIDDEN', 'Cross-origin request rejected');
      }

      if (!isApi) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new AMError('NOT_FOUND', 'Not found');
        return serveStatic(res, frontendDir, url.pathname);
      }

      if (token && !tokenMatches(req.headers.authorization, token)) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        throw new AMError('UNAUTHORIZED', 'Missing or invalid API token');
      }

      for (const [method, re, handler] of routes) {
        const m = re.exec(url.pathname);
        if (!m || method !== req.method) continue;
        const body = method === 'GET' || method === 'DELETE' ? {} : await readJsonBody(req);
        const data = await handler({ system, body, params: m.slice(1), query: url.searchParams });
        return sendJson(res, 200, data);
      }
      const known = routes.some(([, re]) => re.test(url.pathname));
      throw new AMError(known ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND', known ? 'Method not allowed' : 'Not found');
    } catch (err) {
      if (!(err instanceof AMError)) logger?.error(`request failed: ${err.stack ?? err.message}`);
      if (err.code === 'METHOD_NOT_ALLOWED') return sendJson(res, 405, { error: { code: err.code, message: err.message } });
      if (err.code === 'UNAUTHORIZED') res.setHeader('Content-Type', 'application/json');
      sendError(res, err);
    }
  });
}

export async function startServer({ host = '127.0.0.1', port = 3000, token = null, system, logger } = {}) {
  if (!LOOPBACK_HOSTS.has(host) && !token) {
    throw new AMError('CONFIG_INVALID', `Refusing to bind to ${host} without AM_API_TOKEN. Set a token in .env or bind to 127.0.0.1.`);
  }
  const server = createHttpServer({ system, token, logger });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return server;
}

async function main() {
  loadEnvFile(path.join(ROOT, '.env'));
  const logger = createLogger({ level: process.env.AM_LOG_LEVEL ?? 'info' });
  const system = createSystem({ rootDir: ROOT, logger });
  const host = process.env.AM_HOST || '127.0.0.1';
  const port = Number(process.env.AM_PORT || 3000);
  const token = process.env.AM_API_TOKEN || null;

  const server = await startServer({ host, port, token, system, logger });
  const addr = server.address();
  logger.info(`AM-ECOSYSTEM listening on http://${host}:${addr.port} (workspace: ${system.workspace})`);
  if (system.router.isMockActive()) logger.warn('No real model provider configured: the MOCK provider is active. Set an API key in .env.');
  if (token) logger.info('API token required for /api requests.');

  const stop = async () => { server.close(); await system.shutdown(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(`Startup failed: ${err.message}`); process.exit(1); });
}

export { SECURITY_HEADERS };
