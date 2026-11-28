import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, makeSystem } from './helpers.js';
import { buildRoutes } from '../backend/routes.js';
import { findSecrets } from '../shared/secrets.js';

const FRONT = path.join(ROOT, 'frontend');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const jsFiles = walk(FRONT).filter((f) => f.endsWith('.js'));

/** Every request() call in frontend/js/api.js must hit an existing backend route with the same method. */
test('api contract: each frontend API call matches a backend route', () => {
  const { system } = makeSystem();
  const routes = buildRoutes(system);
  const src = fs.readFileSync(path.join(FRONT, 'js', 'api.js'), 'utf8');
  const calls = [...src.matchAll(/request\('(GET|POST|PUT|DELETE)',\s*[`'"]([^`'"]+)[`'"]/g)];
  assert.ok(calls.length >= 25, `found ${calls.length} calls`);
  for (const [, method, rawPath] of calls) {
    const concrete = rawPath.replace(/\$\{[^}]+\}/g, 'a1b2'); // matches every id pattern (hex task ids, tool/skill/provider names)
    const hit = routes.find(([m, re]) => m === method && re.test(concrete));
    assert.ok(hit, `${method} ${rawPath} has no backend route`);
  }
});

test('frontend never uses innerHTML/outerHTML/eval/document.write (XSS hardening)', () => {
  for (const f of jsFiles) {
    const text = fs.readFileSync(f, 'utf8');
    for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
      assert.equal(text.includes(banned), false, `${path.relative(ROOT, f)} uses ${banned}`);
    }
  }
});

test('views mount content with the null-safe helper (regression: native append printed "null")', () => {
  for (const f of walk(path.join(FRONT, 'js', 'views'))) {
    const text = fs.readFileSync(f, 'utf8');
    assert.equal(/\b(root|detail|out)\.append\(/.test(text), false, `${path.relative(ROOT, f)} must use mount() for containers`);
  }
});

test('frontend has no inline scripts or styles (CSP) and loads only same-origin assets', () => {
  const html = fs.readFileSync(path.join(FRONT, 'index.html'), 'utf8');
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false);
  assert.equal(/\sstyle=/i.test(html), false);
  assert.equal(/https?:\/\//i.test(html), false);
  assert.match(html, /name="viewport"/);
});

test('frontend contains no credentials and never reads provider keys from state', () => {
  for (const f of jsFiles) assert.deepEqual(findSecrets(fs.readFileSync(f, 'utf8')), [], f);
  const { system } = makeSystem({ env: { OPENAI_API_KEY: 'env-secret-key-value-1' } });
  const routes = buildRoutes(system);
  const state = routes.find(([m, re]) => m === 'GET' && re.test('/api/state'))[2];
  return state({}).then((s) => assert.equal(JSON.stringify(s).includes('env-secret-key-value-1'), false));
});

test('every required UI feature has a view module wired into the router', () => {
  const app = fs.readFileSync(path.join(FRONT, 'js', 'app.js'), 'utf8');
  for (const route of ['dashboard', 'chat', 'tools', 'skills', 'repos', 'tasks', 'api', 'settings']) assert.match(app, new RegExp(`\\['${route}'`), route);
  const chat = fs.readFileSync(path.join(FRONT, 'js', 'views', 'chat.js'), 'utf8');
  assert.match(chat, /id: 'agent'/, 'agent selector');
  assert.match(chat, /id: 'provider'/, 'provider selector');
  assert.match(chat, /id: 'model'/, 'model selector');
});

test('dashboard lists unimplemented features honestly', () => {
  const dash = fs.readFileSync(path.join(FRONT, 'js', 'views', 'dashboard.js'), 'utf8');
  for (const phrase of ['Belum diimplementasi', 'vision', 'Streaming', 'transkripsi']) assert.match(dash, new RegExp(phrase));
});
