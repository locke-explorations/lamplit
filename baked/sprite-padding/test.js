// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const {move, select, compare, optimize} = require('./padding.js');

// Decode from the source bits outward, without viewport clipping.
function marks(data, top, xflip, yflip) {
  const out = [];
  for (let row = 0; row < 16; row++) for (let bit = 0; bit < 8; bit++) {
    const mask = 1 << bit;
    const pen = Number(!!(data[2 * row] & mask)) + 2 * Number(!!(data[2 * row + 1] & mask));
    if (pen) out.push([xflip ? bit : 7 - bit, top + (yflip ? 15 - row : row), pen]);
  }
  return out;
}

// All 136 nonempty vertical bounds, every shift, both axes and bitplanes.
for (let lo = 0; lo < 16; lo++) for (let hi = lo; hi < 16; hi++) {
  const pair = new Uint8Array(32);
  pair[2 * lo] = 0x83;
  pair[2 * hi + 1] = 0x42;
  const original = pair.slice();
  for (let d = -15; d <= 15; d++) {
    if (lo - d < 0 || hi - d > 15) {
      assert.throws(() => move(pair, d), /clip/);
      assert.throws(() => move(pair, -d, true), /clip/);
      continue;
    }
    const shifted = move(pair, d);
    assert.deepEqual(shifted, move(pair, -d, true));
    assert.deepEqual(move(shifted, -d), original);
    for (const xflip of [false, true]) for (const yflip of [false, true]) {
      const dy = yflip ? -d : d;
      const points = marks(original, 0, xflip, yflip);
      assert.deepEqual(marks(shifted, dy, xflip, yflip), points);
      const {paint} = select([{x: 12, y: 20 + dy, xflip, yflip, data: shifted}]);
      for (const [x, y, pen] of points) assert.equal(paint[160 * (20 + y) + 12 + x], 4 + pen);
    }
  }
  assert.deepEqual(pair, original);
}

const bar = new Uint8Array(32);
bar[0] = 0xff;
const blank = new Uint8Array(32);
const mote = new Uint8Array(32);
mote.set([0x20, 0, 0x70, 0x20, 0x20, 0], 14);
const blink = mote.slice();
blink[14] = 0x50;
const crowd = y => Array.from({length: 9}, (_, i) =>
  ({x: i === 0 ? 8 : i % 2 ? -8 : 160, y, data: i === 0 ? blank : bar}));
const a = [...crowd(30), {x: 22, y: 30, data: mote}, {x: 7, y: 45, data: bar}];
const b = [...crowd(30), {x: 22, y: 30, data: blink, xflip: true, yflip: true},
  {x: 7, y: 15, data: bar, yflip: true}];
const best = optimize([a, b], [mote, blink]);
assert.equal(best.delta, -1);
assert.deepEqual(best.before, {peak: 11, excess: 2, missing: 16});
assert.deepEqual(best.after, {peak: 10, excess: 0, missing: 0});
assert.equal(best.recovered, 16);
assert.equal(best.lost, 0);
assert.equal(a[9].y, 30);
assert.equal(best.frames[0][9].y, 29);
assert.equal(best.frames[1][9].y, 31);
for (const [i, frame] of [a, b].entries()) {
  assert.equal(best.frames[i][9].data, best.pairs[i]);
  assert.equal(compare(frame, best.frames[i]).recovered, 8);
  assert.equal(compare(best.frames[i], frame).lost, 8);
}

// Even a single newly lost pixel vetoes a larger recovery in a different pose.
const one = new Uint8Array(32);
one[1] = 1;
const veto = [...crowd(29), a[9], {x: 8, y: 14, data: one, yflip: true}];
assert.equal(compare(veto, [...crowd(29), best.frames[0][9], veto[10]]).lost, 1);
const unchanged = optimize([a, veto], [mote]);
assert.equal(unchanged.delta, 0);
// A later pass on a subset of poses can still match the original target.
assert.equal(unchanged.frames[0][9], a[9]);
assert.equal(unchanged.pairs[0], mote);
assert.equal(optimize([unchanged.frames[0]], [mote]).recovered, 8);
for (const y of [-16, 144, 239]) {
  const off = [{x: 12, y, data: mote, yflip: y === 239}];
  assert.equal(select(off).peak, 0);
  assert.equal(optimize([a, off], [mote]).delta, 0);
}
const edge = select([{x: -7, y: -15, data: one, yflip: true},
  {x: 159, y: 143, data: one, xflip: true}]);
assert.equal(edge.paint[0], 6);
assert.equal(edge.paint[160 * 144 - 1], 10);

// Overflow can be invisible. Earlier slots win even when their X is larger.
const first = {x: 15, y: 30, data: bar};
const overlap = [first, ...crowd(30), {x: 15, y: 30, data: bar}];
const hidden = select(overlap);
assert.equal(hidden.counts[30], 11);
assert.equal(hidden.excess, 16);
assert.equal(hidden.missing, 0);
assert.deepEqual(hidden.paint, hidden.all);
const second = {x: 14, y: 30, data: bar};
assert.equal(select([first, second]).paint[160 * 30 + 15], 5);
assert.equal(select([first, second]).paint[160 * 30 + 14], 9);
assert.throws(() => compare([first, second], [second, first]), /changed/);
assert.throws(() => compare([first], [{...first, y: 31}]), /changed/);
assert.throws(() => compare([{...first, x: -8}], [{...first, x: -8, data: blank}]), /slot/);
// Regression: a blank pair shifted by |dy| > 15 throws the OAM slot error, not move()'s RangeError.
for (const dy of [16, -16]) {
  assert.throws(
    () => compare([{x: 8, y: 30, data: blank}], [{x: 8, y: 30 + dy, data: blank}]),
    err => !(err instanceof RangeError) && err.message === 'drawing or order changed at OAM slot 0'
  );
}
assert.throws(() => move(bar, 16), /shift/);
assert.throws(() => move(new Uint8Array(31), 0), /32/);
assert.throws(() => select(Array(41).fill(first)), /40/);
for (const bad of [{x: -9}, {x: 248}, {y: -17}, {y: 240}, {xflip: 0}, {yflip: 1}, {y: 1.5}])
  assert.throws(() => select([{...first, ...bad}]), /slot/);
assert.throws(() => optimize([a], [mote.slice()]), /unused/);
assert.throws(() => optimize([a], [blank]), /empty/);
assert.throws(() => optimize([a], [mote, mote]), /distinct/);
console.log('Sprite padding checks passed. Two poses recovered 16 pixels with no losses.');
