// png.js: reads and writes PNG files with nothing but Node's own zlib.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const zlib = require('zlib');
const SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

function read(buf) { // { width, height, rgb, alpha }
  if (ArrayBuffer.isView(buf) && !Buffer.isBuffer(buf)) buf = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !SIG.equals(buf.subarray(0, 8))) throw new Error('not a PNG file');
  let at = 8, w = 0, h = 0, depth, type, comp, filt, lace, hasHead = false, pal = null, trns = null; const data = [];
  while (at < buf.length) {
    if (at + 12 > buf.length) throw new Error('truncated PNG file');
    const n = buf.readUInt32BE(at);
    if (n > buf.length - at - 12) throw new Error('truncated PNG file');
    const k = buf.toString('latin1', at + 4, at + 8), d = buf.subarray(at + 8, at + 8 + n); at += 12 + n;
    if (k === 'IHDR') {
      if (d.length !== 13) throw new Error('bad PNG header');
      w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; comp = d[10]; filt = d[11]; lace = d[12]; hasHead = true;
    } else if (k === 'PLTE') pal = d; else if (k === 'tRNS') trns = d; else if (k === 'IDAT') data.push(d); else if (k === 'IEND') break;
  }
  if (!hasHead) throw new Error('missing PNG header');
  if (w === 0 || h === 0) throw new Error('bad PNG dimensions');
  if (comp !== 0 || filt !== 0) throw new Error('unsupported PNG format');
  if (lace) throw new Error('save the PNG without interlacing');
  const ch = CHANNELS[type];
  if (ch === undefined) throw new Error(`unsupported PNG color type ${type}`);
  if (!DEPTHS[type].includes(depth)) throw new Error(`unsupported PNG bit depth ${depth} for color type ${type}`);
  if (type === 3 && (!pal || pal.length < 3 || pal.length % 3 !== 0)) throw new Error('missing PNG palette');
  if (!data.length) throw new Error('missing PNG image data');
  const bpp = Math.max(1, ch * depth >> 3), row = Math.ceil(w * ch * depth / 8), expected = (row + 1) * h;
  if (!Number.isSafeInteger(expected) || expected > 0x10000000 || w * h > 0x4000000) throw new Error('PNG is too large');
  let raw;
  try { raw = zlib.inflateSync(Buffer.concat(data), { maxOutputLength: expected }); }
  catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? new Error('PNG image data is larger than its header says') : e; }
  if (raw.length < expected) throw new Error('truncated PNG image data');
  const px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    if (f > 4) throw new Error(`unknown PNG filter ${f}`);
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? px[y * row + i - bpp] : 0, b = y ? px[(y - 1) * row + i] : 0, c = i >= bpp && y ? px[(y - 1) * row + i - bpp] : 0; let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = a + b >> 1; else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * row + i] = raw[y * (row + 1) + 1 + i] + p;
    }
  }
  const rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h).fill(255);
  const one = (y, i) => depth === 8 ? px[y * row + i] : depth === 16 ? px[y * row + i * 2] : px[y * row + (i * depth >> 3)] >> (8 - depth - i * depth % 8) & (1 << depth) - 1;
  const raw16 = (y, i) => (px[y * row + i * 2] << 8) | px[y * row + i * 2 + 1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; let v;
    if (type === 3) {
      const i = one(y, x);
      if (i * 3 + 2 >= pal.length) throw new Error('PNG palette index out of range');
      v = [pal[i * 3], pal[i * 3 + 1], pal[i * 3 + 2]];
      if (trns && i < trns.length) alpha[o] = trns[i];
    } else if (type === 0 || type === 4) {
      let g = one(y, x * ch);
      if (type === 0 && trns && trns.length >= 2 && (depth === 16 ? raw16(y, x) : g) === trns.readUInt16BE(0)) alpha[o] = 0;
      if (depth < 8) g = Math.round(g * 255 / ((1 << depth) - 1));
      v = [g, g, g];
      if (type === 4) alpha[o] = one(y, x * 2 + 1);
    } else {
      v = [one(y, x * ch), one(y, x * ch + 1), one(y, x * ch + 2)];
      if (type === 2 && trns && trns.length >= 6) {
        const s = depth === 16 ? [raw16(y, x * 3), raw16(y, x * 3 + 1), raw16(y, x * 3 + 2)] : v;
        if (s[0] === trns.readUInt16BE(0) && s[1] === trns.readUInt16BE(2) && s[2] === trns.readUInt16BE(4)) alpha[o] = 0;
      }
      if (type === 6) alpha[o] = one(y, x * 4 + 3);
    }
    rgb.set(v, o * 3);
  }
  return { width: w, height: h, rgb, alpha };
}
let table; const crc = b => { if (!table) table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }); let c = 0xFFFFFFFF; for (const v of b) c = table[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };
function write(w, h, rgb) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) throw new Error('bad PNG dimensions');
  const src = Buffer.isBuffer(rgb) ? rgb : ArrayBuffer.isView(rgb) ? Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength) : Buffer.from(rgb);
  if (src.length < w * h * 3) throw new Error('not enough pixel data for PNG');
  const part = (k, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(k, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) src.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([SIG, part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
module.exports = { read, write };
