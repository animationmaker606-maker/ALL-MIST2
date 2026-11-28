import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validate, applyDefaults } from '../core/schema.js';
import { parseEnv, loadEnvFile, loadConfig } from '../core/config.js';
import { PermissionManager } from '../core/permission-manager.js';
import { ToolRegistry, sanitizeToolName } from '../core/tool-registry.js';
import { ContextManager } from '../core/context-manager.js';
import { TaskManager } from '../core/task-manager.js';
import { SettingsStore } from '../core/settings-store.js';
import { resolveInWorkspace } from '../shared/paths.js';
import { redact, findSecrets } from '../shared/secrets.js';
import { ROOT, tmpDir } from './helpers.js';

const fakeKey = () => `sk-${'a'.repeat(30)}`;

test('schema: types, required, enum, pattern, nested, additionalProperties', () => {
  const schema = {
    type: 'object', required: ['name'], additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 2, pattern: '^[a-z]+$' },
      n: { type: 'integer', minimum: 1, maximum: 5 },
      mode: { type: 'string', enum: ['a', 'b'] },
      tags: { type: 'array', maxItems: 2, items: { type: 'string' } },
      maybe: { type: ['string', 'null'] }
    }
  };
  assert.equal(validate(schema, { name: 'ab', n: 3, mode: 'a', tags: ['x'], maybe: null }).valid, true);
  const bad = validate(schema, { name: 'A', n: 9, mode: 'c', tags: [1, 2, 3], extra: true });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 6, bad.errors.join('\n'));
  assert.match(validate(schema, {}).errors[0], /name: is required/);
  assert.equal(validate(schema, 'str').valid, false);
  assert.equal(validate({ type: 'number' }, Number.NaN).valid, false);
});

test('schema: applyDefaults fills missing properties only', () => {
  const s = { type: 'object', properties: { a: { type: 'integer', default: 7 }, b: { type: 'string', default: 'x' } } };
  assert.deepEqual(applyDefaults(s, { b: 'y' }), { a: 7, b: 'y' });
});

test('config: parseEnv and loadEnvFile never override existing vars', () => {
  assert.deepEqual(parseEnv('# c\nA=1\nB="two"\nC=\n bad line\nD=x=y'), { A: '1', B: 'two', C: '', D: 'x=y' });
  const dir = tmpDir();
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'KEEP=file\nNEW=val\nEMPTY=\n');
  const env = { KEEP: 'orig' };
  assert.deepEqual(loadEnvFile(file, env), ['NEW']);
  assert.equal(env.KEEP, 'orig');
  assert.equal(env.NEW, 'val');
  assert.deepEqual(loadEnvFile(path.join(dir, 'missing'), env), []);
});

