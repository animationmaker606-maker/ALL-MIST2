#!/usr/bin/env node
/**
 * Dependency-free linter. Checks: JS syntax (node --check), JSON validity, Python syntax,
 * leaked credentials, empty files, merge-conflict markers and unused named imports in JS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { walk, rel } from './lib.js';
import { findSecrets } from '../shared/secrets.js';

const problems = [];
const add = (file, msg) => problems.push(`${rel(file)}: ${msg}`);
const files = walk();
let checked = 0;

for (const file of files) {
  const ext = path.extname(file);
  const base = path.basename(file);
  const stat = fs.statSync(file);
  if (stat.size === 0 && !base.startsWith('.keep')) add(file, 'file is empty');
  if (!['.js', '.json', '.md', '.py', '.html', '.css', '.txt', ''].includes(ext) && base !== 'LICENSE') continue;
  const text = fs.readFileSync(file, 'utf8');
  checked++;

  if (/^(<<<<<<<|>>>>>>>) /m.test(text) || /^=======$/m.test(text)) add(file, 'merge conflict marker');
  if (base !== '.env.example' || /=\s*\S/.test(text.replace(/^#.*$/gm, '').replace(/^[A-Z_]+=(127\.0\.0\.1|3000|info)?$/gm, ''))) {
    const kinds = findSecrets(text);
    // Test files deliberately contain fake credentials to test detection; secrets.js defines the patterns.
    if (kinds.length && !file.includes(`${path.sep}tests${path.sep}`) && !file.endsWith(path.join('shared', 'secrets.js'))) add(file, `possible credential (${kinds.join(', ')})`);
  }

  if (ext === '.json') {
    try { JSON.parse(text); } catch (e) { add(file, `invalid JSON: ${e.message}`); }
  } else if (ext === '.js') {
    try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
    catch (e) { add(file, `syntax error: ${String(e.stderr).split('\n').find((l) => l.trim()) ?? 'unknown'}`); }
    // Unused named imports: `import { a, b as c } from '...'` where the local name never appears again.
    for (const m of text.matchAll(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"];?$/gm)) {
      for (const part of m[1].split(',')) {
        const local = part.trim().split(/\s+as\s+/).pop();
        if (!local) continue;
        const uses = text.match(new RegExp(`\\b${local}\\b`, 'g'))?.length ?? 0;
        if (uses < 2) add(file, `unused import "${local}"`);
      }
    }
  } else if (ext === '.py') {
    try { execFileSync('python3', ['-I', '-m', 'py_compile', file], { stdio: 'pipe' }); }
    catch (e) { add(file, `python syntax error: ${String(e.stderr).trim().split('\n').pop()}`); }
  }
}

if (problems.length) {
  console.error(`lint: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`lint: OK (${checked} files checked)`);
