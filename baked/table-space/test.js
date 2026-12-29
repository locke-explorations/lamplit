// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { plan, summary, unpack } = require('./index.js');
const Glow = require('../glow.js');

function verify(scenes, result) {
  for (const key of ['tiles', 'looks']) {
    const selected = result[key];
    for (const a of selected.attempts) {
      assert.equal(a.stored, a.metadata + a.dictionary + a.references);
    }
    const raw = scenes.map(s => Buffer.from(s[key]));
    assert.equal(selected.raw, raw.reduce((sum, a) => sum + a.length, 0));
    assert.equal(selected.stored, Math.min(selected.raw, ...selected.attempts.map(a => a.stored)));
    if (selected.mode === 0) assert.equal(selected.bytes, null);
    else assert.deepEqual(unpack(selected.bytes), raw);
  }
  assert.equal(result.raw - result.stored, result.saved);
}

// One asymmetric dot, four orientations, all palettes. The flip acts on
// both bitplanes. Use the project's encoder to make the source bytes.
const dots = new Uint8Array(Glow.N);
const tile = Uint8Array.from({length: 360}, (_, i) => i % 8);
for (let i = 0; i < tile.length; i++) {
  const x = (i % 20) * 8 + (i & 1 ? 6 : 1), y = Math.floor(i / 20) * 8 + (i & 2 ? 5 : 2);
  dots[y * Glow.W + x] = 3;
}
const colors = [Uint16Array.from({length: 1168}, (_, i) => (i % 8) * 0x841)];
const frame = {dots, tile, colors, every: 2};
const one = {tiles: Glow.tiles(frame), looks: Glow.colors(frame, 0)};
const small = plan([one]);
verify([one], small);
assert.equal(small.tiles.mode, 2);
assert.equal(small.tiles.attempts[0].entries, 1);
assert.equal(small.tiles.attempts[0].mirrored, 270);
assert.equal(small.tiles.stored, 10 + 16 + 720);
assert.equal(small.looks.mode, 1);
assert(!('bytes' in summary(small).looks));

// 2,160 distinct images repeated to justify a 3-byte map. Each has an
// asymmetric marker and a 16-bit number in the second and third rows.
const large = Array.from({length: 12}, (_, s) => {
  const tiles = Buffer.alloc(6120);
  for (let i = 0; i < 360; i++) {
    const id = (s % 6) * 360 + i;
    tiles[16 * i] = 0x80;
    tiles[16 * i + 2] = id & 255;
    tiles[16 * i + 4] = id >> 8;
    tiles[5760 + i] = (i + s) % 8;
  }
  return {tiles, looks: Buffer.alloc(32 * (s + 1))};
});
const wide = plan(large);
assert.equal(wide.tiles.mode, 3);
assert.equal(wide.tiles.attempts[0].entries, 2160);
verify(large, wide);
const noisy = [{tiles: large[0].tiles, looks: Buffer.of(1, 2, 3, 4)}];
const skip = plan(noisy);
verify(noisy, skip);
assert.equal(skip.saved, 0);

for (const bytes of [small.tiles.bytes, small.looks.bytes, wide.tiles.bytes]) {
  assert.throws(() => unpack(bytes.subarray(1)));
  assert.throws(() => unpack(bytes.subarray(0, -1)));
  assert.throws(() => unpack(Buffer.concat([bytes, Buffer.of(0)])));
  const bad = Buffer.from(bytes);
  bad.writeUInt32LE(0xffffffff, 6);
  assert.throws(() => unpack(bad));
}
const bad = Buffer.from(small.tiles.bytes);
bad.writeUInt16LE(1, bad.length - 2);
assert.throws(() => unpack(bad), /dictionary/);
const attr = Buffer.from(wide.tiles.bytes);
attr[attr.length - 1] = 8;
assert.throws(() => unpack(attr), /palette/);
assert.throws(() => plan([{...one, looks: Buffer.of(255, 255)}]));
assert.throws(() => plan([{...one, tiles: Buffer.alloc(6120, 8)}]));
assert.throws(() => plan([{...one, tiles: one.tiles.slice(1)}]));
assert.throws(() => plan([]), TypeError);
for (const bad of [[null], [undefined], [[]], [, one]]) {
  assert.throws(() => plan(bad), err => err instanceof TypeError && /expected scene object/.test(err.message));
}
for (const bad of [null, undefined, [], 'bad']) {
  assert.throws(() => summary(bad), err => err instanceof TypeError && /expected a plan result object/.test(err.message));
}
assert.throws(() => summary({...small, tiles: null}), TypeError);
assert.throws(() => summary({...small, looks: []}), TypeError);

// Read the checked-in examples directly. Never regenerate or update them.
const fs = require('node:fs'), path = require('node:path');
const scenes = Array.from({length: 16}, (_, i) => {
  const stem = path.join(__dirname, '..', 'sunset', 'baked', String(i));
  return {tiles: fs.readFileSync(stem + '.tiles'), looks: fs.readFileSync(stem + '.looks')};
});
const sunset = plan(scenes);
verify(scenes, sunset);
console.log(JSON.stringify(summary(sunset)));
