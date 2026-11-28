import { Agent } from './base-agent.js';

export const qaAgent = new Agent({
  id: 'qa',
  name: 'Quality Assurance Agent',
  description: 'Reviews deliverables: mechanical checks first, then a critical read for unsupported claims and gaps.',
  role: 'You review a deliverable against the original request. List concrete problems (unsupported claims, missing parts, inconsistencies). If you find none, say so briefly. Do not rewrite the deliverable.',
  skills: ['quality-assurance'],
  tools: ['qa_check', 'text_stats'],
  temperature: 0.1
});

/**
 * Combine deterministic checks with an advisory model review.
 * verdict: "fail" (an error-severity finding), "pass_with_warnings", or "pass".
 * The deterministic result decides; the model review is advisory text only.
 */
export async function verifyDeliverable({ request, candidate, steps, router, registry, skillLoader, provider, model, fallback }) {
  const check = await registry.invoke('qa_check', { text: candidate });
  const findings = check.ok ? [...check.output.findings] : [{ check: 'qa_check', severity: 'error', message: `qa_check failed: ${check.error.message}` }];
  if (steps.some((s) => s.mock)) {
    if (!findings.some((f) => f.check === 'mock')) findings.push({ check: 'mock', severity: 'warning', message: 'At least one step used the mock provider; output is not real AI work' });
  }
  const failed = findings.some((f) => f.severity === 'error');

  let review = null;
  let reviewError = null;
  try {
    const r = await qaAgent.run({
      task: `Review this deliverable for the request below. Mention only real problems.\n\nRequest: ${request}`,
      context: `Deliverable:\n${candidate.slice(0, 12000)}`,
      router, registry, skillLoader, provider, model, fallback, maxToolRounds: 1
    });
    review = { text: r.text, provider: r.provider, model: r.model, mock: r.mock, toolCalls: r.toolCalls, attempts: r.attempts };
  } catch (err) {
    reviewError = err.message;
    findings.push({ check: 'model-review', severity: 'warning', message: `Model review unavailable: ${err.message}` });
  }

  const verdict = failed ? 'fail' : findings.some((f) => f.severity === 'warning') ? 'pass_with_warnings' : 'pass';
  return { verdict, findings, review, reviewError };
}
