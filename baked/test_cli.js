// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// test_cli.js: unit and integration tests for baked/png.js, baked/make.js, and baked/check.js.
'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const Png = require('./png.js');
const Glow = require('./glow.js');

const BAKED_DIR = __dirname;
const MAKE_JS = path.join(BAKED_DIR, 'make.js');
const CHECK_JS = path.join(BAKED_DIR, 'check.js');
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`  FAIL  ${name}`);
    console.error(e);
    process.exitCode = 1;
  }
}

// CRC-32 helper for crafting spec-valid PNG test fixtures
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : (n >>> 1);
  return n >>> 0;
});
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const d = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const out = Buffer.alloc(12 + d.length);
  out.writeUInt32BE(d.length, 0);
  out.write(type, 4, 'latin1');
  d.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + d.length)), 8 + d.length);
  return out;
}
function ihdr(w, h, depth, colorType, { comp = 0, filt = 0, lace = 0 } = {}) {
  const d = Buffer.alloc(13);
  d.writeUInt32BE(w, 0);
  d.writeUInt32BE(h, 4);
  d[8] = depth;
  d[9] = colorType;
  d[10] = comp;
  d[11] = filt;
  d[12] = lace;
  return chunk('IHDR', d);
}
function buildPng({ width, height, depth = 8, colorType = 2, comp = 0, filt = 0, lace = 0, plte = null, trns = null, raw = null, idatChunks = null, omitIHDR = false, omitIDAT = false }) {
  const parts = [PNG_SIG];
  if (!omitIHDR) parts.push(ihdr(width, height, depth, colorType, { comp, filt, lace }));
  if (plte) parts.push(chunk('PLTE', plte));
  if (trns) parts.push(chunk('tRNS', trns));
  if (!omitIDAT) {
    if (idatChunks) {
      for (const c of idatChunks) parts.push(chunk('IDAT', c));
    } else {
      parts.push(chunk('IDAT', zlib.deflateSync(raw)));
    }
  }
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function encodeFilteredRows(px, w, h, bpp, filters) {
  const row = px.length / h;
  const out = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) {
    const f = filters[y % filters.length];
    out[y * (row + 1)] = f;
    for (let i = 0; i < row; i++) {
      const x = px[y * row + i];
      const a = i >= bpp ? px[y * row + i - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * row + i] : 0;
      const c = i >= bpp && y > 0 ? px[(y - 1) * row + i - bpp] : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) pred = paeth(a, b, c);
      out[y * (row + 1) + 1 + i] = (x - pred) & 255;
    }
  }
  return out;
}

function runNode(script, cliArgs) {
  return spawnSync(process.execPath, [script, ...cliArgs], { encoding: 'utf8' });
}

