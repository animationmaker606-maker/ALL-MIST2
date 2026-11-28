import { findSecrets } from '../shared/secrets.js';
import { MOCK_MARKER } from '../providers/mock.js';

const ALL_CHECKS = ['nonempty', 'secrets', 'placeholders', 'mock', 'json'];

/** Deterministic quality checks on a piece of text. Pure function; exported for tests. */
export function runQaChecks(text, { checks = ALL_CHECKS, minLength = 1, expectJson = false } = {}) {
  const findings = [];
  const add = (check, severity, message) => findings.push({ check, severity, message });
  const body = String(text ?? '');

  if (checks.includes('nonempty') && body.trim().length < minLength) {
    add('nonempty', 'error', `Output is empty or shorter than ${minLength} characters`);
  }
  if (checks.includes('secrets')) {
    const kinds = findSecrets(body);
    if (kinds.length) add('secrets', 'error', `Possible credentials in output: ${kinds.join(', ')}`);
  }
  if (checks.includes('placeholders') && /\b(TODO|FIXME|lorem ipsum|insert .* here)\b/i.test(body)) {
    add('placeholders', 'warning', 'Output contains placeholder text (TODO / FIXME / lorem ipsum)');
  }
  if (checks.includes('mock') && body.includes(MOCK_MARKER)) {
    add('mock', 'warning', 'Output came from the mock provider, not a real AI model');
  }
  if (checks.includes('json') && expectJson) {
    try { JSON.parse(body); } catch (err) { add('json', 'error', `Output is not valid JSON: ${err.message}`); }
  }
  return { passed: !findings.some((f) => f.severity === 'error'), findings };
}

export function createQaTools() {
  return [
    {
      name: 'qa_check',
      source: 'builtin',
      description: 'Run deterministic quality checks on text: non-empty, leaked credentials, placeholder text, mock-provider marker and optional JSON validity.',
      inputSchema: {
        type: 'object', required: ['text'], additionalProperties: false,
        properties: {
          text: { type: 'string', maxLength: 200000 },
          checks: { type: 'array', items: { type: 'string', enum: ALL_CHECKS } },
          minLength: { type: 'integer', minimum: 0, default: 1 },
          expectJson: { type: 'boolean', default: false }
        }
      },
      outputSchema: {
        type: 'object', required: ['passed', 'findings'],
        properties: {
          passed: { type: 'boolean' },
          findings: { type: 'array', items: { type: 'object', required: ['check', 'severity', 'message'], properties: { check: { type: 'string' }, severity: { type: 'string' }, message: { type: 'string' } } } }
        }
      },
      permissions: [],
      docs: 'Input: {"text":"...", "expectJson":false}. passed is false only when an error-severity finding exists; warnings do not fail. These are mechanical checks: they cannot verify that claims are factually correct.',
      handler: async ({ text, checks, minLength, expectJson }) => runQaChecks(text, { checks: checks ?? ALL_CHECKS, minLength, expectJson })
    }
  ];
}
