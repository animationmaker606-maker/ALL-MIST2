import fs from 'node:fs';
import { resolveInWorkspace } from '../shared/paths.js';
import { AMError } from '../core/errors.js';

const IMAGE_READ_LIMIT = 8 * 1024 * 1024;
const MOOV_LIMIT = 32 * 1024 * 1024;

/** Read-only header parsing for PNG, JPEG, GIF and WebP. Never modifies the file or its metadata. */
export function parseImage(buf) {
  const has = (s) => buf.includes(Buffer.from(s, 'latin1'));
  const out = { format: 'unknown', width: null, height: null, hasExif: false, hasXmp: false, hasC2pa: false };

  if (buf.length >= 24 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    out.format = 'png';
    out.width = buf.readUInt32BE(16);
    out.height = buf.readUInt32BE(20);
    out.hasExif = has('eXIf');
    out.hasXmp = has('XML:com.adobe.xmp');
    out.hasC2pa = has('caBX') || has('c2pa');
  } else if (buf.length >= 10 && buf.subarray(0, 4).toString('latin1') === 'GIF8') {
    out.format = 'gif';
    out.width = buf.readUInt16LE(6);
    out.height = buf.readUInt16LE(8);
    out.hasXmp = has('XMP Data');
  } else if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    out.format = 'jpeg';
    let i = 2;
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(i + 2);
      const seg = buf.subarray(i + 4, i + 2 + len);
      if (marker === 0xe1 && seg.subarray(0, 6).toString('latin1') === 'Exif\0\0') out.hasExif = true;
      if (marker === 0xe1 && seg.subarray(0, 28).toString('latin1').startsWith('http://ns.adobe.com/xap/1.0/')) out.hasXmp = true;
      if (marker === 0xeb && seg.subarray(0, 2).toString('latin1') === 'JP') out.hasC2pa = true;
      const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isSof && seg.length >= 5) {
        out.height = seg.readUInt16BE(1);
        out.width = seg.readUInt16BE(3);
      }
      i += 2 + len;
    }
  } else if (buf.length >= 30 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') {
    out.format = 'webp';
    const kind = buf.subarray(12, 16).toString('latin1');
    if (kind === 'VP8X') {
      out.width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      out.height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    } else if (kind === 'VP8 ') {
      out.width = buf.readUInt16LE(26) & 0x3fff;
      out.height = buf.readUInt16LE(28) & 0x3fff;
    } else if (kind === 'VP8L' && buf[20] === 0x2f) {
      out.width = 1 + (buf[21] | ((buf[22] & 0x3f) << 8));
      out.height = 1 + ((buf[22] >> 6) | (buf[23] << 2) | ((buf[24] & 0x0f) << 10));
    }
    out.hasExif = has('EXIF');
    out.hasXmp = has('XMP ');
  }
  return out;
}

function readBoxHeader(fd, pos, fileSize) {
  const head = Buffer.alloc(16);
  const n = fs.readSync(fd, head, 0, 16, pos);
  if (n < 8) return null;
  let size = head.readUInt32BE(0);
  const type = head.subarray(4, 8).toString('latin1');
  let headerLen = 8;
  if (size === 1 && n >= 16) { size = Number(head.readBigUInt64BE(8)); headerLen = 16; }
  if (size === 0) size = fileSize - pos;
  if (size < headerLen) return null;
  return { type, size, headerLen, pos };
}

function parseMoov(moov) {
  const result = { durationSeconds: null, timescale: null, tracks: [] };
  const walk = (buf, visit) => {
    let p = 0;
    while (p + 8 <= buf.length) {
      let size = buf.readUInt32BE(p);
      const type = buf.subarray(p + 4, p + 8).toString('latin1');
      if (size < 8 || p + size > buf.length) break;
      visit(type, buf.subarray(p + 8, p + size));
      p += size;
    }
  };
  walk(moov, (type, body) => {
    if (type === 'mvhd') {
      const version = body[0];
      if (version === 1 && body.length >= 32) {
        result.timescale = body.readUInt32BE(20);
        result.durationSeconds = Number(body.readBigUInt64BE(24)) / result.timescale;
      } else if (body.length >= 20) {
        result.timescale = body.readUInt32BE(12);
        result.durationSeconds = body.readUInt32BE(16) / result.timescale;
      }
    } else if (type === 'trak') {
      const track = { type: 'unknown', width: null, height: null };
      walk(body, (t, b) => {
        if (t === 'tkhd') {
          const v = b[0];
          const off = v === 1 ? 88 : 76;
          if (b.length >= off + 8) {
            const w = b.readUInt32BE(off) / 65536;
            const h = b.readUInt32BE(off + 4) / 65536;
            if (w > 0 && h > 0) { track.width = w; track.height = h; }
          }
        } else if (t === 'mdia') {
          walk(b, (t2, b2) => {
            if (t2 === 'hdlr' && b2.length >= 12) {
              const h = b2.subarray(8, 12).toString('latin1');
              track.type = h === 'vide' ? 'video' : h === 'soun' ? 'audio' : h;
            }
          });
        }
      });
      result.tracks.push(track);
    }
  });
  return result;
}

