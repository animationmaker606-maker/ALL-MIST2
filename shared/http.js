import { AMError } from '../core/errors.js';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function hostAllowed(hostname, allowedHosts = []) {
  const h = hostname.toLowerCase();
  return allowedHosts.some((rule) => {
    const r = rule.toLowerCase();
    return r.startsWith('*.') ? h.endsWith(r.slice(1)) : h === r;
  });
}

/**
 * Fetch with a host allowlist, HTTPS enforcement, no redirect following, timeout and size cap.
 * Used by http_request and declarative API tools. Plain http is allowed only for loopback when
 * `allowLoopbackHttp` is set (used by tests and local servers).
 */
export async function safeFetch(url, {
  method = 'GET', headers = {}, body, allowedHosts = [], allowLoopbackHttp = false,
  timeoutMs = 15000, maxBytes = 1_000_000, fetchImpl = globalThis.fetch
} = {}) {
  let u;
  try { u = new URL(url); } catch { throw new AMError('INVALID_INPUT', 'Invalid URL'); }
  const loopback = LOOPBACK.has(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback && allowLoopbackHttp)) {
    throw new AMError('INVALID_INPUT', 'Only https:// URLs are allowed');
  }
  if (u.username || u.password) throw new AMError('INVALID_INPUT', 'Credentials in URLs are not allowed');
  if (!hostAllowed(u.hostname, allowedHosts)) {
    throw new AMError('PERMISSION_DENIED', `Host not in network.allowedHosts: ${u.hostname}`);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(u.toString(), { method, headers, body, redirect: 'manual', signal: ctrl.signal });
    if (res.status >= 300 && res.status < 400) {
      throw new AMError('REDIRECT_BLOCKED', `Redirects are not followed (HTTP ${res.status})`);
    }
    const chunks = [];
    let size = 0;
    let truncated = false;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) {
          truncated = true;
          chunks.push(value.subarray(0, value.length - (size - maxBytes)));
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    const text = Buffer.concat(chunks).toString('utf8');
    return { status: res.status, ok: res.ok, contentType: res.headers.get('content-type') || '', body: text, truncated };
  } catch (err) {
    if (err instanceof AMError) throw err;
    if (err.name === 'AbortError') throw new AMError('TIMEOUT', `Request timed out after ${timeoutMs} ms`);
    throw new AMError('NETWORK_ERROR', `Request failed: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}
