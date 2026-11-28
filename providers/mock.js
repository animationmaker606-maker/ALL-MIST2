import { Provider } from './base.js';

export const MOCK_MARKER = '[MOCK MODEL - no real AI model is connected]';

/**
 * Deterministic stand-in for tests and offline UI demos. It is NOT an AI model and its output
 * is always prefixed with MOCK_MARKER so it can never be mistaken for real model output.
 * Pass `respond(messages)` to script replies in tests.
 */
export class MockProvider extends Provider {
  constructor(config, opts = {}) {
    super(config, opts);
    this.respond = opts.respond ?? null;
  }

  async chat({ messages }) {
    if (this.respond) {
      const text = await this.respond(messages);
      return { text, usage: { inputTokens: null, outputTokens: null } };
    }
    const last = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const preview = last.replace(/\s+/g, ' ').slice(0, 160);
    return {
      text: `${MOCK_MARKER}\nConnect a real provider (see Settings > API configuration) to get real answers.\nLast request: "${preview}"`,
      usage: { inputTokens: null, outputTokens: null }
    };
  }
}
