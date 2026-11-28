import fs from 'node:fs';
import path from 'node:path';
import { AMError } from '../core/errors.js';
import { resolveInWorkspace } from '../shared/paths.js';
import { sanitizeToolName } from '../core/tool-registry.js';
import { runJsonProcess } from '../tools/exec-tools.js';

const ALLOWED_RUNTIMES = new Set(['node', 'python3']);

/**
 * Register tools that live in vetted external repositories (config/external-tools.json).
 * An entry is registered only when ALL hold: vetted === true, a license string is recorded,
 * its localPath exists inside the workspace, and each tool runs `node` or `python3` on a script
 * inside that folder. Registered tools require the 'exec' permission on every call and receive
 * their input as JSON on stdin. Nothing is downloaded or executed at registration time.
 */
export function registerExternalRepoTools(registry, externalConfig, { workspace, env = process.env, logger }) {
  const report = { registered: [], skipped: [] };
  for (const entry of externalConfig?.entries ?? []) {
    const skip = (reason) => { report.skipped.push({ id: entry?.id ?? '(no id)', reason }); logger?.warn(`External repo ${entry?.id}: ${reason}`); };
    if (!entry || typeof entry !== 'object' || !entry.id) { skip('entry has no id'); continue; }
    if (entry.vetted !== true) { skip('not vetted (set vetted:true only after reviewing the code, see docs/EXTERNAL-REPOS.md)'); continue; }
    if (!entry.license || !entry.repoUrl) { skip('license and repoUrl must be recorded'); continue; }
    let repoDir;
    try { repoDir = resolveInWorkspace(workspace, entry.localPath, { mustExist: true }); } catch (err) { skip(`localPath: ${err.message}`); continue; }
    for (const t of entry.tools ?? []) {
      try {
        if (!ALLOWED_RUNTIMES.has(t.command)) throw new AMError('INVALID_TOOL', `command must be one of ${[...ALLOWED_RUNTIMES].join(', ')}`);
        const script = resolveInWorkspace(repoDir, t.script, { mustExist: true });
        const python = t.command === 'python3' ? (env.AM_PYTHON || 'python3') : process.execPath;
        registry.register({
          name: sanitizeToolName(`ext_${entry.id}_${t.name}`),
          source: 'repository',
          description: `${t.description} [external: ${entry.repoUrl}, license ${entry.license}]`,
          inputSchema: t.inputSchema ?? { type: 'object' },
          outputSchema: t.outputSchema ?? { type: 'object' },
          permissions: ['exec'],
          timeoutMs: t.timeoutMs ?? 30000,
          docs: `${t.docs ?? 'External repository tool.'} Source: ${entry.repoUrl} (${entry.license}), commit ${entry.commit ?? 'unrecorded'}. Runs ${t.command} ${t.script} with JSON on stdin.`,
          handler: async (input) => runJsonProcess({
            command: t.command === 'python3' ? python : process.execPath,
            args: t.command === 'python3' ? ['-I', script] : [script],
            cwd: path.dirname(script), input, timeoutMs: t.timeoutMs ?? 30000
          })
        });
        report.registered.push(sanitizeToolName(`ext_${entry.id}_${t.name}`));
      } catch (err) {
        skip(`tool ${t?.name}: ${err.message}`);
      }
    }
  }
  return report;
}

export function externalRegistryStatus(externalConfig) {
  return (externalConfig?.entries ?? []).map((e) => ({
    id: e.id, repoUrl: e.repoUrl ?? null, license: e.license ?? null, vetted: e.vetted === true,
    commit: e.commit ?? null, tools: (e.tools ?? []).map((t) => t.name), exists: Boolean(e.localPath)
  }));
}
