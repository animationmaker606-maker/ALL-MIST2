import { spawn } from 'node:child_process';
import { AMError } from './errors.js';

const PROTOCOL_VERSION = '2024-11-05';
const MAX_LINE = 4 * 1024 * 1024;

/**
 * Minimal MCP client over stdio (newline-delimited JSON-RPC 2.0).
 * Implements initialize, tools/list (with pagination) and tools/call. Resources, prompts,
 * sampling and HTTP transports are NOT implemented.
 */
export class McpClient {
  #proc = null;
  #pending = new Map();
  #nextId = 1;
  #buffer = '';
  stderrTail = '';

  constructor({ name, command, args = [], env = {}, cwd, timeoutMs = 10000, logger }) {
    this.name = name;
    this.command = command;
    this.args = args;
    this.env = env;
    this.cwd = cwd;
    this.timeoutMs = timeoutMs;
    this.logger = logger;
    this.serverInfo = null;
  }

  get running() { return this.#proc !== null && this.#proc.exitCode === null; }

  async start() {
    if (this.running) return this.serverInfo;
    // Do not leak the parent's environment (API keys!) into third-party servers.
    const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...this.env };
    this.#proc = spawn(this.command, this.args, { cwd: this.cwd, env, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    this.#proc.stdout.setEncoding('utf8');
    this.#proc.stdout.on('data', (chunk) => this.#onData(chunk));
    this.#proc.stderr.setEncoding('utf8');
    this.#proc.stderr.on('data', (c) => { this.stderrTail = (this.stderrTail + c).slice(-2000); });
    this.#proc.on('error', (err) => this.#failAll(new AMError('MCP_ERROR', `${this.name}: ${err.message}`)));
    this.#proc.on('exit', (code) => {
      this.#failAll(new AMError('MCP_ERROR', `${this.name}: server exited (code ${code})`));
      this.#proc = null;
    });

    try {
      const init = await this.#request('initialize', {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'am-ecosystem', version: '0.1.0' }
      });
      this.serverInfo = init?.serverInfo ?? { name: this.name };
      this.#notify('notifications/initialized', {});
      return this.serverInfo;
    } catch (err) {
      await this.stop();
      throw err;
    }
  }

  async listTools() {
    const tools = [];
    let cursor;
    for (let page = 0; page < 20; page++) {
      const res = await this.#request('tools/list', cursor ? { cursor } : {});
      tools.push(...(res?.tools ?? []));
      cursor = res?.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }

  async callTool(name, args = {}) {
    return this.#request('tools/call', { name, arguments: args });
  }

  async stop() {
    const proc = this.#proc;
    if (!proc) return;
    this.#proc = null;
    this.#failAll(new AMError('MCP_ERROR', `${this.name}: stopped`));
    proc.stdin.end();
    proc.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(() => { proc.kill('SIGKILL'); resolve(); }, 2000);
      proc.once('exit', () => { clearTimeout(t); resolve(); });
      if (proc.exitCode !== null) { clearTimeout(t); resolve(); }
    });
  }

  #send(msg) {
    if (!this.#proc?.stdin.writable) throw new AMError('MCP_ERROR', `${this.name}: not running`);
    this.#proc.stdin.write(`${JSON.stringify(msg)}\n`);
  }

  #notify(method, params) { this.#send({ jsonrpc: '2.0', method, params }); }

  #request(method, params) {
    return new Promise((resolve, reject) => {
      const id = this.#nextId++;
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new AMError('TIMEOUT', `${this.name}: ${method} timed out after ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      try {
        this.#send({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.#pending.delete(id);
        reject(err);
      }
    });
  }

  #onData(chunk) {
    this.#buffer += chunk;
    if (this.#buffer.length > MAX_LINE && !this.#buffer.includes('\n')) {
      this.#buffer = '';
      this.logger?.warn(`${this.name}: dropped oversized MCP message`);
      return;
    }
    let idx;
    while ((idx = this.#buffer.indexOf('\n')) >= 0) {
      const line = this.#buffer.slice(0, idx).trim();
      this.#buffer = this.#buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { this.logger?.debug(`${this.name}: non-JSON line ignored`); continue; }
      if (msg.id !== undefined && this.#pending.has(msg.id)) {
        const p = this.#pending.get(msg.id);
        this.#pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new AMError('MCP_ERROR', `${this.name}: ${msg.error.message ?? 'error'} (code ${msg.error.code})`));
        else p.resolve(msg.result);
      }
      // Server-initiated requests/notifications are ignored: we advertise no capabilities.
    }
  }

  #failAll(err) {
    for (const [id, p] of this.#pending) {
      clearTimeout(p.timer);
      p.reject(err);
      this.#pending.delete(id);
    }
  }
}
