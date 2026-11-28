import { AMError, toErrorObject } from './errors.js';
import { runDirector } from '../agents/director.js';

const TOOL_CMD = /^\/tool\s+([a-z][a-z0-9_]*)(?:\s+([\s\S]+))?$/;

/**
 * Entry point for user requests.
 *  - "/tool <name> {json}"  -> invoke a tool directly (permissions and schemas still enforced)
 *  - agent "auto"|"director" -> Director plans, delegates to specialists, runs QA
 *  - any other agent id      -> that single agent answers, with conversation history
 */
export class Orchestrator {
  constructor({ agents, router, registry, skillLoader, tasks, context, logger }) {
    Object.assign(this, { agents, router, registry, skillLoader, tasks, context, logger });
  }

  async run({ message, agent = 'auto', provider, model, conversationId = 'default', fallback = true }) {
    const title = message.replace(/\s+/g, ' ').slice(0, 80);
    const task = this.tasks.create({ title, input: message, agent });
    try {
      this.context.append(conversationId, { role: 'user', content: message });

      const cmd = TOOL_CMD.exec(message.trim());
      if (cmd) return this.#finish(task, conversationId, await this.#directTool(task, cmd[1], cmd[2]));

      if (agent === 'auto' || agent === 'director') {
        const r = await runDirector({
          task: message, agents: this.agents, router: this.router, registry: this.registry, skillLoader: this.skillLoader,
          tasks: this.tasks, taskId: task.id, provider, model, fallback
        });
        return this.#finish(task, conversationId, { mode: 'orchestrated', agent: 'director', ...r });
      }

      const a = this.agents.get(agent);
      if (!a) throw new AMError('INVALID_INPUT', `Unknown agent: ${agent}`);
      const { messages: history } = this.context.build(conversationId, { reserve: 3000 });
      // The latest user message is passed as the task, so drop it from history.
      const r = await a.run({
        task: message, history: history.slice(0, -1), router: this.router, registry: this.registry,
        skillLoader: this.skillLoader, provider, model, fallback
      });
      this.tasks.addStep(task.id, { agent: a.id, status: 'ok', provider: r.provider, model: r.model, toolCalls: r.toolCalls.length });
      const warnings = r.mock ? ['Output was produced by the mock provider, not a real AI model.'] : [];
      return this.#finish(task, conversationId, { mode: 'single', agent: a.id, text: r.text, steps: [{ agent: a.id, status: 'ok', ...r }], qa: null, warnings, provider: r.provider, model: r.model, attempts: r.attempts });
    } catch (err) {
      this.tasks.fail(task.id, toErrorObject(err));
      err.taskId = task.id;
      throw err;
    }
  }

  async #directTool(task, name, rawJson) {
    let input = {};
    if (rawJson) {
      try { input = JSON.parse(rawJson); } catch { throw new AMError('INVALID_JSON', 'Tool input after /tool <name> must be valid JSON'); }
    }
    const r = await this.registry.invoke(name, input, { agent: 'user' });
    this.tasks.addStep(task.id, { agent: 'user', status: r.ok ? 'ok' : 'error', tool: name, ...(r.ok ? {} : { error: r.error.code }) });
    const text = r.ok ? JSON.stringify(r.output, null, 2) : `Tool error [${r.error.code}]: ${r.error.message}`;
    return { mode: 'tool', agent: 'user', text, tool: { name, ok: r.ok, durationMs: r.durationMs }, steps: [], qa: null, warnings: r.ok ? [] : [`Tool ${name} failed`], provider: null, model: null, attempts: [] };
  }

  #finish(task, conversationId, result) {
    this.context.append(conversationId, { role: 'assistant', content: result.text });
    this.tasks.complete(task.id, { mode: result.mode, verdict: result.qa?.verdict ?? null, preview: result.text.slice(0, 500) });
    return { taskId: task.id, conversationId, ...result };
  }
}
