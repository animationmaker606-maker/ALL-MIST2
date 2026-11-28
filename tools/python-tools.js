import fs from 'node:fs';
import path from 'node:path';
import { AMError } from '../core/errors.js';
import { runJsonProcess } from './exec-tools.js';

/**
 * Registers Python utilities described by tools/python/*.json manifests.
 * Each manifest points at a script in the same folder. The script receives the validated input
 * as JSON on stdin and must print a JSON object on stdout. Scripts are first-party and run with
 * `python3 -I` and a minimal environment; they only see data passed in the input (no path access
 * is granted by this runner). This is not a sandbox.
 */
export function registerPythonTools(registry, { rootDir, env = process.env, logger }) {
  const dir = path.join(rootDir, 'tools', 'python');
  const python = env.AM_PYTHON || 'python3';
  const report = { registered: [], skipped: [] };
  if (!fs.existsSync(dir)) return report;

  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      if (!m.script || path.basename(m.script) !== m.script) throw new AMError('INVALID_TOOL', 'script must be a bare file name in tools/python');
      const scriptPath = path.join(dir, m.script);
      if (!fs.existsSync(scriptPath)) throw new AMError('INVALID_TOOL', `script not found: ${m.script}`);
      registry.register({
        name: m.name,
        source: 'python',
        description: m.description,
        inputSchema: m.inputSchema,
        outputSchema: m.outputSchema,
        permissions: m.permissions ?? [],
        timeoutMs: m.timeoutMs ?? 20000,
        docs: m.docs,
        handler: async (input) => runJsonProcess({ command: python, args: ['-I', scriptPath], cwd: dir, input, timeoutMs: m.timeoutMs ?? 20000 })
      });
      report.registered.push(m.name);
    } catch (err) {
      logger?.warn(`Skipping Python tool ${file}: ${err.message}`);
      report.skipped.push({ file, reason: err.message });
    }
  }
  return report;
}
