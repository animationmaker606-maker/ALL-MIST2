import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveInWorkspace } from '../shared/paths.js';
import { AMError } from '../core/errors.js';

const MAX_READ = 1_000_000;
const MAX_WRITE = 2_000_000;

const MIME = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.json': 'application/json', '.js': 'text/javascript',
  '.ts': 'text/typescript', '.py': 'text/x-python', '.html': 'text/html', '.css': 'text/css',
  '.csv': 'text/csv', '.xml': 'application/xml', '.yml': 'text/yaml', '.yaml': 'text/yaml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.pdf': 'application/pdf', '.zip': 'application/zip'
};

export function looksBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

export function createFsTools({ workspace }) {
  return [
    {
      name: 'fs_read',
      source: 'builtin',
      description: 'Read a UTF-8 text file from the workspace (max 1 MB). Refuses binary files.',
      inputSchema: {
        type: 'object', required: ['path'], additionalProperties: false,
        properties: { path: { type: 'string', minLength: 1, description: 'Path relative to the workspace' } }
      },
      outputSchema: {
        type: 'object', required: ['path', 'content', 'bytes'],
        properties: { path: { type: 'string' }, content: { type: 'string' }, bytes: { type: 'integer' } }
      },
      permissions: ['fs.read'],
      docs: 'Input: {"path":"notes/todo.md"}. Output: {path, content, bytes}. Fails with PATH_OUTSIDE_WORKSPACE for traversal or symlink escapes, NOT_FOUND, or INVALID_INPUT for directories, binary and oversized files.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        const st = fs.statSync(abs);
        if (!st.isFile()) throw new AMError('INVALID_INPUT', 'Not a regular file');
        if (st.size > MAX_READ) throw new AMError('INVALID_INPUT', `File is larger than ${MAX_READ} bytes`);
        const buf = fs.readFileSync(abs);
        if (looksBinary(buf)) throw new AMError('INVALID_INPUT', 'File looks binary; use file_info, image_info or video_info');
        return { path: path.relative(workspace, abs), content: buf.toString('utf8'), bytes: st.size };
      }
    },
    {
      name: 'fs_list',
      source: 'builtin',
      description: 'List files and folders in a workspace directory (non-recursive, max 500 entries).',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { path: { type: 'string', default: '.', description: 'Directory relative to the workspace' } }
      },
      outputSchema: {
        type: 'object', required: ['path', 'entries'],
        properties: {
          path: { type: 'string' },
          entries: { type: 'array', items: { type: 'object', required: ['name', 'type'], properties: { name: { type: 'string' }, type: { type: 'string' }, bytes: { type: 'integer' } } } },
          truncated: { type: 'boolean' }
        }
      },
      permissions: ['fs.read'],
      docs: 'Input: {"path":"."}. Output: {path, entries:[{name,type:"file"|"dir"|"other",bytes}], truncated}.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        if (!fs.statSync(abs).isDirectory()) throw new AMError('INVALID_INPUT', 'Not a directory');
        const all = fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        const entries = all.slice(0, 500).map((d) => {
          const type = d.isDirectory() ? 'dir' : d.isFile() ? 'file' : 'other';
          return { name: d.name, type, ...(type === 'file' ? { bytes: fs.statSync(path.join(abs, d.name)).size } : {}) };
        });
        return { path: path.relative(workspace, abs) || '.', entries, truncated: all.length > 500 };
      }
    },
    {
      name: 'fs_write',
      source: 'builtin',
      description: 'Create or overwrite a UTF-8 text file in the workspace (max 2 MB). Creates parent folders.',
      inputSchema: {
        type: 'object', required: ['path', 'content'], additionalProperties: false,
        properties: {
          path: { type: 'string', minLength: 1 },
          content: { type: 'string', maxLength: MAX_WRITE },
          overwrite: { type: 'boolean', default: false, description: 'Must be true to replace an existing file' }
        }
      },
      outputSchema: { type: 'object', required: ['path', 'bytes'], properties: { path: { type: 'string' }, bytes: { type: 'integer' } } },
      permissions: ['fs.write'],
      docs: 'Requires the fs.write permission (policy "ask": grant in Settings). Refuses to replace existing files unless overwrite:true.',
      handler: async ({ path: p, content, overwrite }) => {
        const abs = resolveInWorkspace(workspace, p);
        if (fs.existsSync(abs) && !overwrite) throw new AMError('INVALID_INPUT', 'File exists; pass overwrite:true to replace it');
        if (fs.existsSync(abs) && !fs.statSync(abs).isFile()) throw new AMError('INVALID_INPUT', 'Target is not a regular file');
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        return { path: path.relative(workspace, abs), bytes: Buffer.byteLength(content) };
      }
    },
    {
      name: 'file_info',
      source: 'builtin',
      description: 'Describe a workspace file: size, modified time, MIME guess, text/binary, line count and SHA-256.',
      inputSchema: {
        type: 'object', required: ['path'], additionalProperties: false,
        properties: { path: { type: 'string', minLength: 1 } }
      },
      outputSchema: {
        type: 'object', required: ['path', 'bytes', 'mime', 'isText', 'sha256'],
        properties: {
          path: { type: 'string' }, bytes: { type: 'integer' }, modified: { type: 'string' },
          mime: { type: 'string' }, isText: { type: 'boolean' }, lines: { type: ['integer', 'null'] }, sha256: { type: 'string' }
        }
      },
      permissions: ['fs.read'],
      timeoutMs: 60000,
      docs: 'Input: {"path":"data.csv"}. Hashes files up to 200 MB. MIME is guessed from the extension only.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        const st = fs.statSync(abs);
        if (!st.isFile()) throw new AMError('INVALID_INPUT', 'Not a regular file');
        if (st.size > 200 * 1024 * 1024) throw new AMError('INVALID_INPUT', 'File too large (200 MB limit)');
        const buf = fs.readFileSync(abs);
        const isText = !looksBinary(buf);
        return {
          path: path.relative(workspace, abs), bytes: st.size, modified: st.mtime.toISOString(),
          mime: MIME[path.extname(abs).toLowerCase()] ?? (isText ? 'text/plain' : 'application/octet-stream'),
          isText, lines: isText && st.size <= 5_000_000 ? buf.toString('utf8').split('\n').length : null,
          sha256: crypto.createHash('sha256').update(buf).digest('hex')
        };
      }
    }
  ];
}
