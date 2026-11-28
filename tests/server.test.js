import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSystem, rawRequest, stubServer, jsonReply, ROOT } from './helpers.js';
import { createHttpServer, startServer } from '../backend/server.js';

async function boot({ token = null, system } = {}) {
  const made = system ? { system } : makeSystem();
  const server = await startServer({ host: '127.0.0.1', port: 0, token, system: made.system });
  const port = server.address().port;
  const req = (method, p, body, headers = {}) => rawRequest({ port, method, path: p, body, headers: { host: `127.0.0.1:${port}`, ...headers } });
  return { ...made, server, port, req, close: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); await made.system.shutdown(); } };
}

test('serves the frontend with strict security headers', async () => {
  const s = await boot();
  try {
    const r = await s.req('GET', '/');
    assert.equal(r.status, 200);
    assert.match(r.text, /AM - ALL MIST/);
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.equal((await s.req('GET', '/js/app.js')).status, 200);
    assert.equal((await s.req('GET', '/css/styles.css')).headers['content-type'], 'text/css; charset=utf-8');
    assert.equal((await s.req('GET', '/nope.html')).status, 404);
  } finally { await s.close(); }
});

test('static serving cannot escape the frontend folder', async () => {
  const s = await boot();
  try {
    for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/.env.example', '/js/../../config/providers.json']) {
      const r = await s.req('GET', p);
      assert.ok(r.status === 404 || r.status === 400, `${p} -> ${r.status}`);
      assert.equal(r.text.includes('am-ecosystem'), false);
      assert.equal(r.text.includes('apiKeyEnv'), false);
    }
  } finally { await s.close(); }
});

test('malformed URL encoding is a 400, not a 500', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('GET', '/%E0%A4%A')).status, 400);
    assert.equal((await s.req('GET', '/%00')).status, 400);
  } finally { await s.close(); }
});

test('health, state, providers, agents, tools, skills, mcp, repos, tasks, permissions, settings endpoints respond', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('GET', '/api/health')).json.ok, true);
    const state = (await s.req('GET', '/api/state')).json;
    assert.equal(state.mockActive, true);
    assert.equal(state.counts.skills, 9);
    assert.equal(state.counts.agents, 7);
    assert.equal((await s.req('GET', '/api/providers')).json.providers.length, 5);
    assert.equal((await s.req('GET', '/api/agents')).json.agents.length, 7);
    assert.ok((await s.req('GET', '/api/tools')).json.tools.length >= 14);
    assert.equal((await s.req('GET', '/api/skills')).json.skills.length, 9);
    assert.match((await s.req('GET', '/api/skills/quality-assurance')).json.body, /Quality Assurance/);
    assert.equal((await s.req('GET', '/api/skills/ghost')).status, 400);
    assert.equal((await s.req('GET', '/api/mcp')).json.servers[0].name, 'example');
    assert.deepEqual((await s.req('GET', '/api/repos')).json.cloned, []);
    assert.deepEqual((await s.req('GET', '/api/tasks')).json.tasks, []);
    assert.equal((await s.req('GET', '/api/permissions')).json.permissions.length, 5);
    assert.deepEqual((await s.req('GET', '/api/settings')).json.settings, {});
  } finally { await s.close(); }
});

test('chat endpoint validates input and runs the orchestrator', async () => {
  const s = await boot();
  try {
    const ok = await s.req('POST', '/api/chat', { message: 'tulis puisi singkat', conversationId: 'abc' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.mode, 'orchestrated');
    assert.ok(ok.json.warnings.some((w) => /mock/i.test(w)));
    for (const bad of [{}, { message: '' }, { message: 5 }, { message: 'x', agent: 'ghost' }, { message: 'x', provider: 'ghost' }, { message: 'x', conversationId: 'bad id!' }, { message: 'x'.repeat(20001) }]) {
      assert.equal((await s.req('POST', '/api/chat', bad)).status, 400, JSON.stringify(bad).slice(0, 40));
    }
    assert.equal((await s.req('POST', '/api/chat', '{broken')).json.error.code, 'INVALID_JSON');
    assert.equal((await s.req('POST', '/api/chat', '[1]')).json.error.code, 'INVALID_JSON');
    assert.equal((await s.req('GET', '/api/tasks')).json.tasks.length, 1);
  } finally { await s.close(); }
});

test('oversized request bodies are rejected', async () => {
  const s = await boot();
  try {
    const r = await s.req('POST', '/api/chat', JSON.stringify({ message: 'x'.repeat(1_100_000) }));
    assert.equal(r.status, 413);
  } finally { await s.close(); }
});

test('unknown routes and wrong methods', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('GET', '/api/nope')).status, 404);
    assert.equal((await s.req('DELETE', '/api/health')).status, 405);
    assert.equal((await s.req('POST', '/api/tools/ghost_tool/invoke', {})).status, 400);
  } finally { await s.close(); }
});

