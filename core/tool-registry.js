import { AMError, toErrorObject } from './errors.js';
import { validate, applyDefaults } from './schema.js';
import { KNOWN_PERMISSIONS } from './permission-manager.js';

export const TOOL_SOURCES = ['builtin', 'mcp', 'api', 'python', 'repository', 'local'];
const NAME_RE = /^[a-z][a-z0-9_]{1,63}$/;

/** Make an arbitrary string usable as a tool name. */
export function sanitizeToolName(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
}

function validateDefinition(def) {
  const problems = [];
  if (!def || typeof def !== 'object') throw new AMError('INVALID_TOOL', 'Tool definition must be an object');
  if (!NAME_RE.test(def.name || '')) problems.push('name must match ^[a-z][a-z0-9_]{1,63}$');
  if (!def.description || typeof def.description !== 'string') problems.push('description is required');
  if (!def.inputSchema || typeof def.inputSchema !== 'object') problems.push('inputSchema is required');
  if (!def.outputSchema || typeof def.outputSchema !== 'object') problems.push('outputSchema is required');
  if (!Array.isArray(def.permissions) || !def.permissions.every((p) => KNOWN_PERMISSIONS.includes(p))) {
    problems.push(`permissions must be an array drawn from ${KNOWN_PERMISSIONS.join(', ')}`);
  }
  if (typeof def.handler !== 'function') problems.push('handler must be a function');
  if (!def.docs || typeof def.docs !== 'string') problems.push('docs (usage documentation) is required');
  if (!TOOL_SOURCES.includes(def.source)) problems.push(`source must be one of ${TOOL_SOURCES.join(', ')}`);
  if (problems.length) throw new AMError('INVALID_TOOL', `Invalid tool "${def?.name}": ${problems.join('; ')}`);
}

function withTimeout(promise, ms, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AMError('TIMEOUT', `Tool ${name} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Central registry for every callable capability (builtin, MCP, API, Python, repository, local).
 * invoke() never throws for tool-level failures: it returns { ok:false, error }.
 */
export class ToolRegistry {
  #tools = new Map();
  #recent = [];

  constructor({ permissions, logger } = {}) {
    this.permissions = permissions;
    this.logger = logger;
  }

  register(def, { replace = false } = {}) {
    validateDefinition(def);
    if (this.#tools.has(def.name) && !replace) throw new AMError('INVALID_TOOL', `Tool already registered: ${def.name}`);
    this.#tools.set(def.name, Object.freeze({ ...def }));
  }

  unregister(name) { return this.#tools.delete(name); }
  unregisterWhere(predicate) {
    for (const [name, def] of this.#tools) if (predicate(def)) this.#tools.delete(name);
  }

  has(name) { return this.#tools.has(name); }

  /** Public description (no handler). */
  describe(name) {
    const t = this.#tools.get(name);
    if (!t) return null;
    const { handler, ...pub } = t;
    return pub;
  }

  list({ source } = {}) {
    return [...this.#tools.keys()].sort().map((n) => this.describe(n)).filter((t) => !source || t.source === source);
  }

  recentInvocations() { return [...this.#recent]; }

  #record(name, ok, durationMs, code) {
    this.#recent.push({ tool: name, ok, durationMs, code: code ?? null, at: new Date().toISOString() });
    if (this.#recent.length > 100) this.#recent.shift();
  }

  async invoke(name, rawInput = {}, ctx = {}) {
    const started = Date.now();
    const finish = (r) => {
      const durationMs = Date.now() - started;
      this.#record(name, r.ok, durationMs, r.error?.code);
      return { ...r, durationMs };
    };
    const tool = this.#tools.get(name);
    if (!tool) return finish({ ok: false, error: { code: 'TOOL_NOT_FOUND', message: `Unknown tool: ${name}` } });
    try {
      const input = applyDefaults(tool.inputSchema, rawInput ?? {});
      const v = validate(tool.inputSchema, input);
      if (!v.valid) return finish({ ok: false, error: { code: 'INVALID_INPUT', message: v.errors.join('; ') } });
      this.permissions.require(tool.permissions, { tool: name });
      const output = await withTimeout(Promise.resolve(tool.handler(input, { ...ctx, tool: name })), tool.timeoutMs ?? 30000, name);
      const ov = validate(tool.outputSchema, output);
      if (!ov.valid) {
        return finish({ ok: false, error: { code: 'OUTPUT_INVALID', message: `Tool output violates its outputSchema: ${ov.errors.join('; ')}` } });
      }
      return finish({ ok: true, output });
    } catch (err) {
      if (!(err instanceof AMError)) this.logger?.error(`tool ${name} crashed: ${err.message}`);
      return finish({ ok: false, error: toErrorObject(err) });
    }
  }
}
