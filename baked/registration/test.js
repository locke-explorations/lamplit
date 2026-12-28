// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const Glow = require('../glow.js');
const { checkScroll, overlap, overlapGlow } = require('./index.js');

// Step through both wraps, then skip a tick. A gap cannot establish a one-frame lag.
const scroll = checkScroll([[12, 255, 255], [13, 255, 0], [14, 0, 0], [15, 0, 255], [17, 255, 254]]);
assert.equal(scroll.frames, 5);
assert.equal(scroll.aligned, 2);
assert.deepEqual(scroll.offsets, [
  { tick: 13, actual: 255, expected: 0, dx: 1, matchesPrevious: true },
  { tick: 15, actual: 0, expected: 255, dx: -1, matchesPrevious: true },
  { tick: 17, actual: 255, expected: 254, dx: -1, matchesPrevious: false }
]);
assert.equal(checkScroll([[0, 1, 255]], 2).aligned, 1);
assert.equal(checkScroll([[0, 255, 1]], -2).aligned, 1);
assert.equal(checkScroll([[0, 0, 128]]).offsets[0].dx, -128);
assert.throws(() => checkScroll([]), /samples/);
assert.throws(() => checkScroll([[0, 0, 0], [0, 1, 1]]), /ticks/);
assert.throws(() => checkScroll([[0, 256, 0]]), /byte/);
assert.throws(() => checkScroll([[0, 0, 0]], 0.5), /bias/);

// Unique world colors expose sign errors and comparisons across row boundaries.
const width = 16, height = 3;
function crop(left) {
  return Uint16Array.from({ length: width * height }, (_, i) => left + i % width + 64 * Math.floor(i / width));
}
for (let dx = 1 - width; dx < width; dx++) {
  const a = crop(width), b = crop(width + dx);
  const seen = height * (width - Math.abs(dx));
  assert.deepEqual(overlap(a, b, width, dx), { seen, covered: 0, mismatch: 0, first: null });
  const xB = dx < 0 ? width - 1 : 0, xA = xB + dx;
  b[width + xB] ^= 1;
  const defect = overlap(a, b, width, dx);
  assert.equal(defect.mismatch, 1);
  assert.deepEqual(defect.first, { y: 1, xA, xB, a: a[width + xA], b: b[width + xB] });
  const ma = new Uint8Array(a.length), mb = new Uint8Array(b.length);
  ma[width + xA] = 1;
  mb[width + xB] = 1;
  mb[xB] = 255;
  assert.deepEqual(overlap(a, b, width, dx, ma, mb), { seen: seen - 2, covered: 2, mismatch: 0, first: null });
}

// A single dot uses ink 0. A bad palette update changes only its lighting.
function picture(left) {
  const every = 2, tile = new Uint8Array(360);
  const dots = Uint8Array.from({ length: Glow.N }, (_, i) => 1 + ((i % Glow.W + left) % 3));
  dots[2 * Glow.W + 82 - left] = 0;
  const inks = [31, 31, 31 << 5, 31 << 10];
  const palette = Uint16Array.from({ length: Glow.steps(every) * 16 }, (_, i) => inks[i % 4]);
  return { every, tile, dots, colors: [palette] };
}
const left = Glow.show(picture(0)), next = picture(1), right = Glow.show(next);
const seen = (Glow.W - 1) * Glow.H;
assert.deepEqual(overlapGlow(left, right, 1), { seen, covered: 0, mismatch: 0, first: null });
assert.equal(overlapGlow(right, left, -1).mismatch, 0);
next.colors[0][16] = 0x7fe0;
const changed = Glow.show(next);
assert.deepEqual(overlapGlow(left, changed, 1), {
  seen, covered: 0, mismatch: 1, first: { y: 2, xA: 82, xB: 81, a: 0xff0000, b: 0x00ffff }
});
const mask = new Uint8Array(Glow.N);
mask[2 * Glow.W + 81] = 1;
assert.equal(overlapGlow(changed, left, -1, mask).mismatch, 0);
assert.equal(overlapGlow(left, changed, 1, null, mask).mismatch, 0);

const a = crop(0);
assert.throws(() => overlap(a, a, width, width), /shift/);
assert.throws(() => overlap(a, a, width, 0.5), /shift/);
assert.throws(() => overlap(a, a, 5, 0), /rows/);
assert.throws(() => overlap(a, a, width, 0, new Uint8Array(1)), /mask/);
assert.throws(() => overlap(a, a, width, 0, new Uint8Array(a.length).fill(1)), /no visible/);
assert.throws(() => overlap(left, right, Glow.W, 1), /overlapGlow/);
assert.throws(() => overlapGlow(left, right.subarray(3), 1), /complete/);
console.log('Registration checks passed');
