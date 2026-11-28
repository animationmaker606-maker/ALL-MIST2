import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSystem, tmpDir, ROOT } from './helpers.js';
import { SkillLoader, parseFrontmatter } from '../core/skill-loader.js';
import { McpClient } from '../core/mcp-client.js';

const REQUIRED_SKILLS = ['advanced-reasoning', 'creative-intelligence', 'scientific-research', 'software-engineering', 'repository-analysis', 'file-intelligence', 'image-intelligence', 'video-intelligence', 'quality-assurance'];

test('all nine required skills load, with no errors and valid allowed-tools', () => {
  const { system } = makeSystem();
  assert.deepEqual(system.skills.errors, []);
  assert.deepEqual(system.skills.list().map((s) => s.name).sort(), [...REQUIRED_SKILLS].sort());
  assert.deepEqual(system.skills.validateAgainst(system.registry), []);
  for (const s of system.skills.list()) assert.ok(system.skills.getBody(s.name).length > 100, s.name);
});

test('agent skills and agent tool lists reference things that exist', () => {
  const { system } = makeSystem();
  for (const a of system.agents.values()) {
    for (const s of a.skills) assert.ok(system.skills.has(s), `${a.id} -> skill ${s}`);
    for (const t of a.tools) assert.ok(system.registry.has(t), `${a.id} -> tool ${t}`);
  }
  assert.deepEqual([...system.agents.keys()].sort(), ['coding', 'creative', 'director', 'media', 'qa', 'reasoning', 'research']);
});

test('skills that describe missing capabilities say so (no false capability claims)', () => {
  const read = (n) => fs.readFileSync(path.join(ROOT, 'skills', n, 'SKILL.md'), 'utf8');
  assert.match(read('image-intelligence'), /NOT implemented/);
  assert.match(read('video-intelligence'), /NOT implemented/);
  assert.match(read('scientific-research'), /No general web search/);
});

test('skill loader: invalid skills are reported, not loaded; frontmatter parsing', () => {
  const dir = tmpDir();
  const mk = (name, text) => { fs.mkdirSync(path.join(dir, name)); if (text !== null) fs.writeFileSync(path.join(dir, name, 'SKILL.md'), text); };
  mk('good-one', '---\nname: good-one\ndescription: "A fine skill"\nmetadata:\n  status: ok\n---\n# Body\nhello');
  mk('wrong-name', '---\nname: other\ndescription: x\n---\nbody');
  mk('no-desc', '---\nname: no-desc\n---\nbody');
  mk('no-front', '# nothing');
  mk('empty-dir', null);
  mk('Bad_Name', '---\nname: Bad_Name\ndescription: x\n---\nb');
  const loader = new SkillLoader(dir);
  loader.loadAll();
  assert.deepEqual(loader.list().map((s) => s.name), ['good-one']);
  assert.equal(loader.get('good-one').metadata.status, 'ok');
  assert.equal(loader.getBody('good-one'), '# Body\nhello');
  assert.equal(loader.errors.length, 5);
  assert.throws(() => loader.getBody('nope'), (e) => e.code === 'NOT_FOUND');
  assert.throws(() => parseFrontmatter('no frontmatter'), (e) => e.code === 'SKILL_INVALID');
});

test('adding a skill folder extends the system without code changes', () => {
  const dir = tmpDir();
  fs.cpSync(path.join(ROOT, 'skills'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'brand-new'));
  fs.writeFileSync(path.join(dir, 'brand-new', 'SKILL.md'), '---\nname: brand-new\ndescription: Added at runtime\nallowed-tools: qa_check\n---\nDo the thing.');
  const loader = new SkillLoader(dir);
  assert.equal(loader.loadAll().length, REQUIRED_SKILLS.length + 1);
});