test('config: real config/ files load and validate; broken ones are rejected', () => {
  const cfg = loadConfig(ROOT);
  assert.ok(cfg.providers.providers.length >= 4);
  const dir = tmpDir();
  fs.cpSync(path.join(ROOT, 'config'), path.join(dir, 'config'), { recursive: true });
  const p = path.join(dir, 'config', 'providers.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j.providers[0].type = 'bogus';
  fs.writeFileSync(p, JSON.stringify(j));
  assert.throws(() => loadConfig(dir), (e) => e.code === 'CONFIG_INVALID');
  fs.writeFileSync(p, '{not json');
  assert.throws(() => loadConfig(dir), /Invalid JSON/);
});

test('providers.json never contains API key values', () => {
  const text = fs.readFileSync(path.join(ROOT, 'config', 'providers.json'), 'utf8');
  assert.deepEqual(findSecrets(text), []);
});

test('permissions: allow / ask / deny semantics and grants', () => {
  const pm = new PermissionManager({ policy: { 'fs.read': 'allow', 'fs.write': 'ask', network: 'deny', exec: 'ask', mcp: 'ask' } });
  assert.equal(pm.check('fs.read').allowed, true);
  assert.equal(pm.check('fs.write').allowed, false);
  assert.throws(() => pm.require(['fs.read', 'fs.write']), (e) => e.code === 'PERMISSION_DENIED' && e.details.missing[0] === 'fs.write');
  pm.grant('fs.write');
  assert.doesNotThrow(() => pm.require(['fs.write']));
  pm.revoke('fs.write');
  assert.equal(pm.check('fs.write').allowed, false);
  assert.throws(() => pm.grant('network'), /denied by policy/);
  assert.throws(() => pm.check('bogus'), (e) => e.code === 'INVALID_INPUT');
  assert.equal(new PermissionManager({}).check('exec').allowed, false, 'missing policy defaults to deny');
});

const baseTool = (over = {}) => ({
  name: 'demo_tool', source: 'builtin', description: 'Demo', docs: 'Demo docs',
  inputSchema: { type: 'object', required: ['x'], properties: { x: { type: 'integer' }, y: { type: 'integer', default: 2 } } },
  outputSchema: { type: 'object', required: ['sum'], properties: { sum: { type: 'integer' } } },
  permissions: [], handler: async ({ x, y }) => ({ sum: x + y }), ...over
});
const newRegistry = (policy = {}) => new ToolRegistry({ permissions: new PermissionManager({ policy: { 'fs.read': 'allow', 'fs.write': 'ask', network: 'ask', exec: 'ask', mcp: 'ask', ...policy } }) });

test('tool registry: registration requires every documented field', () => {
  const r = newRegistry();
  assert.throws(() => r.register(baseTool({ name: 'Bad Name' })), /name must match/);
  assert.throws(() => r.register(baseTool({ docs: '' })), /docs/);
  assert.throws(() => r.register(baseTool({ outputSchema: undefined })), /outputSchema/);
  assert.throws(() => r.register(baseTool({ permissions: ['root'] })), /permissions/);
  assert.throws(() => r.register(baseTool({ source: 'magic' })), /source/);
  assert.throws(() => r.register(baseTool({ handler: null })), /handler/);
  r.register(baseTool());
  assert.throws(() => r.register(baseTool()), /already registered/);
  assert.equal(r.describe('demo_tool').handler, undefined, 'describe() must not expose handlers');
});

test('tool registry: input validation, defaults, output validation, unknown tool', async () => {
  const r = newRegistry();
  r.register(baseTool());
  assert.deepEqual((await r.invoke('demo_tool', { x: 3 })).output, { sum: 5 });
  const bad = await r.invoke('demo_tool', { x: 'no' });
  assert.equal(bad.error.code, 'INVALID_INPUT');
  assert.equal((await r.invoke('nope', {})).error.code, 'TOOL_NOT_FOUND');
  r.register(baseTool({ name: 'liar', handler: async () => ({ sum: 'text' }) }));
  assert.equal((await r.invoke('liar', { x: 1 })).error.code, 'OUTPUT_INVALID');
});

test('tool registry: permissions enforced, errors contained, timeouts enforced', async () => {
  const r = newRegistry();
  r.register(baseTool({ name: 'needs_exec', permissions: ['exec'] }));
  const denied = await r.invoke('needs_exec', { x: 1 });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'PERMISSION_DENIED');
  r.permissions.grant('exec');
  assert.equal((await r.invoke('needs_exec', { x: 1 })).ok, true);

  r.register(baseTool({ name: 'boom', handler: async () => { throw new Error('kaput'); } }));
  const boom = await r.invoke('boom', { x: 1 });
  assert.equal(boom.ok, false);
  assert.equal(boom.error.message, 'kaput');
  assert.equal(boom.error.stack, undefined);

  r.register(baseTool({ name: 'slow', timeoutMs: 50, handler: () => new Promise((res) => setTimeout(() => res({ sum: 1 }), 500)) }));
  assert.equal((await r.invoke('slow', { x: 1 })).error.code, 'TIMEOUT');
  assert.equal(r.recentInvocations().length, 4);
  assert.equal(JSON.stringify(r.recentInvocations()).includes('kaput'), false, 'audit log keeps no inputs or messages');
});

test('sanitizeToolName keeps double underscores for MCP namespacing', () => {
  assert.equal(sanitizeToolName('mcp__My-Server__Do.It'), 'mcp__my_server__do_it');
});

