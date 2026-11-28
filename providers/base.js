import { AMError } from '../core/errors.js';
import { redact } from '../shared/secrets.js';

/**
 * Base class for model providers. A provider turns { model, messages } into { text, usage }.
 * API keys come from process.env (named by `apiKeyEnv`) or from an in-memory session key; they
 * are never serialised by describe().
 */
export class Provider {
  sessionKey = null;

  constructor(config, { env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 60000 } = {}) {
    this.config = config;
    this.env = env;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.enabled = config.enabled !== false;
  }

  get id() { return this.config.id; }
  get type() { return this.config.type; }
  get fallbackEligible() { return this.config.fallbackEligible !== false; }
  get requiresKey() { return this.config.requiresKey !== false && this.type !== 'mock'; }

  getApiKey() {
    if (this.sessionKey) return this.sessionKey;
    const name = this.config.apiKeyEnv;
    return name ? this.env[name] || null : null;
  }

  isConfigured() { return !this.requiresKey || Boolean(this.getApiKey()); }
  isAvailable() { return this.enabled && this.isConfigured(); }

  unavailableReason() {
    if (!this.enabled) return 'disabled';
    if (!this.isConfigured()) return `missing API key (${this.config.apiKeyEnv ?? 'none configured'})`;
    return null;
  }

  describe(defaultModelOverride) {
    return {
      id: this.id,
      label: this.config.label ?? this.id,
      type: this.type,
      enabled: this.enabled,
      configured: this.isConfigured(),
      available: this.isAvailable(),
      keySource: this.sessionKey ? 'session' : this.getApiKey() ? 'environment' : 'none',
      apiKeyEnv: this.config.apiKeyEnv ?? null,
      baseUrl: this.config.baseUrl ?? null,
      defaultModel: defaultModelOverride ?? this.config.defaultModel,
      models: this.config.models ?? [],
      fallbackEligible: this.fallbackEligible,
      notes: this.config.notes ?? ''
    };
  }

  async chat() { throw new AMError('NOT_IMPLEMENTED', `${this.id}: chat() not implemented`); }

  /** POST JSON with timeout; throws PROVIDER_HTTP / PROVIDER_NETWORK with redacted messages. */
  async postJson(url, body, headers, signal) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const text = await res.text();
      if (!res.ok) {
        throw new AMError('PROVIDER_HTTP', `${this.id}: HTTP ${res.status} ${redact(text).slice(0, 300)}`, { status: res.status });
      }
      try { return JSON.parse(text); } catch { throw new AMError('PROVIDER_BAD_RESPONSE', `${this.id}: response was not JSON`); }
    } catch (err) {
      if (err instanceof AMError) throw err;
      if (err.name === 'AbortError') throw new AMError('PROVIDER_TIMEOUT', `${this.id}: timed out after ${this.timeoutMs} ms`);
      throw new AMError('PROVIDER_NETWORK', `${this.id}: ${redact(err.message)}`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}
