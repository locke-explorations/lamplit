// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { joins } = require('./index.js');

// The same paint crosses a tile edge. The last mark uses a disconnected copy.
// One frame swaps to an alias without changing the source drawing.
const base = Array.from({length: 32}, (_, i) => 100 + i);
base[1] = base[5] = base[9] = base[13] = 0x3312;
const a = Uint8Array.of(1, 1, 1, 1, 1, 1, 1, 1, 5, 5, 2, 13);
const b = Uint8Array.of(1, 1, 1, 1, 1, 1, 1, 9, 9, 5, 2, 13);
const m = joins({width: 12, frames: [a, b], base, transitions: [[0, 1]]});
const request = base.slice();
request[1] = 0x1131;
request[5] = 0x1151;
request[9] = 0x1171;
request[13] = 0x3313;
assert.deepEqual(m.inspect(request).counts, {across: 3, down: 0, corner: 0, time: 2});
assert.deepEqual(m.inspect(request).conflicts[0].first.across, [0, 8, 0, 7]);
const fixed = m.fit(request);
assert.equal(fixed[1], fixed[9]);
assert.equal(fixed[1], fixed[5]);
assert.equal(fixed[13], request[13]);
assert(m.inspect(fixed).ok);
const locked = joins({width: 12, frames: [a, b], base, locks: [5], transitions: []});
assert.equal(locked.fit(request)[9], base[5]);
assert.deepEqual(locked.inspect(request).moved, [5]);

let seed = 0x1ce49;
const roll = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 4) % n;
const seq = (n, f) => Array.from({length: n}, (_, i) => f(i));
const channel = (c, k) => (c >>> (k * 5)) & 31;
let requests = 0, choices = 0;

// Reference search. Scan right and down, merge sets by enumeration and
// try every channel value instead of rounding a mean.
function check(input) {
  const {width, frames, base, transitions, corners, locks} = input;
  const height = frames[0].length / width, seen = Array(32).fill(0), edges = [];
  function add(l, r, kind) {
    if (base[l] === base[r] && l !== r) edges.push([l, r, kind]);
  }
  for (const p of frames) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = x + y * width;
      seen[p[i]]++;
      if (x + 1 < width) add(p[i], p[i + 1], 'across');
      if (y + 1 === height) continue;
      add(p[i], p[i + width], 'down');
      if (corners && x) add(p[i], p[i + width - 1], 'corner');
      if (corners && x + 1 < width) add(p[i], p[i + width + 1], 'corner');
    }
  }
  for (const [f, g] of transitions) {
    for (let i = 0; i < width * height; i++) add(frames[g][i], frames[f][i], 'time');
  }
  const groups = seq(32, i => [i]);
  for (const [x, y] of edges) {
    const a = groups.findIndex(g => g.includes(x)), b = groups.findIndex(g => g.includes(y));
    if (a !== b) groups[a].push(...groups.splice(b, 1)[0]);
  }
  for (const g of groups) g.sort((a, b) => a - b);
  groups.sort((a, b) => a[0] - b[0]);
  const model = joins(input);
  assert.deepEqual(model.usage, seen);
  assert.deepEqual(model.classes, groups);
  assert(model.inspect(base).ok);
  model.classes.length = model.edges.length = 0;
  model.usage.fill(22);

  for (let i = 0; i < 4; i++) {
    const words = seq(32, () => roll(32768)), report = model.inspect(words);
    const lost = {across: 0, down: 0, corner: 0, time: 0};
    for (const [a, b, kind] of edges) if (words[a] !== words[b]) lost[kind]++;
    assert.deepEqual(report.counts, lost);
    assert.deepEqual(report.moved, locks.filter(j => words[j] !== base[j]));
    const weights = i ? seq(32, () => roll(50)) : seen;
    const fit = i ? model.fit(words, weights) : model.fit(words);
    assert(model.inspect(fit).ok);
    assert.deepEqual(model.fit(fit, weights), fit);
    for (const g of groups) {
      if (g.some(j => locks.includes(j)) || g.every(j => !weights[j])) {
        for (const j of g) assert.equal(fit[j], base[j]);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const loss = c => g.reduce((v, j) => v + weights[j] * (channel(words[j], k) - c) ** 2, 0);
        const costs = seq(32, loss), best = costs.lastIndexOf(Math.min(...costs));
        for (const j of g) assert.equal(channel(fit[j], k), best);
        choices += 32;
      }
    }
    requests++;
  }
}

for (let i = 0; i < 224; i++) {
  const width = 1 + roll(18), height = 1 + roll(13), n = 1 + roll(9);
  const frames = seq(n, () => Uint8Array.from(seq(width * height, () => roll(32))));
  const colors = seq(32, () => roll(1 + i % 18));
  check({width, frames, base: colors, transitions: i % 3 ? seq(n - 1, j => [j, j + 1]) : [],
    locks: seq(32, j => j).filter(() => !roll(9)), corners: !(i % 2)});
}

const black = Array(32).fill(0);
const basic = {base: black, width: 2, frames: [Uint8Array.of(1, 2)], transitions: []};
for (const overrides of [
  {base: null}, {base: new Array(32)}, {base: [...black.slice(1), 32768]}, {width: 0},
  {width: 3}, {frames: []}, {frames: [[1, 2]]}, {frames: [Uint8Array.of(2, 32)]},
  {corners: 0}, {locks: [3, 3]}, {locks: [-1]}, {locks: [32]}, {locks: '0'},
  {transitions: undefined}, {transitions: [[0, 0]]}, {transitions: [[0, 1]]},
  {transitions: [[0, 1], [1, 0]], frames: [a, b]}
]) assert.throws(() => joins({...basic, ...overrides}));
const pair = joins(basic);
for (const weights of [[], new Array(32), ...[-1, 2 ** 40, 1.5].map(x => [...black.slice(1), x])]) {
  assert.throws(() => pair.fit(black, weights));
  assert.throws(() => pair.inspect(weights));
}
const proposed = black.slice();
proposed[1] = 31;
pair.inspect(proposed).conflicts[0].first.across[1] = 99;
assert.equal(pair.inspect(proposed).conflicts[0].first.across[1], 1);
assert.equal(pair.fit(proposed)[1], 16);
console.log({requests, choices});
