#!/usr/bin/env node
/**
 * Bundled demo MCP server (stdio, newline-delimited JSON-RPC 2.0, no dependencies).
 * Tools: echo, utc_time. It exists to exercise and test the MCP integration; it is not a
 * template for production servers (no resources, prompts or auth).
 */
import readline from 'node:readline';

const TOOLS = [
  {
    name: 'echo',
    description: 'Return the given text unchanged.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      additionalProperties: false,
      properties: { text: { type: 'string', maxLength: 10000 } }
    }
  },
  {
    name: 'utc_time',
    description: 'Return the current UTC time as an ISO 8601 string.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} }
  }
];

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notification (e.g. notifications/initialized)
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'am-example-server', version: '0.1.0' }
      });
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, { tools: TOOLS });
    case 'tools/call': {
      const args = params?.arguments ?? {};
      if (params?.name === 'echo') {
        if (typeof args.text !== 'string') return reply(id, { content: [{ type: 'text', text: 'text must be a string' }], isError: true });
        return reply(id, { content: [{ type: 'text', text: args.text }] });
      }
      if (params?.name === 'utc_time') return reply(id, { content: [{ type: 'text', text: new Date().toISOString() }] });
      return fail(id, -32602, `Unknown tool: ${params?.name}`);
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return fail(null, -32700, 'Parse error'); }
  try { handle(msg); } catch (err) { if (msg.id !== undefined) fail(msg.id, -32603, err.message); }
});
rl.on('close', () => process.exit(0));
