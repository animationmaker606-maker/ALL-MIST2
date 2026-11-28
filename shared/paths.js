import fs from 'node:fs';
import path from 'node:path';
import { AMError } from '../core/errors.js';

export function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/**
 * Resolve a user-supplied path inside `root`. Rejects traversal (`..`), absolute escapes and
 * symlinks that point outside the root (the nearest existing ancestor is checked with realpath).
 */
export function resolveInWorkspace(root, userPath, { mustExist = false } = {}) {
  if (typeof userPath !== 'string' || userPath.length === 0 || userPath.includes('\0')) {
    throw new AMError('INVALID_PATH', 'Path must be a non-empty string without NUL bytes');
  }
  const realRoot = fs.realpathSync(root);
  const abs = path.resolve(realRoot, userPath);
  if (!isInside(realRoot, abs)) {
    throw new AMError('PATH_OUTSIDE_WORKSPACE', 'Path escapes the workspace');
  }
  let probe = abs;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (!isInside(realRoot, fs.realpathSync(probe))) {
    throw new AMError('PATH_OUTSIDE_WORKSPACE', 'Path resolves outside the workspace through a symlink');
  }
  if (mustExist && !fs.existsSync(abs)) throw new AMError('NOT_FOUND', `Not found: ${userPath}`);
  return abs;
}
