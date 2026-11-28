import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProviders, MockProvider } from '../providers/index.js';
import { ModelRouter } from '../core/model-router.js';
import { SettingsStore } from '../core/settings-store.js';
import { MOCK_MARKER } from '../providers/mock.js';
import { stubServer, jsonReply } from './helpers.js';

const cfg = (baseUrl, over = {}) => ({
  defaultProvider: 'auto', fallbackOrder: ['a', 'b', 'c'], timeoutMs: 3000,
  providers: [
    { id: 'a', type: 'openai-compatible', baseUrl, apiKeyEnv: 'KEY_A', defaultModel: 'model-a', models: ['model-a'] },
    { id: 'b', type: 'anthropic', baseUrl, apiKeyEnv: 'KEY_B', defaultModel: 'model-b', models: ['model-b'] },
    { id: 'c', type: 'openai-compatible', baseUrl, apiKeyEnv: null, requiresKey: false, enabled: false, defaultModel: 'model-c' },
    { id: 'mock', type: 'mock', requiresKey: false, fallbackEligible: false, defaultModel: 'mock-1' },
    ...(over.extra ?? [])
  ]
});
const makeRouter = (baseUrl, env, settings = new SettingsStore(null), extra) => {
  const config = cfg(baseUrl, { extra });
  return new ModelRouter({ providers: createProviders(config, { env }), config, settings });
};
const messages = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }];
const openaiOk = (text) => ({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 4 } });

test('openai-compatible: sends bearer key to /chat/completions and parses the reply', async () => {
  const srv = await stubServer((rec, res) => jsonReply(res, 200, openaiOk('hello from a')));
  try {
    const r = await makeRouter(srv.url, { KEY_A: 'key-a-value-1234' }).chat({ messages, provider: 'a' });
    assert.equal(r.text, 'hello from a');
    assert.equal(r.provider, 'a');
    assert.equal(r.model, 'model-a');
    assert.deepEqual(r.usage, { inputTokens: 3, outputTokens: 4 });
    const req = srv.requests[0];
    assert.equal(req.url, '/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer key-a-value-1234');
    const body = JSON.parse(req.body);
    assert.equal(body.model, 'model-a');
    assert.deepEqual(body.messages, messages);
  } finally { await srv.close(); }
});

test('anthropic: x-api-key header, system prompt split out, alternating turns merged', async () => {
  const srv = await stubServer((rec, res) => jsonReply(res, 200, { content: [{ type: 'text', text: 'hello from b' }], usage: { input_tokens: 5, output_tokens: 6 } }));
  try {
    const router = makeRouter(srv.url, { KEY_B: 'key-b-value-1234' });
    const r = await router.chat({ provider: 'b', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'one' }, { role: 'user', content: 'two' }, { role: 'assistant', content: 'ok' }] });
    assert.equal(r.text, 'hello from b');
    const req = srv.requests[0];
    assert.equal(req.url, '/v1/messages');
    assert.equal(req.headers['x-api-key'], 'key-b-value-1234');
    assert.ok(req.headers['anthropic-version']);
    const body = JSON.parse(req.body);
    assert.equal(body.system, 'S');
    assert.deepEqual(body.messages, [{ role: 'user', content: 'one\n\ntwo' }, { role: 'assistant', content: 'ok' }]);
  } finally { await srv.close(); }
});

test('fallback: failing provider is skipped and the next one answers; attempts are reported', async () => {
  const srv = await stubServer((rec, res) => {
    if (rec.url === '/chat/completions') return jsonReply(res, 500, { error: 'upstream down' });
    return jsonReply(res, 200, { content: [{ type: 'text', text: 'rescued by b' }] });
  });
  try {
    const r = await makeRouter(srv.url, { KEY_A: 'key-a-value-1234', KEY_B: 'key-b-value-1234' }).chat({ messages });
    assert.equal(r.text, 'rescued by b');
    assert.equal(r.provider, 'b');
    // 'c' is disabled: recorded first as skipped, then a fails, then b succeeds.
    assert.deepEqual(r.attempts.map((a) => [a.provider, a.ok, Boolean(a.skipped)]), [['c', false, true], ['a', false, false], ['b', true, false]]);
    assert.match(r.attempts[1].error, /HTTP 500/);
  } finally { await srv.close(); }
});

