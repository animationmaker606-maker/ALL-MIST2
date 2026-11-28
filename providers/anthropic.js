import { AMError } from '../core/errors.js';
import { Provider } from './base.js';

const API_VERSION = '2023-06-01';

/** Anthropic Messages API (POST {baseUrl}/v1/messages). */
export class AnthropicProvider extends Provider {
  async chat({ model, messages, temperature = 0.3, maxTokens = 2048, signal }) {
    const key = this.getApiKey();
    if (!key) throw new AMError('PROVIDER_NOT_CONFIGURED', `${this.id}: missing API key`);

    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    // The API needs alternating user/assistant turns that start with user: merge consecutive same-role messages.
    const turns = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      const last = turns[turns.length - 1];
      if (last && last.role === m.role) last.content += `\n\n${m.content}`;
      else turns.push({ role: m.role, content: m.content });
    }
    if (turns.length === 0 || turns[0].role !== 'user') turns.unshift({ role: 'user', content: '(start)' });

    const data = await this.postJson(
      `${this.config.baseUrl.replace(/\/+$/, '')}/v1/messages`,
      { model, max_tokens: maxTokens, temperature, ...(system ? { system } : {}), messages: turns },
      { 'x-api-key': key, 'anthropic-version': API_VERSION },
      signal
    );
    const text = (data?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!text) throw new AMError('PROVIDER_BAD_RESPONSE', `${this.id}: no text content in response`);
    return { text, usage: { inputTokens: data.usage?.input_tokens ?? null, outputTokens: data.usage?.output_tokens ?? null } };
  }
}
