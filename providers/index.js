import { AMError } from '../core/errors.js';
import { AnthropicProvider } from './anthropic.js';
import { OpenAICompatibleProvider } from './openai-compatible.js';
import { MockProvider } from './mock.js';

const TYPES = {
  anthropic: AnthropicProvider,
  'openai-compatible': OpenAICompatibleProvider,
  mock: MockProvider
};

/** Build provider instances from config/providers.json. Returns Map<id, Provider>. */
export function createProviders(providersConfig, opts = {}) {
  const map = new Map();
  for (const cfg of providersConfig.providers) {
    const Cls = TYPES[cfg.type];
    if (!Cls) throw new AMError('CONFIG_INVALID', `Unknown provider type: ${cfg.type}`);
    map.set(cfg.id, new Cls(cfg, { timeoutMs: providersConfig.timeoutMs, ...opts }));
  }
  return map;
}

export { AnthropicProvider, OpenAICompatibleProvider, MockProvider };
