#!/usr/bin/env node
/** Repository validation: required files, config sanity, skills, tool docs, .env.example hygiene, .gitignore. */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.js';
import { createSystem } from '../core/system.js';
import { findSecrets } from '../shared/secrets.js';

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const REQUIRED = ['README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'package.json', '.env.example', '.gitignore',
  'docs/ARCHITECTURE.md', 'docs/TOOLS.md', 'docs/EXTERNAL-REPOS.md', 'docs/LIMITATIONS.md', 'docs/TEST-REPORT.md',
  'config/providers.json', 'config/permissions.json', 'config/mcp.json', 'config/api-tools.json', 'config/external-tools.json'];
for (const f of REQUIRED) check(fs.existsSync(path.join(ROOT, f)), `missing required file: ${f}`);

if (fs.existsSync(path.join(ROOT, '.env.example'))) {
  const env = read('.env.example');
  for (const line of env.split('\n')) {
    const m = /^([A-Z_]+_API_KEY|GITHUB_TOKEN|AM_API_TOKEN)=(.*)$/.exec(line);
    if (m) check(m[2] === '', `.env.example: ${m[1]} must be empty`);
  }
  check(findSecrets(env).length === 0, '.env.example contains something that looks like a credential');
}
if (fs.existsSync(path.join(ROOT, '.gitignore'))) {
  const gi = read('.gitignore');
  for (const entry of ['.env', 'data/', 'node_modules/']) check(gi.includes(entry), `.gitignore must list ${entry}`);
}

const pkg = JSON.parse(read('package.json'));
check(pkg.type === 'module', 'package.json: type must be "module"');
check(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, 'package.json: runtime dependencies must stay empty (zero-dependency design)');

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'am-validate-'));
try {
  const system = createSystem({ rootDir: ROOT, workspace: path.join(tmp, 'ws'), dataDir: path.join(tmp, 'data'), env: {} });
  check(system.skills.errors.length === 0, `skill errors: ${JSON.stringify(system.skills.errors)}`);
  const skillProblems = system.skills.validateAgainst(system.registry);
  check(skillProblems.length === 0, `skill tool references: ${JSON.stringify(skillProblems)}`);
  for (const name of ['advanced-reasoning', 'creative-intelligence', 'scientific-research', 'software-engineering', 'repository-analysis', 'file-intelligence', 'image-intelligence', 'video-intelligence', 'quality-assurance']) {
    check(system.skills.has(name), `required skill missing: ${name}`);
  }
  for (const id of ['director', 'research', 'reasoning', 'coding', 'creative', 'media', 'qa']) check(system.agents.has(id), `required agent missing: ${id}`);
  for (const a of system.agents.values()) {
    for (const t of a.tools) check(system.registry.has(t), `agent ${a.id} references unknown tool ${t}`);
    for (const s of a.skills) check(system.skills.has(s), `agent ${a.id} references unknown skill ${s}`);
  }
  for (const t of system.registry.list()) {
    check(t.description.length >= 20, `tool ${t.name}: description too short`);
    check(t.docs.length >= 20, `tool ${t.name}: docs too short`);
  }
  for (const [k, v] of Object.entries(system.toolReport)) check(v.skipped.length === 0, `${k} tools skipped: ${JSON.stringify(v.skipped)}`);
  const cfg = system.config.providers;
  for (const p of cfg.providers) {
    if (p.apiKeyEnv) check(read('.env.example').includes(`${p.apiKeyEnv}=`), `.env.example lacks ${p.apiKeyEnv}`);
    check(!('apiKey' in p), `provider ${p.id}: apiKey must never be stored in config`);
  }
  for (const id of cfg.fallbackOrder) check(cfg.providers.some((p) => p.id === id), `fallbackOrder references unknown provider ${id}`);
  console.log(`validate: ${system.registry.list().length} tools, ${system.skills.list().length} skills, ${system.agents.size} agents, ${cfg.providers.length} providers inspected`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Docs must stay in sync with the registry: every tool name appears in docs/TOOLS.md.
if (fs.existsSync(path.join(ROOT, 'docs/TOOLS.md'))) {
  const tmp2 = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'am-validate-'));
  try {
    const system = createSystem({ rootDir: ROOT, workspace: path.join(tmp2, 'ws'), dataDir: path.join(tmp2, 'data'), env: {} });
    const docs = read('docs/TOOLS.md');
    for (const t of system.registry.list()) check(docs.includes(`\`${t.name}\``), `docs/TOOLS.md does not document tool ${t.name}`);
  } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
}

if (problems.length) {
  console.error(`validate: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('validate: OK');
