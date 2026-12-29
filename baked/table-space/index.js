// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// Offline layout comparison. Addresses in the directory count records.
// A file carries an exact length even when its last look has no successor.
const TILE_BYTES = 16, CELLS = 360, PATTERNS = CELLS * TILE_BYTES;
const FLIPS = [0, 1, 2, 3];
const reversed = Uint8Array.from({length: 256}, (_, value) => {
  let result = 0;
  for (let bit = 0; bit < 8; bit++) result = 2 * result + ((value >> bit) & 1);
  return result;
});

function flip(tile, code) {
  const out = Buffer.alloc(TILE_BYTES);
  for (let i = 0; i < TILE_BYTES; i++) {
    const byte = tile[i ^ (code & 2 ? 14 : 0)];
    out[i] = code & 1 ? reversed[byte] : byte;
  }
  return out;
}

function files(input, tiles) {
  if (!Array.isArray(input) || !input.length || input.length > 65535) throw new Error('expected input files');
  return Array.from(input, x => {
    if (!(x instanceof Uint8Array) || !x.length || x.length > 0xffffffff) throw new Error('expected bytes');
    const b = Buffer.from(x);
    if (tiles) {
      if (b.length !== PATTERNS + CELLS || b.subarray(PATTERNS).some(a => a > 7)) {
        throw new Error('expected Glow.tiles output with palette numbers 0 to 7');
      }
    } else if (b.length % 2 || b.some((v, i) => i % 2 && v > 127)) {
      throw new Error('expected little-endian RGB555 words');
    }
    return b;
  });
}

// A reference is a dictionary index, with two high flip bits for tiles.
// If the index fits in 11 bits the three palette bits fit in the same word.
function pack(inputs, size, tiles) {
  const table = new Map(), entries = [], indices = [];
  let mirrored = 0;
  for (const b of inputs) {
    const end = tiles ? PATTERNS : b.length;
    if (end % size) return null;
    for (let j = 0; j < end; j += size) {
      const block = b.subarray(j, j + size), key = block.toString('latin1');
      let index = table.get(key);
      if (index === undefined) {
        if (entries.length >= (tiles ? 16384 : 65535)) return null;
        index = entries.length;
        entries.push(block);
        table.set(key, index);
        if (tiles) for (const f of FLIPS.slice(1)) {
          const alias = flip(block, f).toString('latin1');
          if (!table.has(alias)) table.set(alias, index | (f << 14));
        }
      }
      if (tiles && index >= 16384) mirrored++;
      indices.push(index);
    }
  }

  const compact = tiles && entries.length <= 2048;
  const mode = !tiles ? 1 : compact ? 2 : 3;
  const header = Buffer.alloc(6 + 4 * inputs.length);
  header[0] = mode;
  header[1] = size;
  header.writeUInt16LE(inputs.length, 2);
  header.writeUInt16LE(entries.length, 4);
  inputs.forEach((b, i) => header.writeUInt32LE(b.length, 6 + 4 * i));
  const refs = Buffer.alloc(indices.length * (mode === 3 ? 3 : 2));
  let p = 0;
  for (const [i, index] of indices.entries()) {
    const attr = tiles ? inputs[Math.floor(i / CELLS)][PATTERNS + i % CELLS] : 0;
    refs.writeUInt16LE(compact ? index | (attr << 11) : index, p);
    p += 2;
    if (mode === 3) refs[p++] = attr;
  }
  const bytes = Buffer.concat([header, ...entries, refs]);
  return {bytes, mode, size, entries: entries.length, mirrored,
    metadata: header.length, dictionary: size * entries.length, references: refs.length};
}

function unpack(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 6) throw new Error('missing header');
  const b = Buffer.from(bytes);
  const mode = b[0], size = b[1], count = b.readUInt16LE(2), total = b.readUInt16LE(4);
  const tiles = mode !== 1, start = 6 + 4 * count;
  let p = start + total * size;
  if (!count || !total || p > b.length || ![1, 2, 3].includes(mode) ||
      (tiles ? size !== 16 : ![4, 8, 16, 32, 64].includes(size)) ||
      (mode === 2 && total > 2048) || (mode === 3 && total > 16384)) throw new Error('invalid header');

  const sizes = Array.from({length: count}, (_, i) => b.readUInt32LE(6 + 4 * i));
  if (sizes.some(n => tiles ? n !== PATTERNS + CELLS : !n || n % size)) throw new Error('invalid extent');
  const records = sizes.reduce((n, s) => n + (tiles ? CELLS : s / size), 0);
  if (p + records * (mode === 3 ? 3 : 2) !== b.length) throw new Error('incorrect reference length');
  return sizes.map(n => {
    const out = Buffer.alloc(n);
    for (let j = 0; j < (tiles ? PATTERNS : n); j += size) {
      const ref = b.readUInt16LE(p);
      p += 2;
      const id = ref & (mode === 1 ? 0xffff : mode === 2 ? 0x7ff : 0x3fff);
      if (id >= total) throw new Error('reference outside dictionary');
      const offset = start + size * id;
      const block = b.subarray(offset, offset + size);
      if (tiles) {
        flip(block, ref >> 14).copy(out, j);
        const attr = mode === 2 ? (ref >> 11) & 7 : b[p++];
        if (attr > 7) throw new Error('invalid palette');
        out[PATTERNS + j / size] = attr;
      } else block.copy(out, j);
    }
    return out;
  });
}

function choose(inputs, tiles) {
  const raw = inputs.reduce((n, b) => n + b.length, 0);
  let best = {mode: 0, bytes: null, stored: raw};
  const attempts = [];
  for (const size of tiles ? [16] : [4, 8, 16, 32, 64]) {
    const option = pack(inputs, size, tiles);
    if (!option) continue;
    const restored = unpack(option.bytes);
    if (restored.length !== inputs.length || restored.some((b, i) => !b.equals(inputs[i]))) {
      throw new Error('failed byte comparison');
    }
    const {bytes, ...stats} = option;
    const stored = bytes.length;
    attempts.push({...stats, stored});
    if (stored < best.stored) best = {mode: stats.mode, size, bytes, stored};
  }
  return {...best, raw, saved: raw - best.stored, attempts};
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function plan(scenes) {
  if (!Array.isArray(scenes) || !scenes.length) throw new TypeError('expected scenes');
  const tileInputs = [], lookInputs = [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (!isPlainObject(s)) throw new TypeError('expected scene object at index ' + i);
    tileInputs.push(s.tiles);
    lookInputs.push(s.looks);
  }
  const tiles = choose(files(tileInputs, true), true);
  const looks = choose(files(lookInputs, false), false);
  return {tiles, looks, raw: tiles.raw + looks.raw, stored: tiles.stored + looks.stored,
    saved: tiles.saved + looks.saved};
}

function summary(result) {
  if (!isPlainObject(result)) throw new TypeError('expected a plan result object');
  const {raw, stored, saved, tiles, looks} = result;
  const stats = entry => {
    if (!isPlainObject(entry)) throw new TypeError('expected a table summary object');
    const {bytes, ...rest} = entry;
    return rest;
  };
  return {raw, stored, saved, tiles: stats(tiles), looks: stats(looks)};
}

module.exports = { plan, unpack, summary };

if (require.main === module) {
  const fs = require('node:fs');
  const paths = process.argv.slice(2);
  if (!paths.length) throw new Error('pass scene prefixes without .tiles or .looks');
  const scenes = paths.map(p => ({
    tiles: fs.readFileSync(p + '.tiles'), looks: fs.readFileSync(p + '.looks')
  }));
  console.log(JSON.stringify(summary(plan(scenes)), null, 2));
}