function assertCleanFail(res, pattern) {
  assert.strictEqual(res.status, 1, `expected exit 1, got ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
  assert.ok(!/TypeError|RangeError|ReferenceError|^\s+at\s+/m.test(res.stderr), `expected plain error without stack trace, got:\n${res.stderr}`);
  if (pattern) assert.match(res.stderr, pattern);
}

function makeSolidRgb(r, g, b, w = 160, h = 144) {
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
  }
  return rgb;
}

console.log('png.js:');

test('write/read RGB 8-bit round-trip (Uint8Array, Buffer, subarray, Array)', () => {
  const w = 5, h = 4;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 37 + 13) & 255;

  const buf = Png.write(w, h, rgb);
  assert.ok(PNG_SIG.equals(buf.subarray(0, 8)));
  const out = Png.read(buf);
  assert.strictEqual(out.width, w);
  assert.strictEqual(out.height, h);
  assert.deepStrictEqual(out.rgb, rgb);
  assert.deepStrictEqual(out.alpha, new Uint8Array(w * h).fill(255));

  // Subarray with non-zero byteOffset
  const padded = new Uint8Array(rgb.length + 17);
  padded.set(rgb, 11);
  const sub = padded.subarray(11, 11 + rgb.length);
  const fromSub = Png.read(Png.write(w, h, sub));
  assert.deepStrictEqual(fromSub.rgb, rgb);

  // Plain JS array and Uint8Array input to read()
  const fromArr = Png.read(new Uint8Array(Png.write(w, h, Array.from(rgb))));
  assert.deepStrictEqual(fromArr.rgb, rgb);
});

test('read 16-bit RGB and 8/16-bit RGBA', () => {
  // 16-bit RGB 2x1
  const rawRgb16 = Buffer.from([
    0, // filter 0
    0x12, 0x34, 0x56, 0x78, 0x9A, 0xBC,
    0xFE, 0xDC, 0x00, 0xFF, 0x80, 0x01,
  ]);
  const rgb16 = Png.read(buildPng({ width: 2, height: 1, depth: 16, colorType: 2, raw: rawRgb16 }));
  assert.deepStrictEqual(Array.from(rgb16.rgb), [0x12, 0x56, 0x9A, 0xFE, 0x00, 0x80]);
  assert.deepStrictEqual(Array.from(rgb16.alpha), [255, 255]);

  // 8-bit RGBA 2x1
  const rawRgba8 = Buffer.from([0, 10, 20, 30, 40, 50, 60, 70, 0]);
  const rgba8 = Png.read(buildPng({ width: 2, height: 1, depth: 8, colorType: 6, raw: rawRgba8 }));
  assert.deepStrictEqual(Array.from(rgba8.rgb), [10, 20, 30, 50, 60, 70]);
  assert.deepStrictEqual(Array.from(rgba8.alpha), [40, 0]);

  // 16-bit RGBA 2x1
  const rawRgba16 = Buffer.from([
    0,
    0xAA, 0x00, 0xBB, 0x00, 0xCC, 0x00, 0xDD, 0x00,
    0x11, 0xFF, 0x22, 0xFF, 0x33, 0xFF, 0x44, 0xFF,
  ]);
  const rgba16 = Png.read(buildPng({ width: 2, height: 1, depth: 16, colorType: 6, raw: rawRgba16 }));
  assert.deepStrictEqual(Array.from(rgba16.rgb), [0xAA, 0xBB, 0xCC, 0x11, 0x22, 0x33]);
  assert.deepStrictEqual(Array.from(rgba16.alpha), [0xDD, 0x44]);
});

test('read grayscale (1, 2, 4, 8, 16-bit) and grayscale+alpha (8, 16-bit)', () => {
  // 1-bit grayscale 3x2 (non-byte-aligned width)
  const g1 = Png.read(buildPng({
    width: 3, height: 2, depth: 1, colorType: 0,
    raw: Buffer.from([0, 0b10100000, 0, 0b01000000]),
  }));
  assert.deepStrictEqual(Array.from(g1.rgb), [
    255, 255, 255, 0, 0, 0, 255, 255, 255,
    0, 0, 0, 255, 255, 255, 0, 0, 0,
  ]);

  // 2-bit grayscale 4x1 (values 0, 1, 2, 3 -> 0, 85, 170, 255)
  const g2 = Png.read(buildPng({
    width: 4, height: 1, depth: 2, colorType: 0,
    raw: Buffer.from([0, 0b00011011]),
  }));
  assert.deepStrictEqual(Array.from(g2.rgb), [0, 0, 0, 85, 85, 85, 170, 170, 170, 255, 255, 255]);

  // 4-bit grayscale 3x1 (values 0, 7, 15 -> 0, 119, 255)
  const g4 = Png.read(buildPng({
    width: 3, height: 1, depth: 4, colorType: 0,
    raw: Buffer.from([0, 0x07, 0xF0]),
  }));
  assert.deepStrictEqual(Array.from(g4.rgb), [0, 0, 0, 119, 119, 119, 255, 255, 255]);

  // 8-bit grayscale with tRNS
  const g8 = Png.read(buildPng({
    width: 2, height: 1, depth: 8, colorType: 0,
    trns: Buffer.from([0x00, 0x40]),
    raw: Buffer.from([0, 0x40, 0x80]),
  }));
  assert.deepStrictEqual(Array.from(g8.rgb), [0x40, 0x40, 0x40, 0x80, 0x80, 0x80]);
  assert.deepStrictEqual(Array.from(g8.alpha), [0, 255]);

  // 16-bit grayscale
  const g16 = Png.read(buildPng({
    width: 2, height: 1, depth: 16, colorType: 0,
    raw: Buffer.from([0, 0x20, 0x99, 0xE0, 0x11]),
  }));
  assert.deepStrictEqual(Array.from(g16.rgb), [0x20, 0x20, 0x20, 0xE0, 0xE0, 0xE0]);

  // 8-bit grayscale + alpha
  const ga8 = Png.read(buildPng({
    width: 2, height: 1, depth: 8, colorType: 4,
    raw: Buffer.from([0, 50, 128, 200, 255]),
  }));
  assert.deepStrictEqual(Array.from(ga8.rgb), [50, 50, 50, 200, 200, 200]);
  assert.deepStrictEqual(Array.from(ga8.alpha), [128, 255]);

  // 16-bit grayscale + alpha
  const ga16 = Png.read(buildPng({
    width: 1, height: 1, depth: 16, colorType: 4,
    raw: Buffer.from([0, 0x77, 0x00, 0x33, 0xFF]),
  }));
  assert.deepStrictEqual(Array.from(ga16.rgb), [0x77, 0x77, 0x77]);
  assert.deepStrictEqual(Array.from(ga16.alpha), [0x33]);
});

test('read indexed PNG (depths 1, 2, 4, 8) with tRNS', () => {
  const plte = Buffer.from([
    255, 0, 0,
    0, 255, 0,
    0, 0, 255,
    255, 255, 0,
  ]);
  const trns = Buffer.from([0, 128]);

  // 8-bit indexed
  const idx8 = Png.read(buildPng({
    width: 4, height: 1, depth: 8, colorType: 3, plte, trns,
    raw: Buffer.from([0, 0, 1, 2, 3]),
  }));
  assert.deepStrictEqual(Array.from(idx8.rgb), [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]);
  assert.deepStrictEqual(Array.from(idx8.alpha), [0, 128, 255, 255]);

  // 2-bit indexed (width=3, non-byte-aligned)
  const idx2 = Png.read(buildPng({
    width: 3, height: 1, depth: 2, colorType: 3, plte, trns,
    raw: Buffer.from([0, 0b11100100]), // indices 3, 2, 1
  }));
  assert.deepStrictEqual(Array.from(idx2.rgb), [255, 255, 0, 0, 0, 255, 0, 255, 0]);
  assert.deepStrictEqual(Array.from(idx2.alpha), [255, 255, 128]);

  // 4-bit indexed
  const idx4 = Png.read(buildPng({
    width: 2, height: 1, depth: 4, colorType: 3, plte,
    raw: Buffer.from([0, 0x20]), // indices 2, 0
  }));
  assert.deepStrictEqual(Array.from(idx4.rgb), [0, 0, 255, 255, 0, 0]);

  // 1-bit indexed
  const idx1 = Png.read(buildPng({
    width: 2, height: 1, depth: 1, colorType: 3, plte: plte.subarray(0, 6),
    raw: Buffer.from([0, 0b01000000]), // indices 0, 1
  }));
  assert.deepStrictEqual(Array.from(idx1.rgb), [255, 0, 0, 0, 255, 0]);
});

test('read PNG with all 5 filter types (None, Sub, Up, Average, Paeth) and split IDAT chunks', () => {
  const w = 7, h = 5;
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < px.length; i++) px[i] = (i * 53 + (i >> 2) * 19) & 255;

  // Test each filter individually and mixed across all 5 rows
  for (const filters of [[0], [1], [2], [3], [4], [0, 1, 2, 3, 4], [4, 3, 2, 1, 0]]) {
    const raw = encodeFilteredRows(px, w, h, 3, filters);
    const compressed = zlib.deflateSync(raw);
    const mid = compressed.length >> 1;
    const png = buildPng({
      width: w, height: h, depth: 8, colorType: 2,
      idatChunks: [compressed.subarray(0, mid), Buffer.alloc(0), compressed.subarray(mid)],
    });
    const decoded = Png.read(png);
    assert.deepStrictEqual(Buffer.from(decoded.rgb), px, `filter sequence ${filters}`);
  }
});

test('read real repository PNGs', () => {
  const art = Png.read(fs.readFileSync(path.join(BAKED_DIR, 'lanterns/art.png')));
  assert.strictEqual(art.width, 160);
  assert.strictEqual(art.height, 144);
  const walls = Png.read(fs.readFileSync(path.join(BAKED_DIR, 'lanterns/walls.png')));
  assert.strictEqual(walls.width, 160);
  assert.strictEqual(walls.height, 144);
});

test('reject empty, tiny, bad-signature, truncated, and malformed PNGs', () => {
  // Empty and tiny buffers -> 'not a PNG file' (not RangeError)
  assert.throws(() => Png.read(Buffer.alloc(0)), { message: 'not a PNG file' });
  assert.throws(() => Png.read(Buffer.from([0x89, 0x50, 0x4E, 0x47])), { message: 'not a PNG file' });
  // First 4 bytes valid, last 4 bytes wrong -> must still fail!
  assert.throws(() => Png.read(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0])), { message: 'not a PNG file' });
  assert.throws(() => Png.read(Buffer.from('not a png at all')), { message: 'not a PNG file' });

  // Truncated chunk header (only 5 bytes after signature)
  assert.throws(() => Png.read(Buffer.concat([PNG_SIG, Buffer.alloc(5)])), /truncated PNG/);

  // Truncated chunk data (claims 100 bytes, only 4 present)
  const shortChunk = Buffer.alloc(12);
  shortChunk.writeUInt32BE(100, 0);
  shortChunk.write('IHDR', 4, 'latin1');
  assert.throws(() => Png.read(Buffer.concat([PNG_SIG, shortChunk])), /truncated PNG/);

  // Overflowing chunk length (0xFFFFFFFF)
  const overflowChunk = Buffer.alloc(16);
  overflowChunk.writeUInt32BE(0xFFFFFFFF, 0);
  overflowChunk.write('IHDR', 4, 'latin1');
  assert.throws(() => Png.read(Buffer.concat([PNG_SIG, overflowChunk])), /truncated PNG/);

  // Bad IHDR length
  assert.throws(() => Png.read(Buffer.concat([PNG_SIG, chunk('IHDR', Buffer.alloc(5)), chunk('IEND', Buffer.alloc(0))])), /bad PNG header/);

  // Missing IHDR
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, omitIHDR: true, raw: Buffer.from([0, 0, 0, 0]) })), /missing PNG header/);

  // Zero dimensions
  assert.throws(() => Png.read(buildPng({ width: 0, height: 1, raw: Buffer.alloc(0) })), /bad PNG dimensions/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 0, raw: Buffer.alloc(0) })), /bad PNG dimensions/);

  // Interlaced PNG
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, lace: 1, raw: Buffer.from([0, 0, 0, 0]) })), /without interlacing/);

  // Invalid compression / filter method
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, comp: 1, raw: Buffer.from([0, 0, 0, 0]) })), /unsupported PNG format/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, filt: 1, raw: Buffer.from([0, 0, 0, 0]) })), /unsupported PNG format/);

  // Invalid color type and invalid bit depth for color type
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 5, raw: Buffer.from([0, 0]) })), /unsupported PNG color type/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 2, depth: 4, raw: Buffer.from([0, 0, 0]) })), /unsupported PNG bit depth/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 3, depth: 16, plte: Buffer.from([0, 0, 0]), raw: Buffer.from([0, 0, 0]) })), /unsupported PNG bit depth/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 6, depth: 4, raw: Buffer.from([0, 0, 0]) })), /unsupported PNG bit depth/);

  // Missing or malformed PLTE for indexed PNG
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 3, raw: Buffer.from([0, 0]) })), /missing PNG palette/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 3, plte: Buffer.from([1, 2]), raw: Buffer.from([0, 0]) })), /missing PNG palette/);

  // Out-of-bounds palette index
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 3, plte: Buffer.from([10, 20, 30]), raw: Buffer.from([0, 2]) })), /palette index out of range/);

  // Missing IDAT
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, omitIDAT: true })), /missing PNG image data/);

  // Truncated decompressed IDAT
  assert.throws(() => Png.read(buildPng({ width: 2, height: 2, colorType: 2, raw: Buffer.from([0, 1, 2, 3]) })), /truncated PNG image data/);

  // Unknown filter byte
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 2, raw: Buffer.from([5, 0, 0, 0]) })), /unknown PNG filter 5/);
  assert.throws(() => Png.read(buildPng({ width: 1, height: 1, colorType: 2, raw: Buffer.from([255, 0, 0, 0]) })), /unknown PNG filter 255/);

  // Decompression bomb (1x1 header expects 4 bytes, IDAT inflates to 1 MiB)
  const bomb = buildPng({ width: 1, height: 1, colorType: 2, raw: Buffer.alloc(1024 * 1024) });
  assert.throws(() => Png.read(bomb), /larger than its header/);

  // write() input checks
  assert.throws(() => Png.write(0, 1, Buffer.alloc(0)), /bad PNG dimensions/);
  assert.throws(() => Png.write(2, 2, Buffer.alloc(3)), /not enough pixel data/);
});

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lamplit-cli-test-'));

try {
  console.log('make.js:');

  test('--help and -h print usage and exit 0', () => {
    for (const flag of ['--help', '-h']) {
      const res = runNode(MAKE_JS, [flag]);
      assert.strictEqual(res.status, 0);
      assert.match(res.stdout, /Usage:/);
      assert.match(res.stdout, /--time.*PNGs or curves/);
      assert.match(res.stdout, /--lake/);
      assert.match(res.stdout, /--gbstudio/);
    }
  });

  test('no arguments and unknown flags fail cleanly', () => {
    assertCleanFail(runNode(MAKE_JS, []), /make\.js/);
    assertCleanFail(runNode(MAKE_JS, ['--bogus', 'foo.png']), /unknown option: --bogus/);
    assertCleanFail(runNode(MAKE_JS, ['-x', 'foo.png']), /unknown option: -x/);
    assertCleanFail(runNode(MAKE_JS, ['foo.png', '--unknown']), /unknown option: --unknown/);
  });

  test('--time rejects missing, non-numeric, negative, fractional, and >255 values', () => {
    for (const bad of [
      ['--time'],
      ['a.png', '--time'],
      ['--time', 'abc', 'a.png'],
      ['--time', '-1', 'a.png'],
      ['--time', '256', 'a.png'],
      ['--time', '1.5', 'a.png'],
      ['--time', '--half', 'a.png'],
      ['--time=', 'a.png'],
      ['--time=999', 'a.png'],
    ]) {
      assertCleanFail(runNode(MAKE_JS, bad), /--time/);
    }
  });

  test('--lake rejects missing or malformed values', () => {
    for (const bad of [
      ['--lake'],
      ['a.png', '--lake'],
      ['--lake', '--half', 'a.png'],
      ['--lake', '', 'a.png'],
      ['--lake', 'abc,32', 'a.png'],
      ['--lake', '80,abc', 'a.png'],
      ['--lake', '80,', 'a.png'],
      ['--lake', '80,0', 'a.png'],
      ['--lake', '80,20', 'a.png'],
      ['--lake', '40,32', 'a.png'],
      ['--lake', '120,32', 'a.png'],
      ['--lake', '80,32,', 'a.png'],
      ['--lake', '80,32,front.png,extra', 'a.png'],
      ['--lake=', 'a.png'],
    ]) {
      assertCleanFail(runNode(MAKE_JS, bad), /--lake|a lake/);
    }
  });

  test('--lake is for PNG inputs and never overrides a JSON scene', () => {
    const file = path.join(tmpRoot, 'water.json');
    const out = path.join(tmpRoot, 'water-out');
    const scene = { art: 'missing-water.png' };
    const guidance = /--lake.*PNG.*"lake".*top level/;
    fs.writeFileSync(file, JSON.stringify(scene));
    assertCleanFail(runNode(MAKE_JS, [file, out, '--lake', '80,32']), guidance);
    scene.curves = { frames: 2 };
    scene.lake = { from: 88, lines: 16 };
    fs.writeFileSync(file, JSON.stringify(scene));
    assertCleanFail(runNode(MAKE_JS, ['--lake=80,32', file, out]), guidance);
    // Valid input combinations reach the deliberately missing art.
    assertCleanFail(runNode(MAKE_JS, [file, out]), /can't find .*missing-water\.png/);
    assertCleanFail(runNode(MAKE_JS, [path.join(tmpRoot, scene.art), out, '--lake', '80,32']), /can't find .*missing-water\.png/);
    assert.ok(!fs.existsSync(out));
  });

  test('malformed scene.json files fail cleanly without TypeError', () => {
    const cases = [
      ['syntax.json', '{ "art": "art.png", }', /typing mistake/],
      ['null.json', 'null', /JSON object/],
      ['array.json', '[]', /JSON object/],
      ['no-art.json', '{}', /needs "art"/],
      ['num-art.json', '{"art":123}', /needs "art"/],
      ['bad-lamps.json', '{"art":"art.png","lamps":"nope"}', /"lamps".*list/],
      ['null-lamp.json', '{"art":"art.png","lamps":[null]}', /lamp 1.*object/],
      ['bad-spots.json', '{"art":"art.png","lamps":[{"color":"#ffaa00","spots":"bad"}]}', /needs "spots"/],
      ['null-spot.json', '{"art":"art.png","lamps":[{"color":"#ffaa00","spots":[null]}]}', /spots of lamp 1/],
      ['infinite-power.json', '{"art":"art.png","lamps":[{"color":"#ffaa00","power":1e309,"spots":[{"x":0,"y":0}]}]}', /power.*lamp 1.*finite/],
      ['infinite-spot.json', '{"art":"art.png","lamps":[{"color":"#ffaa00","spots":[{"x":0,"y":0,"power":1e309}]}]}', /spot.*power.*lamp 1.*finite/],
      ['bad-on.json', '{"art":"art.png","on":"yes"}', /"on".*true or false/],
      ['num-on.json', '{"art":"art.png","on":[1,0]}', /"on".*true or false/],
      ['null-lake.json', '{"art":"art.png","lake":null}', /"lake".*object/],
      ['str-lake.json', '{"art":"art.png","lake":"yes"}', /"lake".*object/],
      ['bad-lake-from.json', '{"art":"art.png","lake":{"from":"bad"}}', /"lake\.from".*number/],
      ['bad-name.json', '{"art":"art.png","name":42}', /"name".*text/],
      ['bad-bake.json', '{"art":"art.png","bake":"fast"}', /"bake".*object/],
      ['bad-bake-every.json', '{"art":"art.png","bake":{"every":8}}', /"bake\.every".*2 or 4/],
    ];
    for (const [fname, content, pattern] of cases) {
      const p = path.join(tmpRoot, fname);
      fs.writeFileSync(p, content);
      assertCleanFail(runNode(MAKE_JS, [p]), pattern);
    }
  });

  test('tiny / non-PNG / wrong-size files fail cleanly in make.js', () => {
    const emptyPng = path.join(tmpRoot, 'empty.png');
    fs.writeFileSync(emptyPng, Buffer.alloc(0));
    assertCleanFail(runNode(MAKE_JS, [emptyPng]), /isn't a PNG/);

    const smallPng = path.join(tmpRoot, 'small.png');
    fs.writeFileSync(smallPng, Png.write(8, 8, makeSolidRgb(10, 20, 30, 8, 8)));
    assertCleanFail(runNode(MAKE_JS, [smallPng]), /8x8, it has to be 160x144/);
  });

  test('end-to-end scene.json build (--half --gbdk --gbstudio with blank/symbol scene name) + check.js verification', () => {
    const sceneDir = path.join(tmpRoot, 'e2e-scene');
    const outDir = path.join(tmpRoot, 'e2e-out');
    fs.mkdirSync(sceneDir, { recursive: true });
    fs.writeFileSync(path.join(sceneDir, 'art.png'), Png.write(160, 144, makeSolidRgb(60, 80, 120)));
    fs.writeFileSync(path.join(sceneDir, 'scene.json'), JSON.stringify({
      name: '   !!!   ',
      art: 'art.png',
      ambient: '#304050',
      ground: 128,
      on: [true],
      levels: [0, 1],
      bake: { tries: 1, rounds: 10, touch: 2 },
      lamps: [
        { name: 'warm', color: '#ffa440', power: 0.8, spots: [{ x: 80, y: 60, r: 4 }] },
      ],
    }));

    const res = runNode(MAKE_JS, [path.join(sceneDir, 'scene.json'), outDir, '--half', '--gbdk', '--gbstudio']);
    assert.strictEqual(res.status, 0, `make.js failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);

    // Core outputs
    const rom = fs.readFileSync(path.join(outDir, 'scene.gbc'));
    assert.ok(rom.length >= 0x8000 && (rom.length & (rom.length - 1)) === 0);
    assert.strictEqual(fs.statSync(path.join(outDir, 'scene.tiles')).size, 6120);
    assert.strictEqual(fs.statSync(path.join(outDir, 'scene.looks')).size, Glow.steps(4) * 32 * 2);
    assert.strictEqual(fs.statSync(path.join(outDir, 'scene.walker')).size, 2 * 120);
    const raw = fs.statSync(path.join(outDir, 'scene.tiles')).size + fs.statSync(path.join(outDir, 'scene.looks')).size;
    assert.ok(res.stdout.includes(`${raw} bytes for .tiles + .looks, ${rom.length} bytes for the .gbc file`));
    assert.doesNotMatch(res.stdout, /Potential savings/);
    const inc = fs.readFileSync(path.join(outDir, 'scene.inc'), 'utf8');
    assert.match(inc, /ASSERT GLOW_P == 4/);

    // Preview PNG is readable
    const preview = Png.read(fs.readFileSync(path.join(outDir, 'preview.png')));
    assert.strictEqual(preview.height, 292);
    assert.strictEqual(preview.width, 2 * 164);

    // GBDK outputs
    assert.ok(fs.existsSync(path.join(outDir, 'scene.h')));
    assert.ok(fs.existsSync(path.join(outDir, 'scene_tiles.s')));
    assert.ok(fs.existsSync(path.join(outDir, 'scene_look.s')));

    // GB Studio sanitized fallback ID ("   !!!   " -> "Glow" -> lamplit_glow)
    const eventJs = fs.readFileSync(path.join(outDir, 'plugins/lamplit_glow/events/event_lamplit_glow.js'), 'utf8');
    assert.match(eventJs, /EVENT_LAMPLIT_GLOW/);
    assert.ok(fs.existsSync(path.join(outDir, 'plugins/lamplit/plugin.json')));
    assert.ok(fs.existsSync(path.join(outDir, 'plugins/lamplit_glow/plugin.json')));
    const bgPng = Png.read(fs.readFileSync(path.join(outDir, 'plugins/lamplit_glow/backgrounds/glow.png')));
    assert.strictEqual(bgPng.width, 160);
    assert.strictEqual(bgPng.height, 144);

    // Run check.js on the freshly built output directory (short 60-frame smoke run)
    const chk = runNode(CHECK_JS, [outDir, '60']);
    assert.strictEqual(chk.status, 0, `check.js failed:\nstdout: ${chk.stdout}\nstderr: ${chk.stderr}`);
    assert.match(chk.stdout, /No wrong picture\./);
  });

  test('tries in threads give the same tiles and colors as one after the other', () => {
    const res = runNode('-e', [`
      const assert = require('assert'), same = require('util').isDeepStrictEqual, [Glow, Lake, Tries] = ['glow', 'lake', 'tries'].map(f => require(${JSON.stringify(BAKED_DIR)} + '/' + f + '.js'));
      const wave = (n, k) => Float32Array.from({ length: n }, (_, i) => 0.5 + 0.5 * Math.sin(i * 0.013 * (k + 1)) * Math.cos(i / 480 + k));
      const pics = [0, 1, 2].map(k => wave(Glow.N * 3, k)), options = { tries: 5, rounds: 9, touch: 3, seed: 7 }, baked = Glow.bake(pics, options);
      const water = [0, 1, 2].map(k => wave(16 * 160 * 3, k + 3).map(v => v * 255)), size = { from: 64, lines: 16, tries: 4, rounds: 6 }, lake = Lake.bake(water, baked.colors, size);
      (async () => {
        for (const [Maker, start, whole] of [[Glow, Glow.begin(pics, options), baked], [Lake, Lake.begin(water, baked.colors, size), lake]]) {
          const alone = await Tries.all(start, undefined, 1), attempt = Maker.attempt; let heard = 0;
          Maker.attempt = () => { throw new Error('not in a thread'); };
          const shared = await Tries.all(start, n => { assert.strictEqual(n, ++heard); }, 3); Maker.attempt = attempt;
          assert.strictEqual(heard, start.tries); assert.ok(same(shared, alone), start.by + ': the threads gave something else'); assert.ok(same(Maker.finish(start, shared), whole), start.by + ': other tiles or colors');
          assert.strictEqual(new Set(alone.map(t => t.error)).size, start.tries); // so a try in the wrong place would show
        }
        console.log('same');
      })();
    `]);
    assert.strictEqual(res.status, 0, res.stderr); assert.match(res.stdout, /^same$/m);
  });

  test('see-through parts of a picture lie on black', () => {
    // the same white dots with alpha 0, 26 and 255, and a picture without alpha that shows what they have to look like
    const alpha = [0, 26, 255], raw = Buffer.alloc((160 * 4 + 1) * 144, 255), rgb = new Uint8Array(160 * 144 * 3);
    for (let y = 0; y < 144; y++) {
      const a = alpha[Math.floor(y / 48)]; raw[y * 641] = 0; rgb.fill(a, y * 480, y * 480 + 480);
      for (let x = 0; x < 160; x++) raw[y * 641 + 4 + x * 4] = a;
    }
    const files = { seen: buildPng({ width: 160, height: 144, colorType: 6, raw }), wanted: Png.write(160, 144, rgb) }, made = {};
    for (const name in files) {
      const file = path.join(tmpRoot, name, 'dots.png'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, files[name]);
      const res = runNode(MAKE_JS, [file]); assert.strictEqual(res.status, 0, res.stderr); made[name] = fs.readFileSync(path.join(tmpRoot, name, 'out/dots.gbc'));
    }
    assert.ok(made.seen.equals(made.wanted), 'the hidden color of a see-through dot is in the cartridge');
  });

  test('end-to-end PNG list build with --time and --half', () => {
    const picDir = path.join(tmpRoot, 'e2e-pics');
    const outDir = path.join(tmpRoot, 'e2e-pics-out');
    fs.mkdirSync(picDir, { recursive: true });
    const f1 = path.join(picDir, 'frame1.png');
    const f2 = path.join(picDir, 'frame2.png');
    fs.writeFileSync(f1, Png.write(160, 144, makeSolidRgb(30, 40, 60)));
    fs.writeFileSync(f2, Png.write(160, 144, makeSolidRgb(180, 140, 80)));

    const res = runNode(MAKE_JS, [f1, f2, outDir, '--time', '8', '--half']);
    assert.strictEqual(res.status, 0, `make.js failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);

    const rom = fs.readFileSync(path.join(outDir, 'frame1.gbc'));
    assert.strictEqual(rom[0x3001], 2);
    assert.strictEqual(rom[0x3003], 8);
    assert.strictEqual(fs.statSync(path.join(outDir, 'frame1.tiles')).size, 6120);
    assert.strictEqual(fs.statSync(path.join(outDir, 'frame1.looks')).size, Glow.steps(4) * 32 * 2);
  });

  test('end-to-end curves + sunCast scene.json build (--time 4 --report-space) + lightcore emulator verification + check.js', () => {
    const sceneDir = path.join(tmpRoot, 'curves-scene');
    const outDir = path.join(tmpRoot, 'curves-out');
    fs.mkdirSync(sceneDir, { recursive: true });
    // Paint a sky/ground/house scene so sunset, window glow, and dappled sun shadows all read clearly.
    const art = new Uint8Array(160 * 144 * 3);
    for (let y = 0; y < 144; y++) for (let x = 0; x < 160; x++) {
      const i = (y * 160 + x) * 3;
      if (y < 72) { art[i] = 210; art[i + 1] = 215; art[i + 2] = 230; }
      else { art[i] = 150; art[i + 1] = 160; art[i + 2] = 140; }
      if (x >= 100 && x < 140 && y >= 42 && y < 74) { art[i] = 120; art[i + 1] = 95; art[i + 2] = 85; }
      if (x >= 110 && x < 126 && y >= 50 && y < 64) { art[i] = 230; art[i + 1] = 225; art[i + 2] = 210; }
    }
    const groundMask = makeSolidRgb(255, 255, 255);
    fs.writeFileSync(path.join(sceneDir, 'art.png'), Png.write(160, 144, art));
    fs.writeFileSync(path.join(sceneDir, 'ground.png'), Png.write(160, 144, groundMask));
    fs.writeFileSync(path.join(sceneDir, 'scene.json'), JSON.stringify({
      name: 'SUNCURVE',
      art: 'art.png',
      haze: 0.02,
      bake: { tries: 1, rounds: 10, touch: 2, seed: 42 },
      curves: {
        frames: 6,
        ambient: [
          { y: 0, keys: [[0, '#78a8ea'], [2, '#ff8b54'], [5, '#191b43']] },
          { y: 72, keys: [[0, '#ffe6ce'], [2, '#fd9472'], [5, '#4c4a87']] },
          { y: 143, keys: [[0, '#b5c8c8'], [2, '#73587c'], [5, '#242443']] },
        ],
        lamps: [
          [[0, 1], [2, 0.75], [4, 0.1], [5, 0]],
          [[0, 0], [2, 0.4], [5, 1]],
        ],
      },
      lamps: [
        {
          name: 'sun',
          color: '#ffe5ac',
          power: 0.45,
          sunCast: {
            pattern: ['...#....', '..###...', '.##.##..', '###.#..#', '..##.##.', '..#.....'],
            camera: { height: 1.8, focal: 96, repeat: 3.4, poses: 16 },
            placement: { left: -0.4, span: 1.25, depth: 1.4, position: 0.65, skew: 0.175, rake: -0.044, penumbra: 0.05 },
            horizon: 72,
            samples: 2,
            pose: 0,
            poseStep: 2,
            ground: 'ground.png',
          },
        },
        {
          name: 'window',
          color: '#ffb04a',
          power: 0.9,
          spots: [{ x: 118, y: 57, r: 5 }],
        },
      ],
    }));

    const res = runNode(MAKE_JS, [path.join(sceneDir, 'scene.json'), outDir, '--time', '4', '--report-space']);
    assert.strictEqual(res.status, 0, `make.js failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /table-space:\s+\d+\s+raw bytes\s+->\s+\d+\s+stored bytes\s+\(\d+\s+saved,\s+[\d.]+%\)/);
    assert.match(res.stdout, /6 looks/);
    assert.ok(res.stdout.includes('Potential savings for .tiles and .looks only. ROM bytes and player stay unchanged.'));
    assert.match(res.stdout, /ROM bytes and player stay unchanged/);

    const romPath = path.join(outDir, 'scene.gbc');
    const rom = fs.readFileSync(romPath);
    const plainDir = path.join(tmpRoot, 'curves-without-report');
    const plain = runNode(MAKE_JS, [path.join(sceneDir, 'scene.json'), plainDir, '--time', '4']);
    assert.strictEqual(plain.status, 0, plain.stderr);
    assert.doesNotMatch(plain.stdout, /table-space:/);
    assert.ok(rom.equals(fs.readFileSync(path.join(plainDir, 'scene.gbc'))), '--report-space changed ROM bytes');

    assert.ok(rom.length >= 0x8000 && (rom.length & (rom.length - 1)) === 0);
    assert.strictEqual(rom[0x3000], 0, 'curves ROM should use slideshow/animation player mode');
    assert.strictEqual(rom[0x3001], 6, 'curves ROM should contain 6 animated frames');
    assert.strictEqual(rom[0x3003], 4, 'curves ROM should advance every 4 refreshes');
    assert.strictEqual(fs.existsSync(path.join(outDir, 'scene.walker')), false);
    assert.strictEqual(fs.statSync(path.join(outDir, 'scene.tiles')).size, 6120);
    assert.strictEqual(fs.statSync(path.join(outDir, 'scene.looks')).size, Glow.steps(2) * 32 * 6);
    const raw = fs.statSync(path.join(outDir, 'scene.tiles')).size + fs.statSync(path.join(outDir, 'scene.looks')).size;
    assert.ok(res.stdout.includes(`${raw} bytes for .tiles + .looks, ${rom.length} bytes for the .gbc file`));
    assert.ok(res.stdout.includes(`table-space: ${raw} raw bytes`));

    const preview = Png.read(fs.readFileSync(path.join(outDir, 'preview.png')));
    assert.strictEqual(preview.height, 292);
    assert.strictEqual(preview.width, 4 * 164);

    // Boot the generated scene.gbc in emulator/core/lightcore.js and verify non-blank, distinct animated frames.
    const corePath = path.join(BAKED_DIR, '../emulator/core/lightcore.js');
    const emuScript = `
      const fs = require('fs');
      const create = require(${JSON.stringify(corePath)});
      (async () => {
        const core = await create();
        const gb = core({ light: false });
        const rom = fs.readFileSync(${JSON.stringify(romPath)});
        try {
          gb.load(new Uint8Array(rom), 1);
          const hashes = new Set();
          let nonBlank = 0;
          const samples = [];
          for (let f = 0; f < 90; f++) {
            gb.frame();
            if (f >= 30 && (f - 30) % 4 === 0) {
              const px = gb.lit();
              let sum = 0, nz = 0;
              const sig = [];
              for (let i = 0; i < px.length; i += 4) {
                const l = px[i] + px[i + 1] + px[i + 2];
                sum += l;
                if (l > 0) nz++;
                if ((i / 4) % 97 === 0) sig.push(px[i], px[i + 1], px[i + 2]);
              }
              if (nz > 1000 && sum > 0) nonBlank++;
              hashes.add(sig.join(','));
              samples.push(sum);
            }
          }
          console.log(JSON.stringify({ nonBlank, distinct: hashes.size, samples }));
        } finally {
          gb.free();
        }
      })().catch(e => { console.error(e); process.exit(1); });
    `;
    const emu = spawnSync(process.execPath, ['-e', emuScript], { encoding: 'utf8' });
    assert.strictEqual(emu.status, 0, `emulator failed:\nstdout: ${emu.stdout}\nstderr: ${emu.stderr}`);
    const stats = JSON.parse(emu.stdout.trim());
    assert.ok(stats.nonBlank >= 6, `expected non-blank animated frames, got ${JSON.stringify(stats)}`);
    assert.ok(stats.distinct >= 4, `expected visually distinct frames across curves, got ${JSON.stringify(stats)}`);

    const chk = runNode(CHECK_JS, [outDir, '90', '0:1:A']);
    assert.strictEqual(chk.status, 0, `check.js failed:\nstdout: ${chk.stdout}\nstderr: ${chk.stderr}`);
    assert.match(chk.stdout, /No wrong picture\./);
  });

  test('per-lamp curve shorthand + --half --gbdk --gbstudio + --table-space alias', () => {
    const sceneDir = path.join(tmpRoot, 'lamp-curve-scene');
    const outDir = path.join(tmpRoot, 'lamp-curve-out');
    fs.mkdirSync(sceneDir, { recursive: true });
    fs.writeFileSync(path.join(sceneDir, 'art.png'), Png.write(160, 144, makeSolidRgb(90, 100, 120)));
    fs.writeFileSync(path.join(sceneDir, 'scene.json'), JSON.stringify({
      name: 'LAMPCRV',
      art: 'art.png',
      ambient: '#303450',
      bake: { tries: 1, rounds: 8, touch: 2 },
      lamps: [
        { name: 'warm', color: '#ffa440', power: 0.8, spots: [{ x: 80, y: 60, r: 4 }], curve: [[0, 0], [3, 1]] },
      ],
    }));

    const res = runNode(MAKE_JS, [path.join(sceneDir, 'scene.json'), outDir, '--half', '--gbdk', '--gbstudio', '--table-space']);
    assert.strictEqual(res.status, 0, `make.js failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /table-space:/);
    const rom = fs.readFileSync(path.join(outDir, 'scene.gbc'));
    assert.strictEqual(rom[0x3000], 0);
    assert.strictEqual(rom[0x3001], 4);
    assert.ok(fs.existsSync(path.join(outDir, 'scene.h')));
    const eventJs = fs.readFileSync(path.join(outDir, 'plugins/lamplit_lampcrv/events/event_lamplit_lampcrv.js'), 'utf8');
    assert.match(eventJs, /Picture \(0 to 3\)/);
  });

  const validSun = {
    pattern: ['...#', '..#.', '....'],
    camera: { height: 1.8, focal: 96, repeat: 3.4, poses: 8 },
    placement: { left: -0.4, span: 1.25, depth: 1.4, position: 0.65 },
    horizon: 72,
  };

  test('interactive sunCast uses a switch spot, accepts Maker metadata and rejects positive --time', () => {
    const file = path.join(tmpRoot, 'switch.json'), out = path.join(tmpRoot, 'switch-out');
    const lamp = { color: '#ffe5ac', sunCast: validSun, spots: [{ x: 45, y: 65, bulb: false }] };
    const scene = {
      art: 'switch.png', lamps: [lamp], levels: [0, 1], on: [true],
      maker: { dark: 60, sky: [{ y: 0, color: '#6070a0' }] }, credit: 'example',
      bake: { tries: 1, rounds: 8, touch: 2, seed: 431 },
    };
    fs.writeFileSync(file, JSON.stringify(scene));
    for (const opts of [['--time', '6'], ['--time=6']]) {
      assertCleanFail(runNode(MAKE_JS, [file, out, ...opts]), /--time.*interactive.*curves/);
      assert.ok(!fs.existsSync(out));
    }
    fs.writeFileSync(path.join(tmpRoot, scene.art), Png.write(160, 144, makeSolidRgb(90, 100, 120)));
    const res = runNode(MAKE_JS, [file, out, '--time=0']);
    assert.strictEqual(res.status, 0, res.stderr);
    assert.strictEqual(res.stderr, '');
    assert.ok(fs.existsSync(path.join(out, 'switch.walker')));
  });

  test('likely spelling mistakes warn with paths and suggestions, extra metadata stays valid', () => {
    const file = path.join(tmpRoot, 'spell.json'), out = path.join(tmpRoot, 'spell-out');
    fs.writeFileSync(path.join(tmpRoot, 'spell.png'), Png.write(160, 144, makeSolidRgb(90, 100, 120)));
    fs.writeFileSync(file, JSON.stringify({
      art: 'spell.png', curvs: {}, curves: { frames: 2, lmaps: [], ambinet: [] },
      lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, posestep: 1 }, editorNotes: 'example' }],
      bake: { tries: 1, rounds: 8, touch: 2, seed: 431, evrey: 4, roundss: 10 },
    }));
    const res = runNode(MAKE_JS, [file, out, '--time', '6']);
    assert.strictEqual(res.status, 0, res.stderr);
    assert.strictEqual(fs.statSync(path.join(out, 'spell.looks')).size, Glow.steps(2) * 32 * 2);
    const expected = { curvs: 'curves', 'curves.lmaps': 'curves.lamps', 'curves.ambinet': 'curves.ambient',
      'bake.evrey': 'bake.every', 'bake.roundss': 'bake.rounds', 'sunCast.posestep': 'sunCast.poseStep' };
    const warnings = res.stderr.trim().split('\n');
    assert.strictEqual(warnings.length, Object.keys(expected).length, res.stderr);
    for (const [key, fix] of Object.entries(expected)) {
      assert.ok(warnings.some(w => w.includes(`ignores "${key}". Did you mean "${fix}"?`)), res.stderr);
    }
  });

  test('curves and sunCast validation rejects bad inputs cleanly', () => {
    const spot = { x: 10, y: 10, r: 2 };
    const lamp = { color: '#ffaa00', spots: [spot] };
    const movingSun = { color: '#ffe5ac', sunCast: { ...validSun, poseStep: 1 } };
    const field = Array(160 * 144).fill(0);
    const cases = [
      ['short-field.json', { art: 'art.png', curves: { frames: 2 }, lamps: [{ ...lamp, field: [0] }, movingSun] }, /field.*lamp 1.*23040/],
      ['negative-field.json', { art: 'art.png', lamps: [{ ...lamp, field: [...field.slice(1), -1] }] }, /field.*lamp 1.*non-negative/],
      ['bad-field.json', { art: 'art.png', lamps: [{ ...lamp, field: [null, ...field.slice(1)] }] }, /field.*lamp 1.*finite/],
      ['negative-power.json', { art: 'art.png', lamps: [{ ...lamp, power: -1 }] }, /power.*lamp 1.*non-negative/],
      ['negative-spot.json', { art: 'art.png', curves: { frames: 2 }, lamps: [{ ...lamp, spots: [{ ...spot, power: -1 }] }] }, /spot.*power.*lamp 1.*non-negative/],
      // Reaching the missing art proves zero and boosts pass validation, without a full bake.
      ['valid-boost.json', { art: 'absent-boost.png', lamps: [{ ...lamp, field: [2, ...field.slice(1)], power: 1.5, spots: [{ ...spot, power: 2 }] }, { ...lamp, power: 0, spots: [{ ...spot, power: 0 }] }] }, /can't find .*absent-boost\.png/],
      ['curves-not-obj.json', { art: 'art.png', curves: 'bad', lamps: [] }, /"curves".*object/],
      ['curves-frames-low.json', { art: 'art.png', curves: { frames: 1 }, lamps: [] }, /"curves\.frames".*2 to 85/],
      ['curves-frames-high.json', { art: 'art.png', curves: { frames: 86 }, lamps: [] }, /"curves\.frames".*2 to 85/],
      ['curves-frames-float.json', { art: 'art.png', curves: { frames: 4.5 }, lamps: [] }, /"curves\.frames".*2 to 85/],
      ['curves-amb-bad-y.json', { art: 'art.png', curves: { frames: 4, ambient: [{ y: 50, keys: [[0, '#000000']] }, { y: 50, keys: [[0, '#111111']] }] }, lamps: [] }, /curves\.ambient\[1\]\.y/],
      ['curves-amb-bad-color.json', { art: 'art.png', curves: { frames: 4, ambient: [{ y: 0, keys: [[0, 'red']] }] }, lamps: [] }, /#ff916a/],
      ['curves-amb-bad-time.json', { art: 'art.png', curves: { frames: 4, ambient: [{ y: 0, keys: [[2, '#000000'], [1, '#ffffff']] }] }, lamps: [] }, /strictly increase/],
      ['curves-conflict.json', { art: 'art.png', curves: { frames: 4, lamps: [[[0, 0], [3, 1]]] }, lamps: [{ color: '#ffaa00', spots: [{ x: 10, y: 10 }], curve: [[0, 0], [3, 1]] }] }, /not both/],
      ['curves-lamp-count.json', { art: 'art.png', curves: { frames: 4, lamps: [[[0, 0], [3, 1]]] }, lamps: [] }, /one track per lamp/],
      ['curves-level-range.json', { art: 'art.png', curves: { frames: 4, lamps: [[[0, 0], [3, 1.5]]] }, lamps: [{ color: '#ffaa00', spots: [{ x: 10, y: 10 }] }] }, /0 to 1/],
      ['lamp-curve-too-short.json', { art: 'art.png', lamps: [{ color: '#ffaa00', spots: [{ x: 10, y: 10 }], curve: [[0, 0.5]] }] }, /2 to 85/],
      ['sun-bad-pattern.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, pattern: ['.#x'] } }] }, /rectangular grid/],
      ['sun-jagged-pattern.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, pattern: ['.#', '...'] } }] }, /rectangular grid/],
      ['sun-bad-poses.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, camera: { ...validSun.camera, poses: 1.5 } } }] }, /poses.*whole number/],
      ['sun-bad-depth.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, placement: { ...validSun.placement, depth: 3.3 } } }] }, /blend crosses period/],
      ['sun-bad-penumbra.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, placement: { ...validSun.placement, penumbra: -0.1 } } }] }, /penumbra.*non-negative/],
      ['sun-bad-horizon.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, horizon: 145 } }] }, /horizon.*0 to 144/],
      ['sun-bad-samples.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, samples: 17 } }] }, /samples.*1 to 16/],
      ['sun-no-frames.json', { art: 'art.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, poseStep: 1 } }] }, /sunCast\.poseStep.*lamp 1.*curves\.frames.*per-lamp "curve"/],
      ['sun-no-spot.json', { art: 'absent.png', lamps: [{ color: '#ffe5ac', sunCast: validSun }] }, /sunCast lamp 1.*spots.*curves/],
      ['sun-empty.json', { art: 'absent.png', lamps: [lamp, { color: '#ffe5ac', sunCast: validSun, spots: [] }] }, /sunCast lamp 2.*spots.*curves/],
      // Both valid cases should pass scene validation and reach the missing art.
      ['sun-still.json', { art: 'missing-sun.png', lamps: [{ color: '#ffe5ac', spots: [spot], sunCast: { ...validSun, poseStep: 0 } }] }, /can't find .*missing-sun\.png/],
      ['sun-inferred.json', { art: 'missing-sun.png', lamps: [{ color: '#ffe5ac', sunCast: { ...validSun, poseStep: -1 }, curve: [[0, 0], [2, 1]] }] }, /can't find .*missing-sun\.png/],
    ];
    for (const [fname, obj, pattern] of cases) {
      const p = path.join(tmpRoot, fname);
      fs.writeFileSync(p, JSON.stringify(obj));
      assertCleanFail(runNode(MAKE_JS, [p]), pattern);
    }
    // Both placements reach the missing art. Only the misplaced mask should warn.
    for (const misplaced of [true, false]) {
      const lamp = { color: '#ffe5ac', spots: [spot], sunCast: { ...validSun } };
      (misplaced ? lamp : lamp.sunCast).ground = 'mask.png';
      const p = path.join(tmpRoot, 'sun-mask.json');
      fs.writeFileSync(p, JSON.stringify({ art: 'missing-mask-art.png', ground: 128, lamps: [lamp] }));
      const res = runNode(MAKE_JS, [p]);
      assertCleanFail(res, /can't find .*missing-mask-art\.png/);
      assert.strictEqual(/Warning: lamp 1 .*"ground" inside "sunCast"/.test(res.stderr), misplaced);
    }
  });

  console.log('check.js:');

  test('check.js --help exits 0', () => {
    const res = runNode(CHECK_JS, ['--help']);
    assert.strictEqual(res.status, 0);
    assert.match(res.stdout, /Usage:/);
  });

  test('check.js missing directory, file-as-dir, missing files, bad GLOW_P, bad refreshes fail cleanly', () => {
    assertCleanFail(runNode(CHECK_JS, [path.join(tmpRoot, 'does-not-exist')]), /can't find/);

    const aFile = path.join(tmpRoot, 'plain.txt');
    fs.writeFileSync(aFile, 'hi');
    assertCleanFail(runNode(CHECK_JS, [aFile]), /not a folder/);

    const d = path.join(tmpRoot, 'partial-out');
    fs.mkdirSync(d, { recursive: true });

    // Empty dir -> missing .tiles
    assertCleanFail(runNode(CHECK_JS, [d]), /can't find a \.tiles file/);

    // Add .tiles -> missing .looks
    fs.writeFileSync(path.join(d, 's.tiles'), Buffer.alloc(6120));
    assertCleanFail(runNode(CHECK_JS, [d]), /can't find a \.looks file/);

    // Add .looks -> missing .inc
    fs.writeFileSync(path.join(d, 's.looks'), Buffer.alloc(Glow.steps(2) * 32));
    assertCleanFail(runNode(CHECK_JS, [d]), /can't find a \.inc file/);

    // Add .inc without GLOW_P -> missing .gbc first
    fs.writeFileSync(path.join(d, 's.inc'), '; no glow_p here\n');
    assertCleanFail(runNode(CHECK_JS, [d]), /can't find a \.gbc file/);

    // Add .gbc -> missing GLOW_P in .inc
    fs.writeFileSync(path.join(d, 's.gbc'), Buffer.alloc(0x8000));
    assertCleanFail(runNode(CHECK_JS, [d]), /can't find GLOW_P/);

    // Add valid GLOW_P but wrong .looks length
    fs.writeFileSync(path.join(d, 's.inc'), 'ASSERT GLOW_P == 2\n');
    fs.writeFileSync(path.join(d, 's.looks'), Buffer.alloc(17));
    assertCleanFail(runNode(CHECK_JS, [d]), /not a whole number of looks/);

    // Bad refreshes
    assertCleanFail(runNode(CHECK_JS, [d, '0']), /positive whole number/);
    assertCleanFail(runNode(CHECK_JS, [d, 'abc']), /positive whole number/);
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

require('./test_helpers.js')(test);

if (!process.exitCode) {
  console.log(`\nAll ${passed} tests passed.`);
}
