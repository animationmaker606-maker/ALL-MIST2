import { AMError } from './errors.js';
import { redact } from '../shared/secrets.js';

/**
 * Chooses a provider/model and falls back to the next eligible provider when a call fails.
 * - The mock provider is only used when explicitly selected, or when nothing real is available
 *   and defaultProvider is "auto". It is never an automatic fallback for a failed real provider.
 */
export class ModelRouter {
  constructor({ providers, config, settings, logger }) {
    this.providers = providers;
    this.config = config;
    this.settings = settings;
    this.logger = logger;
    this.applyEnabledOverrides();
  }

  #s() { return this.settings?.get() ?? {}; }

  applyEnabledOverrides() {
    const overrides = this.#s().providerEnabled ?? {};
    for (const [id, p] of this.providers) {
      p.enabled = overrides[id] ?? p.config.enabled !== false;
    }
  }

  modelFor(provider) {
    return this.#s().providerModels?.[provider.id] ?? provider.config.defaultModel;
  }

  fallbackOrder() {
    const order = this.#s().fallbackOrder ?? this.config.fallbackOrder ?? [];
    return order.filter((id) => this.providers.has(id) && this.providers.get(id).fallbackEligible);
  }

  defaultProviderId() {
    const wanted = this.#s().defaultProvider ?? this.config.defaultProvider ?? 'auto';
    if (wanted !== 'auto' && this.providers.has(wanted)) return wanted;
    const firstReal = this.fallbackOrder().find((id) => this.providers.get(id).isAvailable());
    if (firstReal) return firstReal;
    for (const [id, p] of this.providers) if (p.type === 'mock' && p.isAvailable()) return id;
    return null;
  }

  /** True when the resolved default is the mock provider (i.e. no real AI is connected). */
  isMockActive() {
    const id = this.defaultProviderId();
    return id ? this.providers.get(id).type === 'mock' : true;
  }

  list() {
    return [...this.providers.values()].map((p) => p.describe(this.modelFor(p)));
  }

  /** Ordered list of { provider, model } to try, plus entries skipped with a reason. */
  plan({ provider, model, fallback = true } = {}) {
    const candidates = [];
    const skipped = [];
    const seen = new Set();
    const add = (id, mdl) => {
      if (seen.has(id)) return;
      seen.add(id);
      const p = this.providers.get(id);
      if (!p) { skipped.push({ provider: id, reason: 'unknown provider' }); return; }
      if (!p.isAvailable()) { skipped.push({ provider: id, reason: p.unavailableReason() }); return; }
      candidates.push({ provider: p, model: mdl ?? this.modelFor(p) });
    };

    const first = provider || this.defaultProviderId();
    if (first) add(first, provider ? model : model);
    if (fallback) for (const id of this.fallbackOrder()) add(id);
    return { candidates, skipped };
  }

  async chat({ messages, provider, model, temperature, maxTokens, fallback = true, signal } = {}) {
    const { candidates, skipped } = this.plan({ provider, model, fallback });
    const attempts = skipped.map((s) => ({ provider: s.provider, ok: false, skipped: true, error: s.reason }));
    if (candidates.length === 0) {
      throw new AMError('NO_PROVIDER', 'No model provider is available. Set an API key in .env or in Settings > API configuration.', { attempts });
    }
    for (const { provider: p, model: mdl } of candidates) {
      const started = Date.now();
      try {
        const out = await p.chat({ model: mdl, messages, temperature, maxTokens, signal });
        attempts.push({ provider: p.id, model: mdl, ok: true, durationMs: Date.now() - started });
        return { ...out, provider: p.id, providerType: p.type, model: mdl, mock: p.type === 'mock', attempts };
      } catch (err) {
        const message = redact(err.message);
        this.logger?.warn(`provider ${p.id} failed: ${message}`);
        attempts.push({ provider: p.id, model: mdl, ok: false, code: err.code ?? 'ERROR', error: message, durationMs: Date.now() - started });
      }
    }
    throw new AMError('ALL_PROVIDERS_FAILED', `All providers failed: ${attempts.filter((a) => !a.skipped).map((a) => `${a.provider}: ${a.error}`).join(' | ')}`, { attempts });
  }
}