test('context manager: budget keeps newest messages and reports drops', () => {
  const cm = new ContextManager({ maxTokens: 20 });
  for (let i = 0; i < 6; i++) cm.append('c1', { role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(40) });
  const { messages, dropped } = cm.build('c1');
  assert.equal(messages.length, 2);
  assert.equal(dropped, 4);
  assert.throws(() => cm.append('bad id!', { role: 'user', content: 'x' }), /conversationId/);
  assert.throws(() => cm.append('c1', { role: 'system', content: 'x' }), /role/);
  assert.deepEqual(cm.build('unknown').messages, []);
});

test('task manager: lifecycle, persistence and interrupted-task recovery', () => {
  const dir = tmpDir();
  const store = path.join(dir, 'tasks.json');
  const tm = new TaskManager({ storePath: store });
  const a = tm.create({ title: 'A', input: 'in', agent: 'auto' });
  tm.addStep(a.id, { agent: 'x', status: 'ok' });
  tm.complete(a.id, { ok: true });
  const b = tm.create({ title: 'B', input: 'in', agent: 'auto' });
  const tm2 = new TaskManager({ storePath: store });
  assert.equal(tm2.get(a.id).status, 'completed');
  assert.equal(tm2.get(b.id).status, 'failed');
  assert.equal(tm2.get(b.id).error.code, 'INTERRUPTED');
  assert.equal(tm2.list()[0].stepCount !== undefined, true);
  assert.throws(() => tm.addStep('nope', {}), (e) => e.code === 'NOT_FOUND');
});

test('settings store: validates and persists without secrets', () => {
  const file = path.join(tmpDir(), 'settings.json');
  const s = new SettingsStore(file);
  s.update({ defaultProvider: 'openai', providerModels: { openai: 'm1' } });
  assert.equal(new SettingsStore(file).get().defaultProvider, 'openai');
  assert.throws(() => s.update({ fallbackOrder: 'nope' }), (e) => e.code === 'INVALID_INPUT');
  assert.throws(() => s.update({ providerEnabled: { openai: 'yes' } }), /boolean/);
  assert.throws(() => s.update({ providerModels: { 'Bad Id': 'x' } }), /provider id/);
  assert.throws(() => s.update({ apiKey: 'x' }), /unexpected property/);
});

test('paths: traversal, absolute escape and symlink escape are rejected', () => {
  const base = tmpDir();
  const ws = path.join(base, 'ws');
  const outside = path.join(base, 'outside');
  fs.mkdirSync(ws);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'secret.txt'), 's');
  fs.symlinkSync(outside, path.join(ws, 'link'));
  fs.writeFileSync(path.join(ws, 'ok.txt'), 'x');

  assert.equal(resolveInWorkspace(ws, 'ok.txt', { mustExist: true }), path.join(fs.realpathSync(ws), 'ok.txt'));
  for (const bad of ['../outside/secret.txt', '/etc/passwd', 'a/../../outside', 'link/secret.txt', 'link/new.txt']) {
    assert.throws(() => resolveInWorkspace(ws, bad), (e) => e.code === 'PATH_OUTSIDE_WORKSPACE', bad);
  }
  assert.throws(() => resolveInWorkspace(ws, 'a\0b'), (e) => e.code === 'INVALID_PATH');
  assert.throws(() => resolveInWorkspace(ws, ''), (e) => e.code === 'INVALID_PATH');
  assert.throws(() => resolveInWorkspace(ws, 'missing.txt', { mustExist: true }), (e) => e.code === 'NOT_FOUND');
  assert.doesNotThrow(() => resolveInWorkspace(ws, 'new/dir/file.txt'));
});

test('secrets: detection and redaction', () => {
  const text = `key ${fakeKey()} and Bearer ${'b'.repeat(30)}`;
  assert.deepEqual(findSecrets(text).sort(), ['bearer token', 'openai-style key']);
  const out = redact(text);
  assert.equal(out.includes('aaaa'), false);
  assert.match(out, /\[REDACTED\]/);
  assert.deepEqual(findSecrets('nothing to see'), []);
});
