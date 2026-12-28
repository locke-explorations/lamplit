// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { borrow, address, decode, rests } = require('./index.js');
const { glint, request } = require('./bell.js');

const example = borrow(request());
assert.equal(example.refused.length, 31);
assert.deepEqual(example.fits, [{
  bank: 1, tile: 300, id: 44, flip: 0, palette: 3, attr: 27,
  maxArea: 2, maxChange: 3, maxHandoff: 4, spots: 24, compared: 768, poses: [3, 2]
}]);

let addresses = 0, trials = 0, pixels = 0, accepted = 0, seed = 9681;
function roll(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % n;
}

for (const mode of ['signed', 'unsigned']) for (let n = -1; n <= 384; n++) {
  const i = mode === 'signed' ? n - 128 : n;
  if (i < 0 || i > 255) assert.throws(() => address(mode, n));
  else {
    const id = address(mode, n);
    assert.equal(mode === 'unsigned' ? id : 256 + (id < 128 ? id : id - 256), n);
    addresses++;
  }
}

// A well-formed input can have no answer. Keep the first reason for each miss.
for (const mutate of [
  r => r.maxHandoff = 3, r => r.allowed = [1, 2, 7], r => r.maxDelta = 2,
  r => { r.minSpots = 3; r.maxSpots = 3; }, r => r.flips = [96], r => r.paths[0].min = 4,
  r => r.paths[1].depth = '1'.repeat(64), r => r.paths[1].light = '.'.repeat(64),
  r => r.sources[0].poses.east[1] = glint(5, 6), r => r.looks[1].pens[13] = 4,
  r => r.looks[1].pens[15] = r.looks[1].base, r => r.sources[0].poses.west[2][12] = 2
]) {
  const r = request();
  mutate(r);
  const result = borrow(r);
  assert.equal(result.fits.length, 0);
  assert(result.refused.every(x => x.reason && x.look && x.path));
}
const tight = request();
tight.maxHandoff = 3;
assert(borrow(tight).refused.some(x => x.reason === 'handoff' && x.jump === 4));
for (const mutate of [
  r => r.maxHandoff = 67, r => r.mode = '', r => r.originalAttr = 257, r => r.flips = [1],
  r => r.allowed = [3, 3], r => r.looks[0].pens.length = 31, r => delete r.looks[1].pens[26],
  r => r.looks[1].pens[19] = 32768, r => r.looks[0].hot = [r.looks[0].base],
  r => r.looks[1].key = 'morning', r => r.paths[1].key = 'west', r => r.sources[0].bank = -1,
  r => r.sources[0].tile = 45, r => r.sources.push(r.sources[0]), r => r.paths[0].light = '!',
  r => r.paths[1].depth = 'R'.repeat(64), r => r.paths[0].frames = 3,
  r => delete r.sources[0].poses.east, r => r.sources[0].poses.west[2] = new Uint8Array(15)
]) {
  const r = request();
  mutate(r);
  assert.throws(() => borrow(r));
}

// Independent rasterizer. Consume the high bits and flip finished rows.
function plane(tile, flip) {
  const out = [];
  for (let y = 0; y < 8; y++) {
    const row = [];
    let low = tile[2 * y], high = tile[2 * y + 1];
    for (let x = 0; x < 8; x++) {
      row.push(Number(low >= 128) + 2 * Number(high >= 128));
      low = low * 2 % 256;
      high = high * 2 % 256;
    }
    if (flip & 32) row.reverse();
    out.push(row);
  }
  if (flip & 64) out.reverse();
  return out.flat();
}

for (let pass = 0; pass < 256; pass++) {
  const frames = Array.from({length: 4}, () => Uint8Array.from({length: 16}, () => roll(256)));
  const mask = Array.from({length: 64}, () => roll(40) ? '.' : String(roll(2))).join('');
  const r = request();
  r.sources[0].poses = {q: frames};
  r.minSpots = 0;
  r.maxSpots = r.maxDelta = 64;
  r.paths = [{key: 'q', depth: mask, light: 'x'.repeat(64), frames: 4, min: 2}];
  const pal = roll(8);
  r.originalAttr = roll(256);
  for (const l of r.looks) {
    l.pens.fill(0);
    l.pens.splice(pal * 4, 4, l.base, l.hot[0], l.hot[1], l.hot[0]);
  }
  const answer = borrow(r);
  assert.equal(answer.fits.length + answer.refused.length, 32);
  for (const flip of [0, 32, 64, 96]) {
    const decoded = frames.map(q => plane(q, flip));
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(decoded[i], decode(frames[i], flip));
      pixels += 64;
    }
    const possible = decoded.every(q => q.every((v, j) =>
      mask[j] === '.' || (v === 0) === (mask[j] === '0')));
    const hits = answer.fits.filter(i => i.flip === flip);
    trials++;
    assert.equal(hits.length, Number(possible));
    if (!possible) continue;
    accepted++;
    const h = hits[0];
    assert.equal(h.palette, pal);
    assert.equal(h.attr, (r.originalAttr & 0x90) + 8 + flip + pal);
    assert.equal(h.maxArea, Math.max(...decoded.map(q => q.filter(Boolean).length)));
    // Pen 1 and pen 3 resolve to the same word in both looks.
    const visible = decoded.map(q => q.map(v => v === 3 ? 1 : v));
    assert.equal(h.maxChange, Math.max(...visible.map((q, j) =>
      q.filter((v, i) => v !== visible[(j + 3) % 4][i]).length)));
  }
}

const sightings = [1, 2, 2, 2, null, 2, 2, 2, 2, 3].map((x, tick) => ({
  visible: x !== null, zone: tick < 7 ? 'canal' : 'bend', tile: x ? glint(x, 2) : null, tick
}));
assert.deepEqual(rests(sightings, 2), [
  {zone: 'canal', visible: 6, movements: 1, longest: 3, from: 1, review: true},
  {zone: 'bend', visible: 3, movements: 1, longest: 2, from: 7, review: false}
]);
assert.throws(() => rests([sightings[0], sightings[0]], 1));
assert.equal(rests([sightings[1], sightings[3]], 1)[0].longest, 1);
for (const bad of [null, undefined, [], 'bad']) {
  assert.throws(() => borrow(bad), err => err instanceof TypeError && /expected borrow options object/.test(err.message));
}
for (const mutate of [
  r => r.paths = [null],
  r => r.looks = [null],
  r => r.sources = [null],
  r => r.sources[0].poses = [],
  r => r.sources[0].poses = 'bad'
]) {
  const r = request();
  mutate(r);
  assert.throws(() => borrow(r), err => err instanceof TypeError || err instanceof RangeError);
}
for (const bad of [[null], [[]], ['bad']]) {
  assert.throws(() => rests(bad, 1), err => err instanceof TypeError && /expected an observation object/.test(err.message));
}
assert.throws(() => rests([, sightings[0]], 1), RangeError);
assert(accepted > 0 && accepted < trials);
console.log({addresses, trials, pixels, accepted});