test('tool invoke endpoint enforces permissions; grants via API take effect; deny policy cannot be granted', async () => {
  const s = await boot();
  try {
    const denied = (await s.req('POST', '/api/tools/fs_write/invoke', { input: { path: 'a.txt', content: 'x' } })).json;
    assert.equal(denied.error.code, 'PERMISSION_DENIED');
    assert.equal((await s.req('POST', '/api/permissions/grant', { permission: 'fs.write' })).status, 200);
    assert.equal((await s.req('POST', '/api/tools/fs_write/invoke', { input: { path: 'a.txt', content: 'x' } })).json.ok, true);
    assert.equal(fs.readFileSync(path.join(s.ws, 'a.txt'), 'utf8'), 'x');
    await s.req('POST', '/api/permissions/revoke', { permission: 'fs.write' });
    assert.equal((await s.req('POST', '/api/tools/fs_write/invoke', { input: { path: 'b.txt', content: 'x', overwrite: true } })).json.error.code, 'PERMISSION_DENIED');
    assert.equal((await s.req('POST', '/api/permissions/grant', { permission: 'bogus' })).status, 400);
  } finally { await s.close(); }
});

test('API keys: session key is accepted, never echoed back, never written to disk, used for requests', async () => {
  const llm = await stubServer((rec, res) => jsonReply(res, 200, { choices: [{ message: { content: 'real reply' } }] }));
  const secret = 'my-very-secret-session-key-123';
  const s = await boot({ system: makeSystem({ mutateConfig: (c) => { c.providers.providers.find((p) => p.id === 'openai').baseUrl = llm.url; } }).system });
  try {
    const put = await s.req('PUT', '/api/providers/openai/key', { key: secret });
    assert.equal(put.status, 200);
    assert.equal(put.text.includes(secret), false);
    assert.equal((await s.req('GET', '/api/providers')).text.includes(secret), false);
    assert.equal((await s.req('GET', '/api/state')).text.includes(secret), false);
    const test = (await s.req('POST', '/api/providers/openai/test', {})).json;
    assert.equal(test.ok, true);
    assert.equal(llm.requests[0].headers.authorization, `Bearer ${secret}`);
    for (const dir of [s.system.dataDir, s.system.workspace]) {
      for (const f of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile())) {
        assert.equal(fs.readFileSync(path.join(dir, f.name), 'utf8').includes(secret), false, `${f.name} must not contain the key`);
      }
    }
    assert.equal((await s.req('DELETE', '/api/providers/openai/key')).json.keySource, 'none');
    assert.equal((await s.req('PUT', '/api/providers/openai/key', { key: 'short' })).status, 400);
    assert.equal((await s.req('PUT', '/api/providers/mock/key', { key: secret })).status, 400);
    assert.equal((await s.req('PUT', '/api/providers/ghost/key', { key: secret })).status, 404);
  } finally { await s.close(); await llm.close(); }
});

