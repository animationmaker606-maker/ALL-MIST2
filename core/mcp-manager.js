import path from 'node:path';
import { AMError } from './errors.js';
import { McpClient } from './mcp-client.js';
import { sanitizeToolName } from './tool-registry.js';

const GENERIC_OUTPUT = {
  type: 'object',
  required: ['content'],
  properties: { content: { type: 'array' }, isError: { type: 'boolean' } }
};

/** Expand ${VAR} references in server env values from the host environment (explicit opt-in per variable). */
function expandEnv(env = {}, hostEnv = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    out[k] = String(v).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => hostEnv[name] ?? '');
  }
  return out;
}

/** Owns MCP server connections and mirrors their tools into the ToolRegistry as mcp__<server>__<tool>. */
export class McpManager {
  #clients = new Map();

  constructor({ config, registry, permissions, rootDir, logger }) {
    this.servers = config?.servers ?? [];
    this.registry = registry;
    this.permissions = permissions;
    this.rootDir = rootDir;
    this.logger = logger;
  }

  status() {
    return this.servers.map((s) => ({
      name: s.name,
      description: s.description ?? '',
      enabled: s.enabled !== false,
      trust: s.trust ?? 'external',
      command: [s.command, ...(s.args ?? [])].join(' '),
      connected: this.#clients.get(s.name)?.running === true,
      tools: this.registry.list({ source: 'mcp' }).filter((t) => t.mcpServer === s.name).map((t) => t.name)
    }));
  }

  async connect(name) {
    const cfg = this.servers.find((s) => s.name === name);
    if (!cfg) throw new AMError('NOT_FOUND', `Unknown MCP server: ${name}`);
    if (cfg.enabled === false) throw new AMError('PERMISSION_DENIED', `MCP server ${name} is disabled in config/mcp.json`);
    // Bundled servers live in this repository; anything else needs the 'mcp' permission.
    if (cfg.trust !== 'bundled') this.permissions.require(['mcp'], { server: name });
    if (this.#clients.get(name)?.running) return this.status().find((s) => s.name === name);

    const client = new McpClient({
      name,
      command: cfg.command,
      args: (cfg.args ?? []).map((a) => (a.startsWith('mcp-servers/') ? path.join(this.rootDir, a) : a)),
      env: expandEnv(cfg.env),
      cwd: this.rootDir,
      timeoutMs: cfg.timeoutMs ?? 10000,
      logger: this.logger
    });
    await client.start();
    try {
      const tools = await client.listTools();
      this.#clients.set(name, client);
      this.registry.unregisterWhere((t) => t.source === 'mcp' && t.mcpServer === name);
      for (const t of tools) this.#registerTool(name, client, t, cfg.trust === 'bundled');
    } catch (err) {
      await client.stop();
      throw err;
    }
    return this.status().find((s) => s.name === name);
  }

  #registerTool(server, client, t, bundled) {
    const name = sanitizeToolName(`mcp__${server}__${t.name}`);
    this.registry.register({
      name,
      mcpServer: server,
      mcpToolName: t.name,
      source: 'mcp',
      description: t.description || `MCP tool ${t.name} from ${server}`,
      inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object' },
      outputSchema: GENERIC_OUTPUT,
      permissions: bundled ? [] : ['mcp'],
      timeoutMs: 30000,
      docs: `Provided by MCP server "${server}" (original tool name: ${t.name}). ${bundled ? 'Bundled server: no permission needed.' : "Requires the 'mcp' permission."} Output is the raw MCP result: { content: [...], isError? }.`,
      handler: async (input) => {
        const res = await client.callTool(t.name, input);
        return { content: res?.content ?? [], ...(res?.isError ? { isError: true } : {}) };
      }
    }, { replace: true });
  }

  async disconnect(name) {
    const client = this.#clients.get(name);
    if (client) await client.stop();
    this.#clients.delete(name);
    this.registry.unregisterWhere((t) => t.source === 'mcp' && t.mcpServer === name);
  }

  async disconnectAll() {
    for (const name of [...this.#clients.keys()]) await this.disconnect(name);
  }
}