/** Read-only MP4/MOV (ISO BMFF) inspection by walking top-level boxes. Matroska/WebM is only detected. */
export function parseVideo(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const magic = Buffer.alloc(4);
    fs.readSync(fd, magic, 0, 4, 0);
    if (magic.equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
      return { container: 'matroska/webm', majorBrand: null, durationSeconds: null, timescale: null, tracks: [], hasC2pa: false, note: 'Matroska/WebM detected; duration and track parsing are not implemented' };
    }
    const out = { container: 'unknown', majorBrand: null, durationSeconds: null, timescale: null, tracks: [], hasC2pa: false };
    let pos = 0;
    for (let guard = 0; guard < 10000 && pos < size; guard++) {
      const box = readBoxHeader(fd, pos, size);
      if (!box) break;
      if (guard === 0 && box.type !== 'ftyp') { out.note = 'No ftyp box: not an MP4/MOV file'; break; }
      if (box.type === 'ftyp') {
        const body = Buffer.alloc(Math.min(box.size - box.headerLen, 16));
        fs.readSync(fd, body, 0, body.length, pos + box.headerLen);
        out.container = 'iso-bmff';
        out.majorBrand = body.subarray(0, 4).toString('latin1');
      } else if (box.type === 'moov') {
        if (box.size > MOOV_LIMIT) throw new AMError('INVALID_INPUT', 'moov box too large');
        const body = Buffer.alloc(box.size - box.headerLen);
        fs.readSync(fd, body, 0, body.length, pos + box.headerLen);
        Object.assign(out, parseMoov(body));
      } else if (box.type === 'uuid' || box.type === 'c2pa') {
        const peek = Buffer.alloc(Math.min(box.size - box.headerLen, 32));
        fs.readSync(fd, peek, 0, peek.length, pos + box.headerLen);
        if (box.type === 'c2pa' || peek.includes(Buffer.from('c2pa', 'latin1')) || peek.includes(Buffer.from('jumb', 'latin1'))) out.hasC2pa = true;
      }
      pos += box.size;
    }
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

export function createMediaTools({ workspace }) {
  return [
    {
      name: 'image_info',
      source: 'builtin',
      description: 'Read-only inspection of a PNG, JPEG, GIF or WebP file: format, pixel size, byte size and whether EXIF, XMP or C2PA provenance metadata is present. Does NOT understand image content.',
      inputSchema: { type: 'object', required: ['path'], additionalProperties: false, properties: { path: { type: 'string', minLength: 1 } } },
      outputSchema: {
        type: 'object', required: ['format', 'bytes'],
        properties: {
          format: { type: 'string' }, width: { type: ['integer', 'null'] }, height: { type: ['integer', 'null'] }, bytes: { type: 'integer' },
          hasExif: { type: 'boolean' }, hasXmp: { type: 'boolean' }, hasC2pa: { type: 'boolean' }, note: { type: 'string' }
        }
      },
      permissions: ['fs.read'],
      docs: 'Input: {"path":"photos/a.png"}. Reads at most the first 8 MB. Metadata and provenance markers are reported, never altered or removed. Describing what is in the picture needs a vision-capable model and is not implemented in this tool.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        const st = fs.statSync(abs);
        if (!st.isFile()) throw new AMError('INVALID_INPUT', 'Not a regular file');
        const fd = fs.openSync(abs, 'r');
        let buf;
        try {
          buf = Buffer.alloc(Math.min(st.size, IMAGE_READ_LIMIT));
          fs.readSync(fd, buf, 0, buf.length, 0);
        } finally { fs.closeSync(fd); }
        const info = parseImage(buf);
        return {
          ...info, bytes: st.size,
          ...(info.format === 'unknown' ? { note: 'Unrecognised image format (supported: png, jpeg, gif, webp)' } : {}),
          ...(st.size > IMAGE_READ_LIMIT ? { note: 'Only the first 8 MB were inspected; metadata flags may be incomplete' } : {})
        };
      }
    },
    {
      name: 'video_info',
      source: 'builtin',
      description: 'Read-only inspection of an MP4/MOV file: brand, duration, tracks and resolution, and whether a C2PA provenance box is present. WebM/Matroska is only detected.',
      inputSchema: { type: 'object', required: ['path'], additionalProperties: false, properties: { path: { type: 'string', minLength: 1 } } },
      outputSchema: {
        type: 'object', required: ['container', 'tracks', 'bytes'],
        properties: {
          container: { type: 'string' }, majorBrand: { type: ['string', 'null'] }, durationSeconds: { type: ['number', 'null'] },
          timescale: { type: ['integer', 'null'] }, tracks: { type: 'array' }, hasC2pa: { type: 'boolean' }, bytes: { type: 'integer' }, note: { type: 'string' }
        }
      },
      permissions: ['fs.read'],
      docs: 'Input: {"path":"clips/demo.mp4"}. Walks ISO BMFF boxes without decoding video. Does not transcode, trim or analyse frames; those are not implemented.',
      handler: async ({ path: p }) => {
        const abs = resolveInWorkspace(workspace, p, { mustExist: true });
        const st = fs.statSync(abs);
        if (!st.isFile()) throw new AMError('INVALID_INPUT', 'Not a regular file');
        return { ...parseVideo(abs), bytes: st.size };
      }
    }
  ];
}
