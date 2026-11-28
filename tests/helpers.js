import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createSystem } from '../core/system.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function tmpDir(prefix = 'am-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Build a hermetic system: temp workspace/data dirs and an EMPTY env (no real API keys). */
export function makeSystem(opts = {}) {
  const base = opts.base ?? tmpDir();
  const system = createSystem({
    rootDir: ROOT, workspace: path.join(base, 'ws'), dataDir: path.join(base, 'data'), env: {}, ...opts
  });
  return { system, base, ws: system.workspace };
}

/** Local HTTP server that records requests; handler(rec, res) writes the response. */
export async function stubServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const rec = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') };
    requests.push(rec);
    handler(rec, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { url: `http://127.0.0.1:${port}`, port, requests, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

export const jsonReply = (res, status, obj) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

/** Low-level request so tests can set Host/Origin headers (fetch forbids some). */
export function rawRequest({ port, method = 'GET', path: p = '/', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

// --- binary fixtures -------------------------------------------------------
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };

export function makePng(w, h, { exif = false } = {}) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.concat([u32(13), Buffer.from('IHDR'), u32(w), u32(h), Buffer.from([8, 2, 0, 0, 0]), u32(0)]);
  const extra = exif ? Buffer.concat([u32(4), Buffer.from('eXIf'), Buffer.from([0, 0, 0, 0]), u32(0)]) : Buffer.alloc(0);
  return Buffer.concat([sig, ihdr, extra]);
}

export function makeJpeg(w, h, { exif = false } = {}) {
  const app1 = exif ? Buffer.concat([Buffer.from([0xff, 0xe1]), u16(2 + 8), Buffer.from('Exif\0\0'), Buffer.from([0, 0])]) : Buffer.alloc(0);
  const sof = Buffer.concat([Buffer.from([0xff, 0xc0]), u16(17), Buffer.from([8]), u16(h), u16(w), Buffer.from([3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof, Buffer.from([0xff, 0xd9])]);
}

export function makeGif(w, h) {
  const b = Buffer.alloc(13);
  b.write('GIF89a', 0, 'latin1');
  b.writeUInt16LE(w, 6);
  b.writeUInt16LE(h, 8);
  return b;
}

export function makeWebp(w, h) {
  const body = Buffer.alloc(18);
  // VP8X payload: flags(1) reserved(3) canvasWidth-1 (3 bytes LE) canvasHeight-1 (3 bytes LE)
  body.writeUIntLE(w - 1, 4, 3);
  body.writeUIntLE(h - 1, 7, 3);
  const chunk = Buffer.concat([Buffer.from('VP8X'), Buffer.from([18, 0, 0, 0]), body]);
  const riff = Buffer.concat([Buffer.from('RIFF'), Buffer.from([chunk.length + 4, 0, 0, 0]), Buffer.from('WEBP'), chunk]);
  return riff;
}

const box = (type, ...payload) => { const body = Buffer.concat(payload); return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body]); };

export function makeMp4({ seconds = 5, width = 1280, height = 720, c2pa = false } = {}) {
  const ftyp = box('ftyp', Buffer.from('isom'), u32(0), Buffer.from('isom'));
  const mvhd = box('mvhd', Buffer.concat([Buffer.alloc(4), u32(0), u32(0), u32(1000), u32(seconds * 1000), Buffer.alloc(80)]));
  const tkhdBody = Buffer.alloc(84);
  tkhdBody.writeUInt32BE(width * 65536, 76);
  tkhdBody.writeUInt32BE(height * 65536, 80);
  const hdlr = box('hdlr', Buffer.concat([Buffer.alloc(8), Buffer.from('vide'), Buffer.alloc(12)]));
  const trak = box('trak', box('tkhd', tkhdBody), box('mdia', hdlr));
  const parts = [ftyp, box('moov', mvhd, trak)];
  if (c2pa) parts.push(box('uuid', Buffer.from('c2pa'), Buffer.alloc(12)));
  return Buffer.concat(parts);
}
