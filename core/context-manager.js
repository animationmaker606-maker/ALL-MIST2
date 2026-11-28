import { AMError } from './errors.js';

export const estimateTokens = (text) => Math.ceil(String(text).length / 4);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Per-conversation message history with a token budget (rough chars/4 estimate). */
export class ContextManager {
  #conversations = new Map();

  constructor({ maxTokens = 8000, maxConversations = 200 } = {}) {
    this.maxTokens = maxTokens;
    this.maxConversations = maxConversations;
  }

  static validId(id) { return typeof id === 'string' && ID_RE.test(id); }

  append(id, message) {
    if (!ContextManager.validId(id)) throw new AMError('INVALID_INPUT', 'conversationId must match [A-Za-z0-9_-]{1,64}');
    if (!['user', 'assistant'].includes(message.role)) throw new AMError('INVALID_INPUT', 'role must be user or assistant');
    if (!this.#conversations.has(id) && this.#conversations.size >= this.maxConversations) {
      this.#conversations.delete(this.#conversations.keys().next().value);
    }
    const list = this.#conversations.get(id) ?? [];
    list.push({ role: message.role, content: String(message.content) });
    this.#conversations.set(id, list);
  }

  /** Newest messages that fit in the budget, oldest first. Reports how many were dropped. */
  build(id, { maxTokens = this.maxTokens, reserve = 0 } = {}) {
    const all = this.#conversations.get(id) ?? [];
    const budget = Math.max(0, maxTokens - reserve);
    const kept = [];
    let used = 0;
    for (let i = all.length - 1; i >= 0; i--) {
      const cost = estimateTokens(all[i].content);
      if (used + cost > budget) break;
      kept.unshift(all[i]);
      used += cost;
    }
    return { messages: kept, dropped: all.length - kept.length, tokens: used };
  }

  clear(id) { this.#conversations.delete(id); }
  size(id) { return (this.#conversations.get(id) ?? []).length; }
  count() { return this.#conversations.size; }
}
