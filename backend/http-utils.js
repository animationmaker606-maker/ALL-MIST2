import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AMError, httpStatusFor, toErrorObject } from '../core/errors.js';
import { isInside } from '../shared/paths.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon'
};

export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store'
};

export function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}

export function sendError(res, err) {
  const status = httpStatusFor(err);
  const body = status === 500 && !(err instanceof AMError)
    ? { code: 'INTERNAL', message: 'Internal server error' }
    : toErrorObject(err);
  sendJson(res, status, { error: body });
}

export async function readJsonBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AMError('PAYLOAD_TOO_LARGE', `Request body exceeds ${limit} bytes`);
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch {
    throw new AMError('INVALID_JSON', 'Request body must be a JSON object');
  }
}

export function serveStatic(res, rootDir, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { throw new AMError('INVALID_INPUT', 'Malformed URL encoding'); }
  if (decoded.includes('\0')) throw new AMError('INVALID_INPUT', 'Invalid path');
  const rel = urlPath === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const abs = path.resolve(rootDir, rel);
  if (!isInside(rootDir, abs) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  const body = fs.readFileSync(abs);
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[path.extname(abs)] ?? 'application/octet-stream', 'Content-Length': body.length });
  res.end(body);
}

/** Constant-time bearer-token comparison. */
export function tokenMatches(header, token) {
  const m = /^Bearer\s+(.+)$/.exec(header ?? '');
  if (!m) return false;
  const a = crypto.createHash('sha256').update(m[1]).digest();
  const b = crypto.createHash('sha256').update(token).digest();
  return crypto.timingSafeEqual(a, b);
}

export const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
export const hostnameOf = (hostHeader) => String(hostHeader ?? '').replace(/:\d+$/, '').toLowerCase();
