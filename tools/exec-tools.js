import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { resolveInWorkspace } from '../shared/paths.js';
import { AMError } from '../core/errors.js';

const SAFE_ENV_KEYS = ['PATH', 'HOME', 'LANG', 'TMPDIR'];
const minimalEnv = () => Object.fromEntries(SAFE_ENV_KEYS.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));

/** Validate argv against the per-command rules in config/permissions.json exec.commands. */
export function validateCommand(command, args, rules, workspace) {
  const rule = rules?.[command];
  if (!rule) throw new AMError('PERMISSION_DENIED', `Command not allowed: ${command}`);
  if (args.some((a) => a.includes('\0'))) throw new AMError('INVALID_INPUT', 'NUL byte in arguments');
  if (rule.allowedSubcommands) {
    if (!rule.allowedSubcommands.includes(args[0])) {
      throw new AMError('PERMISSION_DENIED', `${command} subcommand not allowed: ${args[0] ?? '(none)'}`);
    }
    // Options that execute programs, redirect git elsewhere, or read/write outside the workspace.
    const FORBIDDEN_OPT = /^(-c\b|-C\b|-O|--config|--exec|--upload-pack|--receive-pack|--git-dir|--work-tree|--output|--no-index|--ext-diff|--textconv|--open-files-in-pager|--paginate|--pager|--namespace|--super-prefix|--exec-path)/;
    for (const a of args) {
      if (FORBIDDEN_OPT.test(a)) throw new AMError('PERMISSION_DENIED', `${command} option not allowed: ${a.split('=')[0]}`);
      // Path-like arguments must stay relative and inside the workspace.
      if (a !== '--' && (path.isAbsolute(a) || /^[A-Za-z]:[\\/]/.test(a) || a.split(/[\\/=]/).includes('..'))) {
        throw new AMError('PERMISSION_DENIED', `${command} argument must be a relative path inside the workspace`);
      }
    }
  }
  if (rule.scriptInWorkspace) {
    const script = args[0];
    if (!script || script.startsWith('-')) throw new AMError('PERMISSION_DENIED', `${command} must be given a script file as the first argument (no flags such as -e/-c)`);
    resolveInWorkspace(workspace, script, { mustExist: true });
  }
}

/** Run a validated command without a shell, with timeout, output cap and a minimal environment. */
export function runCommand({ command, args, cwd, timeoutMs, maxOutputBytes }) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd, timeout: timeoutMs, maxBuffer: maxOutputBytes, env: minimalEnv(), shell: false, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err && err.killed) return reject(new AMError('TIMEOUT', `Command timed out after ${timeoutMs} ms`));
      if (err && err.code === 'ENOENT') return reject(new AMError('NOT_FOUND', `Command not found: ${command}`));
      if (err && err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return reject(new AMError('INVALID_INPUT', 'Command output too large'));
      resolve({ exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

/** Spawn a script, send JSON on stdin, parse JSON from stdout. Used by Python and repository tools. */
export function runJsonProcess({ command, args, cwd, input, timeoutMs = 15000, maxBytes = 1_000_000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: minimalEnv(), shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let done = false;
    const finish = (fn, val) => { if (!done) { done = true; clearTimeout(timer); fn(val); } };
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(reject, new AMError('TIMEOUT', `Process timed out after ${timeoutMs} ms`)); }, timeoutMs);
    child.stdout.on('data', (d) => {
      out += d;
      if (out.length > maxBytes) { child.kill('SIGKILL'); finish(reject, new AMError('INVALID_INPUT', 'Process output too large')); }
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    child.on('error', (e) => finish(reject, new AMError(e.code === 'ENOENT' ? 'NOT_FOUND' : 'EXEC_ERROR', `${command}: ${e.message}`)));
    child.on('close', (code) => {
      if (code !== 0) return finish(reject, new AMError('EXEC_ERROR', `${path.basename(command)} exited with code ${code}: ${err.trim().slice(0, 500)}`));
      try { finish(resolve, JSON.parse(out)); } catch { finish(reject, new AMError('EXEC_ERROR', 'Process did not print valid JSON')); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input ?? {}));
  });
}

export function createExecTools({ workspace, config }) {
  const execCfg = config.permissions.exec ?? {};
  return [
    {
      name: 'run_command',
      source: 'local',
      description: 'Run an allow-listed command inside the workspace (no shell). Allowed commands and arguments are restricted by config/permissions.json.',
      inputSchema: {
        type: 'object', required: ['command'], additionalProperties: false,
        properties: {
          command: { type: 'string', minLength: 1, maxLength: 32 },
          args: { type: 'array', maxItems: 50, items: { type: 'string', maxLength: 1000 }, default: [] },
          cwd: { type: 'string', default: '.', description: 'Working directory relative to the workspace' }
        }
      },
      outputSchema: {
        type: 'object', required: ['exitCode', 'stdout', 'stderr'],
        properties: { exitCode: { type: 'integer' }, stdout: { type: 'string' }, stderr: { type: 'string' } }
      },
      permissions: ['exec'],
      timeoutMs: (execCfg.timeoutMs ?? 30000) + 2000,
      docs: 'Requires the exec permission. Default allow-list: git (read-only subcommands), node/python3 (script file inside the workspace only, no -e/-c), ls. Runs with a minimal environment (API keys are NOT passed). This is an allow-list, not a sandbox: a script you run can still do anything the OS user can do.',
      handler: async ({ command, args, cwd }) => {
        validateCommand(command, args, execCfg.commands, workspace);
        const dir = resolveInWorkspace(workspace, cwd, { mustExist: true });
        if (!fs.statSync(dir).isDirectory()) throw new AMError('INVALID_INPUT', 'cwd is not a directory');
        // Neutralise repository-defined config that can execute programs (e.g. a hand-placed repo with core.fsmonitor).
        const finalArgs = command === 'git' ? ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.ext.allow=never', ...args] : args;
        const r = await runCommand({ command, args: finalArgs, cwd: dir, timeoutMs: execCfg.timeoutMs ?? 30000, maxOutputBytes: execCfg.maxOutputBytes ?? 200000 });
        return r;
      }
    }
  ];
}
