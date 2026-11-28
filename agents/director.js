import { Agent } from './base-agent.js';
import { verifyDeliverable } from './qa-agent.js';

export const directorAgent = new Agent({
  id: 'director',
  name: 'Director Agent',
  description: 'Plans a task, delegates steps to specialist agents, passes results along, runs QA and reports.',
  role: 'You coordinate specialist agents. (Planning and reporting are implemented in code; this persona is used when you are addressed directly.)',
  skills: [],
  tools: [],
  temperature: 0.2
});

const RULES = [
  { agent: 'research', re: /\b(riset|research|literatur|jurnal|paper|studi|sumber|bandingkan|compare|fakta|referensi|survey)\b/i, why: 'needs gathering facts or sources' },
  { agent: 'reasoning', re: /\b(mengapa|kenapa|why|analisis|analyze|analyse|logika|hitung|calculate|strategi|strategy|keputusan|decision|trade-?off|evaluasi|rencana|plan)\b/i, why: 'needs structured analysis' },
  { agent: 'coding', re: /\b(kode|code|bug|fungsi|function|script|skrip|test|refactor|implement|program|repo|repository|github|debug|compile|api)\b/i, why: 'involves code or repositories' },
  { agent: 'media', re: /\b(gambar|image|foto|photo|video|png|jpe?g|gif|webp|mp4|mov|file|berkas|metadata)\b/i, why: 'involves media or file inspection' },
  { agent: 'creative', re: /\b(cerita|story|puisi|poem|tulis|write|desain|design|ide|idea|kreatif|creative|slogan|brainstorm|copy|nama|naming|konsep|concept)\b/i, why: 'needs creative output' }
];
const ORDER = ['research', 'reasoning', 'coding', 'media', 'creative'];

/**
 * Deterministic keyword planner (Indonesian + English). It is a heuristic, not an LLM planner:
 * it picks specialists whose keywords appear, orders them research -> reasoning -> coding ->
 * media -> creative, caps the plan at 4 working steps and always appends a QA step.
 */
export function planTask(text) {
  const hit = RULES.filter((r) => r.re.test(text));
  let chosen = hit.length ? hit : [{ agent: 'reasoning', why: 'no specialist keywords matched; defaulting to general analysis' }];
  chosen = [...chosen].sort((a, b) => ORDER.indexOf(a.agent) - ORDER.indexOf(b.agent)).slice(0, 4);
  return [
    ...chosen.map((c) => ({ agent: c.agent, why: c.why })),
    { agent: 'qa', why: 'verify the deliverable before reporting' }
  ];
}

/**
 * Execute a plan: run specialists in sequence (each sees prior results), then QA, then report.
 * Failures in one step are recorded and the run continues; the QA verdict reflects the outcome.
 */
export async function runDirector({ task, agents, router, registry, skillLoader, tasks, taskId, provider, model, fallback }) {
  const plan = planTask(task);
  tasks?.addStep(taskId, { agent: 'director', status: 'ok', note: `Plan: ${plan.map((p) => p.agent).join(' -> ')}` });
  const steps = [];
  let carry = '';

  for (const step of plan.filter((p) => p.agent !== 'qa')) {
    const agent = agents.get(step.agent);
    try {
      const r = await agent.run({
        task, context: carry, router, registry, skillLoader, provider, model, fallback
      });
      steps.push({ agent: agent.id, status: 'ok', why: step.why, text: r.text, toolCalls: r.toolCalls, provider: r.provider, model: r.model, mock: r.mock, attempts: r.attempts });
      carry += `\n\n[${agent.name}]\n${r.text}`;
      tasks?.addStep(taskId, { agent: agent.id, status: 'ok', provider: r.provider, model: r.model, toolCalls: r.toolCalls.length });
    } catch (err) {
      steps.push({ agent: agent.id, status: 'error', why: step.why, text: '', error: err.message, toolCalls: [], attempts: err.details?.attempts ?? [] });
      tasks?.addStep(taskId, { agent: agent.id, status: 'error', error: err.message });
    }
  }

  const okSteps = steps.filter((s) => s.status === 'ok' && s.text);
  const candidate = okSteps.length ? okSteps[okSteps.length - 1].text : '';
  const qa = await verifyDeliverable({ request: task, candidate, steps, router, registry, skillLoader, provider, model, fallback });
  tasks?.addStep(taskId, { agent: 'qa', status: 'ok', verdict: qa.verdict });

  const warnings = [];
  if (steps.some((s) => s.mock)) warnings.push('Output was produced by the mock provider, not a real AI model.');
  for (const s of steps.filter((x) => x.status === 'error')) warnings.push(`${s.agent} step failed: ${s.error}`);
  if (qa.verdict === 'fail') warnings.push('Quality checks failed; do not rely on this output.');

  const last = okSteps[okSteps.length - 1];
  return {
    plan, steps, qa, warnings,
    text: candidate || 'No agent produced an answer. See the step errors.',
    provider: last?.provider ?? null, model: last?.model ?? null,
    attempts: steps.flatMap((s) => s.attempts ?? [])
  };
}
