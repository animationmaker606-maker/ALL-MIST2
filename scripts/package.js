#!/usr/bin/env node
/** Create dist/AM-ECOSYSTEM.zip with tracked-style content only (no .env, data/, workspace contents, node_modules, .git). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, walk, rel } from './lib.js';

const out = path.join(ROOT, 'dist', 'AM-ECOSYSTEM.zip');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });

const files = walk()
  .map(rel)
  .filter((f) => !/^\.env(\..*)?$/.test(path.basename(f)) || path.basename(f) === '.env.example')
  .filter((f) => !f.endsWith('.zip'))
  .sort();
if (files.some((f) => path.basename(f) === '.env')) throw new Error('refusing to package .env');

// Entries are placed under AM-ECOSYSTEM/ so the archive extracts into one folder.
const stage = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'am-pack-'));
try {
  for (const f of files) {
    const dest = path.join(stage, 'AM-ECOSYSTEM', f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), dest);
  }
  execFileSync('zip', ['-r', '-X', '-q', out, 'AM-ECOSYSTEM'], { cwd: stage });
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
console.log(`package: ${files.length} files -> ${rel(out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KiB)`);
