// png.js: reads and writes PNG files with nothing but Node's own zlib.
// SPDX-License-Identifier: MIT
'use strict';
const zlib = require('zlib');
function read(buf) { // { width, height, rgb, alpha }
  if (buf.readUInt32BE(0) !== 0x89504E47) throw new Error('not a PNG file');
  let at = 8, w, h, depth, type, lace, pal = null, trns = null; const data = [];
  while (at < buf.length) {
    const n = buf.readUInt32BE(at), k = buf.toString('latin1', at + 4, at + 8), d = buf.subarray(at + 8, at + 8 + n); at += 12 + n;
    if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; lace = d[12]; } else if (k === 'PLTE') pal = d; else if (k === 'tRNS') trns = d; else if (k === 'IDAT') data.push(d); else if (k === 'IEND') break;
  }
  if (lace) throw new Error('save the PNG without interlacing'); const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bpp = Math.max(1, ch * depth >> 3), row = Math.ceil(w * ch * depth / 8), raw = zlib.inflateSync(Buffer.concat(data));
  const px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? px[y * row + i - bpp] : 0, b = y ? px[(y - 1) * row + i] : 0, c = i >= bpp && y ? px[(y - 1) * row + i - bpp] : 0; let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = a + b >> 1; else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * row + i] = raw[y * (row + 1) + 1 + i] + p;
    }
  }
  const rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h).fill(255), one = (y, i) => depth === 8 ? px[y * row + i] : depth === 16 ? px[y * row + i * 2] : px[y * row + (i * depth >> 3)] >> (8 - depth - i * depth % 8) & (1 << depth) - 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; let v;
    if (type === 3) { const i = one(y, x); v = [pal[i * 3], pal[i * 3 + 1], pal[i * 3 + 2]]; if (trns && i < trns.length) alpha[o] = trns[i]; }
    else if (type === 0 || type === 4) { let g = one(y, x * ch); if (depth < 8) g = g * 255 / ((1 << depth) - 1); v = [g, g, g]; if (type === 4) alpha[o] = one(y, x * 2 + 1); }
    else { v = [one(y, x * ch), one(y, x * ch + 1), one(y, x * ch + 2)]; if (type === 6) alpha[o] = one(y, x * 4 + 3); }
    rgb.set(v, o * 3);
  }
  return { width: w, height: h, rgb, alpha };
}
let table; const crc = b => { if (!table) table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }); let c = 0xFFFFFFFF; for (const v of b) c = table[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };
function write(w, h, rgb) {
  const part = (k, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(k, 4, 'latin1'); Buffer.from(d).copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
module.exports = { read, write };