test('fallback can be disabled, and unavailable providers are reported as skipped', async () => {
  const srv = await stubServer((rec, res) => jsonReply(res, 500, { error: 'x' }));
  try {
    const router = makeRouter(srv.url, { KEY_A: 'key-a-value-1234', KEY_B: 'key-b-value-1234' });
    await assert.rejects(router.chat({ messages, provider: 'a', fallback: false }), (e) => e.code === 'ALL_PROVIDERS_FAILED' && e.details.attempts.length === 1);
    const noKey = makeRouter(srv.url, {});
    await assert.rejects(noKey.chat({ messages, provider: 'a', fallback: false }), (e) => e.code === 'NO_PROVIDER' && /missing API key/.test(e.details.attempts[0].error));
  } finally { await srv.close(); }
});

test('mock provider is never used as an automatic fallback for a failed real provider', async () => {
  const srv = await stubServer((rec, res) => jsonReply(res, 500, { error: 'x' }));
  try {
    const router = makeRouter(srv.url, { KEY_A: 'key-a-value-1234' });
    await assert.rejects(router.chat({ messages }), (e) => e.code === 'ALL_PROVIDERS_FAILED');
    assert.equal(router.isMockActive(), false);
  } finally { await srv.close(); }
});

test('mock provider is used when nothing real is configured, and is clearly marked', async () => {
  const router = makeRouter('http://127.0.0.1:1', {});
  assert.equal(router.defaultProviderId(), 'mock');
  assert.equal(router.isMockActive(), true);
  const r = await router.chat({ messages });
  assert.equal(r.mock, true);
  assert.ok(r.text.startsWith(MOCK_MARKER));
});

test('provider errors never leak credentials; descriptions never include keys', async () => {
  const leaked = `sk-${'z'.repeat(30)}`;
  const srv = await stubServer((rec, res) => jsonReply(res, 401, { error: `bad key ${leaked}` }));
  try {
    const router = makeRouter(srv.url, { KEY_A: 'key-a-value-1234' });
    await assert.rejects(router.chat({ messages, provider: 'a', fallback: false }), (e) => !e.message.includes(leaked) && !JSON.stringify(e.details).includes(leaked));
    const described = JSON.stringify(router.list());
    assert.equal(described.includes('key-a-value-1234'), false);
    assert.match(described, /"keySource":"environment"/);
  } finally { await srv.close(); }
});

test('session key overrides the environment and can be cleared; malformed responses and timeouts fail cleanly', async () => {
  const srv = await stubServer((rec, res) => {
    if (rec.headers.authorization === 'Bearer session-key-123456') return jsonReply(res, 200, openaiOk('session ok'));
    if (rec.headers.authorization === 'Bearer slow') return;
    return jsonReply(res, 200, { nothing: true });
  });
  try {
    const router = makeRouter(srv.url, { KEY_A: 'env-key-value-12' });
    await assert.rejects(router.chat({ messages, provider: 'a', fallback: false }), /no message content/);
    router.providers.get('a').sessionKey = 'session-key-123456';
    assert.equal((await router.chat({ messages, provider: 'a', fallback: false })).text, 'session ok');
    router.providers.get('a').sessionKey = 'slow';
    router.providers.get('a').timeoutMs = 150;
    await assert.rejects(router.chat({ messages, provider: 'a', fallback: false }), /timed out/);
  } finally { await srv.close(); }
});

test('settings: default provider, per-provider model and enable overrides drive routing', async () => {
  const srv = await stubServer((rec, res) => jsonReply(res, 200, openaiOk(`model=${JSON.parse(rec.body).model}`)));
  try {
    const settings = new SettingsStore(null);
    const router = makeRouter(srv.url, { KEY_A: 'key-a-value-1234' }, settings);
    settings.update({ providerModels: { a: 'custom-model' } });
    assert.equal((await router.chat({ messages })).text, 'model=custom-model');
    settings.update({ providerEnabled: { a: false } });
    router.applyEnabledOverrides();
    assert.equal(router.defaultProviderId(), 'mock');
    settings.update({ providerEnabled: { a: true, c: true }, defaultProvider: 'a', fallbackOrder: ['c', 'a'] });
    router.applyEnabledOverrides();
    assert.equal(router.defaultProviderId(), 'a');
    assert.deepEqual(router.fallbackOrder(), ['c', 'a']);
  } finally { await srv.close(); }
});

test('MockProvider supports scripted responses for tests', async () => {
  const p = new MockProvider({ id: 'm', type: 'mock', defaultModel: 'x' }, { respond: (msgs) => `saw ${msgs.length}` });
  assert.equal((await p.chat({ messages })).text, 'saw 2');
});
