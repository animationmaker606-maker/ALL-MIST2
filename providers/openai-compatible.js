import { AMError } from '../core/errors.js';
import { Provider } from './base.js';

/** Any server implementing POST {baseUrl}/chat/completions (OpenAI, OpenRouter, Ollama, vLLM, ...). */
export class OpenAICompatibleProvider extends Provider {
  async chat({ model, messages, temperature = 0.3, maxTokens = 2048, signal }) {
    const key = this.getApiKey();
    if (this.requiresKey && !key) throw new AMError('PROVIDER_NOT_CONFIGURED', `${this.id}: missing API key`);
    const headers = key ? { authorization: `Bearer ${key}` } : {};
    const data = await this.postJson(
      `${this.config.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      { model, messages, temperature, max_tokens: maxTokens },
      headers,
      signal
    );
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') throw new AMError('PROVIDER_BAD_RESPONSE', `${this.id}: no message content in response`);
    return {
      text,
      usage: { inputTokens: data.usage?.prompt_tokens ?? null, outputTokens: data.usage?.completion_tokens ?? null }
    };
  }
}
