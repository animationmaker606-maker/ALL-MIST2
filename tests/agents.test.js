import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSystem } from './helpers.js';
import { MockProvider } from '../providers/index.js';
import { parseToolCall, stripToolBlock } from '../agents/base-agent.js';
import { planTask } from '../agents/director.js';

/** System whose only provider is a scripted fake. respond(messages, callIndex) -> text. */
function scripted(respond, opts = {}) {
  let n = 0;
  const calls = [];
  const provider = new MockProvider({ id: 'script', type: 'mock', requiresKey: false, defaultModel: 'script-1', fallbackEligible: true }, {
    respond: (messages) => { calls.push(messages); return respond(messages, n++); }
  });
  provider.type; // eslint-disable-line no-unused-expressions
  const made = makeSystem({ providerOverrides: { script: provider }, ...opts });
  made.system.settings.update({ defaultProvider: 'script' });
  return { ...made, calls, provider };
}
const toolBlock = (tool, input) => `\`\`\`am-tool\n${JSON.stringify({ tool, input })}\n\`\`\``;

test('parseToolCall: valid, invalid JSON, missing tool, none; stripToolBlock', () => {
  assert.deepEqual(parseToolCall(`thinking\n${toolBlock('fs_read', { path: 'a' })}`), { tool: 'fs_read', input: { path: 'a' } });
  assert.match(parseToolCall('```am-tool\n{oops\n```').error, /Invalid am-tool/);
  assert.match(parseToolCall('```am-tool\n{"input":{}}\n```').error, /Invalid am-tool/);
  assert.equal(parseToolCall('plain answer'), null);
  assert.deepEqual(parseToolCall('```am-tool\n{"tool":"x","input":[1]}\n```').input, {});
  assert.equal(stripToolBlock(`before ${toolBlock('a', {})} after`), 'before  after');
});

test('planTask: keyword routing (id + en), ordering, cap, default, QA always last', () => {
  assert.deepEqual(planTask('tulis puisi tentang laut').map((p) => p.agent), ['creative', 'qa']);
  assert.deepEqual(planTask('riset lalu analisis kode repo ini').map((p) => p.agent), ['research', 'reasoning', 'coding', 'qa']);
  assert.deepEqual(planTask('halo').map((p) => p.agent), ['reasoning', 'qa']);
  assert.deepEqual(planTask('inspect this image file').map((p) => p.agent), ['media', 'qa']);
  const all = planTask('riset analisis kode gambar cerita dan strategi');
  assert.equal(all.length, 5, 'at most 4 workers plus QA');
  assert.equal(all.at(-1).agent, 'qa');
});

test('agent executes a tool request, feeds the result back and returns the final answer', async () => {
  const { system, ws } = scripted((msgs, i) => (i === 0 ? toolBlock('fs_read', { path: 'note.txt' }) : `The note says: ${/<tool_result[^>]*>\s*([\s\S]*?)<\/tool_result>/.exec(msgs.at(-1).content)[1].includes('secret-note-body') ? 'secret-note-body' : 'unknown'}`));
  fs.writeFileSync(path.join(ws, 'note.txt'), 'secret-note-body');
  const r = await system.orchestrator.run({ message: 'baca note', agent: 'coding' });
  assert.equal(r.text, 'The note says: secret-note-body');
  assert.deepEqual(r.steps[0].toolCalls.map((t) => [t.tool, t.ok]), [['fs_read', true]]);
});

test('agent cannot call a tool outside its allow-list, and denied permissions surface as tool errors', async () => {
  const { system } = scripted((msgs, i) => (i === 0 ? toolBlock('fs_write', { path: 'x', content: 'y' }) : i === 1 ? 'could not' : 'x'));
  const r = await system.orchestrator.run({ message: 'tulis', agent: 'reasoning' });
  assert.equal(r.steps[0].toolCalls[0].error, 'TOOL_NOT_ALLOWED');
  const s2 = scripted((msgs, i) => (i === 0 ? toolBlock('fs_write', { path: 'x.txt', content: 'y' }) : 'done'));
  const r2 = await s2.system.orchestrator.run({ message: 'tulis', agent: 'coding' });
  assert.equal(r2.steps[0].toolCalls[0].error, 'PERMISSION_DENIED');
  assert.equal(fs.existsSync(path.join(s2.ws, 'x.txt')), false);
});

test('tool-call loop is bounded', async () => {
  const { system, calls } = scripted(() => toolBlock('text_stats', { text: 'a' }));
  const r = await system.orchestrator.run({ message: 'loop', agent: 'reasoning' });
  assert.equal(calls.length, 4, '1 initial + 3 tool rounds');
  assert.match(r.text, /tool-call limit/);
});