test('skill allowed-tools pointing at unknown tools are flagged', () => {
  const { system } = makeSystem();
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'x-skill'));
  fs.writeFileSync(path.join(dir, 'x-skill', 'SKILL.md'), '---\nname: x-skill\ndescription: d\nallowed-tools: ghost_tool\n---\nb');
  const loader = new SkillLoader(dir);
  loader.loadAll();
  assert.equal(loader.validateAgainst(system.registry)[0].skill, 'x-skill');
});

test('MCP: bundled server connects, lists tools, calls them through the registry, disconnects', async () => {
  const { system } = makeSystem();
  try {
    const st = await system.mcp.connect('example');
    assert.equal(st.connected, true);
    assert.deepEqual(st.tools.sort(), ['mcp__example__echo', 'mcp__example__utc_time']);
    const echo = await system.registry.invoke('mcp__example__echo', { text: 'halo' });
    assert.deepEqual(echo.output.content, [{ type: 'text', text: 'halo' }]);
    assert.equal((await system.registry.invoke('mcp__example__echo', {})).error.code, 'INVALID_INPUT');
    const t = await system.registry.invoke('mcp__example__utc_time', {});
    assert.match(t.output.content[0].text, /^\d{4}-\d\d-\d\dT/);
    await system.mcp.disconnect('example');
    assert.equal(system.registry.has('mcp__example__echo'), false);
    assert.equal(system.mcp.status()[0].connected, false);
  } finally { await system.shutdown(); }
});

test('MCP: unknown, disabled and non-bundled servers are gated', async () => {
  const { system } = makeSystem({
    mutateConfig: (c) => {
      c.mcp.servers.push({ name: 'off', enabled: false, command: 'node', args: [] });
      c.mcp.servers.push({ name: 'ext', enabled: true, trust: 'external', command: 'node', args: ['mcp-servers/example-server/server.js'] });
    }
  });
  try {
    await assert.rejects(system.mcp.connect('nope'), (e) => e.code === 'NOT_FOUND');
    await assert.rejects(system.mcp.connect('off'), (e) => e.code === 'PERMISSION_DENIED');
    await assert.rejects(system.mcp.connect('ext'), (e) => e.code === 'PERMISSION_DENIED' && e.details.missing[0] === 'mcp');
    system.permissions.grant('mcp');
    await system.mcp.connect('ext');
    assert.equal((await system.registry.invoke('mcp__ext__echo', { text: 'x' })).ok, true);
    system.permissions.revoke('mcp');
    assert.equal((await system.registry.invoke('mcp__ext__echo', { text: 'x' })).error.code, 'PERMISSION_DENIED', 'external MCP tools need the grant on every call');
  } finally { await system.shutdown(); }
});

test('MCP client: failing, hanging and crashing servers produce errors, not hangs', async () => {
  const bad = new McpClient({ name: 'missing', command: 'definitely-not-a-command-xyz', timeoutMs: 1000 });
  await assert.rejects(bad.start(), /MCP_ERROR|ENOENT|missing/);
  const hang = new McpClient({ name: 'hang', command: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], timeoutMs: 300 });
  await assert.rejects(hang.start(), (e) => e.code === 'TIMEOUT');
  const crash = new McpClient({ name: 'crash', command: process.execPath, args: ['-e', 'process.exit(3)'], timeoutMs: 2000 });
  await assert.rejects(crash.start(), (e) => e.code === 'MCP_ERROR');
});

test('MCP servers do not inherit the host environment (API keys stay private)', async () => {
  process.env.AM_TEST_SECRET = 'leak-me';
  const script = 'process.stdin.on("data",()=>{});console.log(JSON.stringify({jsonrpc:"2.0",id:1,result:{serverInfo:{name:String(process.env.AM_TEST_SECRET)}}}))';
  const c = new McpClient({ name: 'envcheck', command: process.execPath, args: ['-e', script], timeoutMs: 2000 });
  try {
    const info = await c.start();
    assert.equal(info.name, 'undefined');
  } finally { delete process.env.AM_TEST_SECRET; await c.stop(); }
});