test('settings endpoint validates provider ids and persists', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('PUT', '/api/settings', { defaultProvider: 'ghost' })).status, 400);
    assert.equal((await s.req('PUT', '/api/settings', { fallbackOrder: ['openai', 'ghost'] })).status, 400);
    assert.equal((await s.req('PUT', '/api/settings', { providerModels: { ghost: 'x' } })).status, 400);
    assert.equal((await s.req('PUT', '/api/settings', { apiKey: 'x' })).status, 400, 'unknown (secret-like) fields are rejected');
    const ok = await s.req('PUT', '/api/settings', { defaultProvider: 'mock', providerModels: { openai: 'm-x' } });
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(fs.readFileSync(path.join(s.system.dataDir, 'settings.json'), 'utf8')).providerModels.openai, 'm-x');
  } finally { await s.close(); }
});

test('MCP endpoints connect and disconnect the bundled server', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('POST', '/api/mcp/example/connect', {})).json.server.connected, true);
    assert.equal((await s.req('POST', '/api/tools/mcp__example__echo/invoke', { input: { text: 'hi' } })).json.ok, true);
    assert.equal((await s.req('POST', '/api/mcp/example/disconnect', {})).json.servers[0].connected, false);
    assert.equal((await s.req('POST', '/api/mcp/ghost/connect', {})).status, 404);
  } finally { await s.close(); }
});

test('repo endpoints validate names and URLs', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('POST', '/api/repos/analyze', { name: '../..' })).status, 400);
    assert.equal((await s.req('POST', '/api/repos/analyze', { name: 'missing' })).json.error.code, 'NOT_FOUND');
    assert.equal((await s.req('POST', '/api/repos/clone', { url: 'https://evil.com/o/r' })).status, 400);
    assert.equal((await s.req('POST', '/api/repos/info', { url: 'git@github.com:o/r' })).status, 400);
    assert.equal((await s.req('POST', '/api/repos/clone', { url: 'https://github.com/o/r' })).json.error.code, 'PERMISSION_DENIED');
  } finally { await s.close(); }
});

test('without a token: foreign Host header (DNS rebinding) and cross-origin writes are rejected', async () => {
  const s = await boot();
  try {
    assert.equal((await s.req('GET', '/api/health', undefined, { host: 'evil.example.com' })).status, 403);
    assert.equal((await s.req('POST', '/api/chat', { message: 'x' }, { origin: 'http://evil.example.com' })).status, 403);
    assert.equal((await s.req('POST', '/api/permissions/grant', { permission: 'exec' }, { origin: 'https://evil.example.com' })).status, 403);
    assert.equal(s.system.permissions.check('exec').allowed, false);
    assert.equal((await s.req('POST', '/api/chat', { message: 'x' }, { origin: `http://127.0.0.1:${s.port}` })).status, 200);
  } finally { await s.close(); }
});

test('with a token: /api requires the bearer token, static files stay public', async () => {
  const s = await boot({ token: 'tok-1234567890' });
  try {
    assert.equal((await s.req('GET', '/api/health')).status, 401);
    assert.equal((await s.req('GET', '/api/health', undefined, { authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await s.req('GET', '/api/health', undefined, { authorization: 'Basic tok-1234567890' })).status, 401);
    assert.equal((await s.req('GET', '/api/health', undefined, { authorization: 'Bearer tok-1234567890' })).status, 200);
    assert.equal((await s.req('GET', '/')).status, 200);
  } finally { await s.close(); }
});

test('refuses to bind to a non-loopback address without a token', async () => {
  const { system } = makeSystem();
  await assert.rejects(startServer({ host: '0.0.0.0', port: 0, system }), (e) => e.code === 'CONFIG_INVALID' && /AM_API_TOKEN/.test(e.message));
  const server = await startServer({ host: '0.0.0.0', port: 0, token: 'tok-1234567890', system });
  server.close();
  await system.shutdown();
});

test('internal errors never leak stack traces or file paths', async () => {
  const { system } = makeSystem();
  system.tasks.list = () => { throw new Error(`boom at ${ROOT}/secret/path`); };
  const s = await boot({ system });
  try {
    const r = await s.req('GET', '/api/tasks');
    assert.equal(r.status, 500);
    assert.equal(r.json.error.message, 'Internal server error');
    assert.equal(r.text.includes(ROOT), false);
  } finally { await s.close(); }
});

test('createHttpServer is exported for embedding', () => {
  assert.equal(typeof createHttpServer, 'function');
});
