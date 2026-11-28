import fs from 'node:fs';
import path from 'node:path';
import { resolveInWorkspace } from '../../shared/paths.js';
import { AMError } from '../../core/errors.js';
import { runCommand } from '../../tools/exec-tools.js';
import { analyzeRepo } from './repo-inspector.js';
import { hostAllowed } from '../../shared/http.js';

const GITHUB_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100}?)(\.git)?\/?$/;

/** Parse and validate a GitHub https URL. Returns { owner, repo, dirName, cloneUrl } or throws. */
export function parseGithubUrl(url) {
  const m = GITHUB_URL.exec(String(url).trim());
  if (!m || m[2] === '.' || m[2] === '..' || m[1] === '.' || m[1] === '..') {
    throw new AMError('INVALID_INPUT', 'Only https://github.com/<owner>/<repo> URLs are accepted');
  }
  return { owner: m[1], repo: m[2], dirName: `${m[1]}__${m[2]}`, cloneUrl: `https://github.com/${m[1]}/${m[2]}.git` };
}

export function listClonedRepos(workspace) {
  const dir = path.join(workspace, 'repos');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.isSymbolicLink()).map((d) => d.name).sort();
}

export function createGithubTools({ workspace, config }) {
  const net = config.permissions.network ?? {};
  const execCfg = config.permissions.exec ?? {};
  return [
    {
      name: 'repo_analyze',
      source: 'repository',
      description: 'Static, read-only analysis of a repository folder inside the workspace: file/language summary, license detection, dependencies and a risk scan. Never executes repository code.',
      inputSchema: { type: 'object', required: ['path'], additionalProperties: false, properties: { path: { type: 'string', minLength: 1, description: 'Folder relative to the workspace, e.g. repos/owner__repo' } } },
      outputSchema: {
        type: 'object', required: ['name', 'fileCount', 'license', 'risks', 'notes', 'safeToRunAutomatically'],
        properties: {
          name: { type: 'string' }, fileCount: { type: 'integer' }, totalBytes: { type: 'integer' }, truncated: { type: 'boolean' },
          languages: { type: 'array' }, license: { type: 'object' }, readme: { type: ['string', 'null'] }, manifests: { type: 'array' },
          dependencies: { type: 'object' }, risks: { type: 'array' }, notes: { type: 'array' }, safeToRunAutomatically: { type: 'boolean' }
        }
      },
      permissions: ['fs.read'],
      timeoutMs: 60000,
      docs: 'Input: {"path":"repos/owner__repo"}. The license result is a heuristic, not legal advice. The risk scan is pattern-based and WILL miss things: a clean report does not mean a repository is safe.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        if (!fs.statSync(abs).isDirectory()) throw new AMError('INVALID_INPUT', 'Not a directory');
        return analyzeRepo(abs);
      }
    },
    {
      name: 'repo_clone',
      source: 'repository',
      description: 'Shallow-clone a public GitHub repository into workspace/repos for inspection. Downloads files only; nothing is executed or installed.',
      inputSchema: { type: 'object', required: ['url'], additionalProperties: false, properties: { url: { type: 'string', minLength: 19, maxLength: 300 } } },
      outputSchema: { type: 'object', required: ['path', 'url'], properties: { path: { type: 'string' }, url: { type: 'string' } } },
      permissions: ['exec', 'network'],
      timeoutMs: 125000,
      docs: 'Input: {"url":"https://github.com/owner/repo"}. Requires exec and network permissions and github.com in network.allowedHosts. Uses `git clone --depth 1` over https only. After cloning, run repo_analyze and read the license BEFORE using anything from it.',
      handler: async ({ url }) => {
        if (!hostAllowed('github.com', net.allowedHosts ?? [])) throw new AMError('PERMISSION_DENIED', 'github.com is not in network.allowedHosts');
        const { dirName, cloneUrl } = parseGithubUrl(url);
        const reposDir = resolveInWorkspace(workspace, 'repos');
        fs.mkdirSync(reposDir, { recursive: true });
        const target = path.join(reposDir, dirName);
        if (fs.existsSync(target)) throw new AMError('INVALID_INPUT', `Already cloned: repos/${dirName}`);
        const r = await runCommand({
          command: 'git',
          args: ['-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '-c', 'core.hooksPath=/dev/null', 'clone', '--depth', '1', '--no-tags', '--', cloneUrl, target],
          cwd: reposDir, timeoutMs: Math.max(execCfg.timeoutMs ?? 30000, 120000), maxOutputBytes: execCfg.maxOutputBytes ?? 200000
        });
        if (r.exitCode !== 0) {
          fs.rmSync(target, { recursive: true, force: true });
          throw new AMError('EXEC_ERROR', `git clone failed: ${r.stderr.trim().slice(0, 300)}`);
        }
        return { path: `repos/${dirName}`, url: cloneUrl };
      }
    }
  ];
}
