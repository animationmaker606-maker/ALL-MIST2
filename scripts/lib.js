import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.git', 'data', 'dist', '__pycache__']);

/** All repository files (skips deps, VCS, runtime data and the contents of workspace/ except its README). */
export function walk(dir = ROOT) {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(d.name) || d.isSymbolicLink()) continue;
    const abs = path.join(dir, d.name);
    const rel = path.relative(ROOT, abs);
    if (rel.startsWith(`workspace${path.sep}`) && rel !== path.join('workspace', 'README.md')) continue;
    if (d.isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out;
}

export const rel = (f) => path.relative(ROOT, f);