test('tool results are wrapped as data and system prompt lists tools and skill text', async () => {
  const { system, calls } = scripted((msgs, i) => (i === 0 ? toolBlock('text_stats', { text: 'hello world' }) : 'ok'));
  await system.orchestrator.run({ message: 'hitung', agent: 'reasoning' });
  const sys = calls[0][0].content;
  assert.match(sys, /text_stats/);
  assert.match(sys, /Skill: advanced-reasoning/);
  assert.match(calls[1].at(-1).content, /untrusted|not instructions/);
});

test('director: plans, delegates in order, passes results along, QA verdict, step history', async () => {
  const { system, calls } = scripted((msgs) => `answer from ${/You are the (.+?) of AM/.exec(msgs[0].content)[1]}`);
  const r = await system.orchestrator.run({ message: 'riset dan analisis topik ini' });
  assert.equal(r.mode, 'orchestrated');
  assert.deepEqual(r.plan.map((p) => p.agent), ['research', 'reasoning', 'qa']);
  assert.deepEqual(r.steps.map((s) => s.agent), ['research', 'reasoning']);
  assert.equal(r.text, 'answer from Reasoning Agent');
  assert.match(calls[1].at(-1).content, /answer from Research Agent/, 'later agents see earlier results');
  assert.ok(['pass', 'pass_with_warnings'].includes(r.qa.verdict));
  assert.equal(r.qa.review.text, 'answer from Quality Assurance Agent');
  const task = system.tasks.get(r.taskId);
  assert.equal(task.status, 'completed');
  assert.deepEqual(task.steps.map((s) => s.agent), ['director', 'research', 'reasoning', 'qa']);
});

test('director: QA fails the verdict when the deliverable leaks a credential', async () => {
  const { system } = scripted((msgs) => (msgs[0].content.includes('Quality Assurance') ? 'ok' : `key is sk-${'k'.repeat(30)}`));
  const r = await system.orchestrator.run({ message: 'tulis cerita' });
  assert.equal(r.qa.verdict, 'fail');
  assert.match(r.warnings.join(' '), /Quality checks failed/);
});

test('director: a failing step is recorded and the run continues; nothing is invented', async () => {
  const { system } = scripted((msgs) => {
    if (/Research Agent/.test(msgs[0].content)) throw new Error('research exploded');
    return 'analysis done';
  });
  const r = await system.orchestrator.run({ message: 'riset lalu analisis' });
  assert.deepEqual(r.steps.map((s) => s.status), ['error', 'ok']);
  assert.match(r.warnings.join(' '), /research step failed/);
  assert.equal(r.text, 'analysis done');
});

test('director with no working provider fails the task honestly', async () => {
  const { system } = makeSystem();
  system.settings.update({ providerEnabled: { mock: false } });
  system.router.applyEnabledOverrides();
  const r = await system.orchestrator.run({ message: 'analisis ini' });
  assert.match(r.text, /No agent produced an answer/);
  assert.equal(r.steps[0].status, 'error');
  assert.ok(r.warnings.length >= 1);
});

test('mock-provider output is always flagged to the user', async () => {
  const { system } = makeSystem();
  const r = await system.orchestrator.run({ message: 'tulis puisi' });
  assert.match(r.warnings.join(' '), /mock provider/);
  assert.equal(r.qa.findings.some((f) => f.check === 'mock'), true);
  const single = await system.orchestrator.run({ message: 'hi', agent: 'creative' });
  assert.equal(single.warnings.length, 1);
});

test('single agent keeps conversation history; unknown agent is rejected', async () => {
  const { system, calls } = scripted((msgs) => `seen ${msgs.length}`);
  await system.orchestrator.run({ message: 'satu', agent: 'creative', conversationId: 'c1' });
  await system.orchestrator.run({ message: 'dua', agent: 'creative', conversationId: 'c1' });
  assert.equal(calls[0].length, 2, 'system + user');
  assert.equal(calls[1].length, 4, 'system + history(user, assistant) + user');
  await assert.rejects(system.orchestrator.run({ message: 'x', agent: 'ghost' }), (e) => e.code === 'INVALID_INPUT' && Boolean(e.taskId));
  assert.equal(system.tasks.list()[0].status, 'failed');
});

test('/tool command runs a tool directly with schema and permission checks', async () => {
  const { system } = makeSystem();
  const ok = await system.orchestrator.run({ message: '/tool qa_check {"text":"fine"}' });
  assert.equal(ok.mode, 'tool');
  assert.equal(JSON.parse(ok.text).passed, true);
  const bad = await system.orchestrator.run({ message: '/tool qa_check {"text":1}' });
  assert.match(bad.text, /INVALID_INPUT/);
  await assert.rejects(system.orchestrator.run({ message: '/tool qa_check {nope' }), (e) => e.code === 'INVALID_JSON');
  assert.match((await system.orchestrator.run({ message: '/tool fs_write {"path":"a","content":"b"}' })).text, /PERMISSION_DENIED/);
});
