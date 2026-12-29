// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { stitch } = require('./index.js');

function cell(x, y, dots) {
  const data = new Uint8Array(32);
  for (const [u, v, pen] of dots) {
    assert(u >= x && u < x + 8 && v >= y && v < y + 16 && pen >= 1 && pen <= 3);
    const mask = 128 >> (u - x), i = (v - y) * 2;
    assert(!((data[i] | data[i + 1]) & mask));
    if (pen & 1) data[i] |= mask;
    if (pen & 2) data[i + 1] |= mask;
  }
  return {x, y, data};
}

const seq = (n, f) => Array.from({length: n}, (_, i) => f(i));
const looks = seq(4, t => seq(32, n => (t * 777 + n * 27) & 32767));
const options = {from: 6, to: 3, looks, otherTargets: [cell(0, 0, [[1, 1, 2]]).data]};
const body = [0, 8, 16].map(x => cell(x, 2, [[x + 1, 4, 1], [x + 4, 9, 2]]));
const detail = [
  cell(0, 0, [[1, 5, 1], [2, 8, 2]]),
  cell(8, 0, [[8, 6, 3], [11, 7, 2], [15, 8, 1]]),
  cell(16, 0, [[22, 6, 1]])
];
const pose = {body, detail, retire: [1]};
const input = {...options, poses: [pose]};
const snapshot = structuredClone(input);
const packed = stitch(input), out = packed.poses[0];
assert.deepEqual(input, snapshot);
assert.deepEqual(out.detail.map(c => c && c.x), [1, null, 15]);
assert.equal(out.moved, 2);
assert.equal(out.removed, 1);

// Independent planar decoder and scanline selector. Four foreground slots
// and a trailing line of rain expose the difference between a hidden entry
// and a blank, still selected pair. This fixture has no background priority.
function scene(actor, colors, mirror, limit) {
  const cells = actor.body.concat(actor.detail).map((c, i) =>
    c && {...c, pal: i < actor.body.length ? 0 : 1});
  const line = x => ({...cell(x, 2, seq(16, j => [x, j + 2, 1])), pal: 4});
  const entries = [line(30), line(38), line(46), line(54), ...cells, line(62)];
  const canvas = new Int32Array(80 * 40).fill(-1);
  for (let y = 0; y < 40; y++) {
    const picked = entries.filter(c => c && y >= c.y && y - c.y < 16).slice(0, limit);
    for (const c of picked.reverse()) {
      const j = (y - c.y) * 2;
      for (let i = 0; i < 8; i++) {
        const pen = Number(!!(c.data[j] & (1 << i))) + 2 * Number(!!(c.data[j+1] & (1 << i)));
        const x = c.x + 7 - i;
        if (pen) canvas[80 * y + (mirror ? 79 - x : x)] = colors[4 * c.pal + pen];
      }
    }
  }
  return canvas;
}
let restored = 0;
for (let l = 0; l < looks.length; l++) for (const mirror of [false, true]) {
  const all = scene(pose, looks[l], mirror, 40);
  const before = scene(pose, looks[l], mirror, 10);
  assert.deepEqual(scene(out, packed.looks[l], mirror, 40), all);
  assert.deepEqual(scene(out, packed.looks[l], mirror, 10), all);
  const drop = all.filter((v, i) => v !== before[i]).length;
  assert.equal(drop, 14);
  restored += drop;
  const empty = {...out, detail: out.detail.map(c => c || cell(0, 0, []))};
  assert.deepEqual(scene(empty, packed.looks[l], mirror, 10), before);
}

// Try every two-column placement as an independent feasibility oracle.
// Surviving columns retain different vertical anchors. Include points
// covered by both anchors, just one, or neither.
let seed = 18245;
const random = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
let accepts = 0, refusals = 0;
for (let q = 0; q < 640; q++) {
  const heights = [0, 7, 9 + random(14)];
  const spare = [], dots = [[], [[11, 7, 2]], []];
  const taken = new Set(['11,7', '1,4', '4,9', '9,4', '12,9', '17,4', '20,9']);
  for (let n = 1 + random(9); n; n--) {
    const col = random(3), x = col * 8 + random(8), y = heights[col] + random(16);
    if (taken.has([x, y].join())) continue;
    taken.add([x, y].join());
    dots[col].push([x, y, 1]);
    spare.push([x, y]);
  }
  const trial = {body, detail: heights.map((y, i) => cell(i * 8, y, dots[i])), retire: [1]};
  let possible = false;
  for (let a = 0; a <= 16 && !possible; a++) for (let b = 0; b <= 16 && !possible; b++) {
    possible = spare.every(([x, y]) =>
      (x >= a && x < a+8 && y < 16) || (x >= b && x < b+8 && y >= heights[2] && y < heights[2]+16));
  }
  const request = {...options, poses: [trial]};
  if (!possible) {
    assert.throws(() => stitch(request), /does not fit/);
    refusals++;
    continue;
  }
  accepts++;
  const plan = stitch(request);
  const compact = plan.poses[0];
  assert.equal(compact.detail[1], null);
  for (const [i, part] of compact.detail.entries()) if (part) assert.equal(part.y, heights[i]);
  for (const flip of [true, false]) {
    assert.deepEqual(scene(compact, plan.looks[2], flip, 40), scene(trial, looks[2], flip, 40));
  }
}
assert(accepts && refusals);

const busy = cell(0, 0, [[0, 0, 3]]);
assert.throws(() => stitch({...input, otherTargets: [busy.data]}), /in use/);
assert.throws(() => stitch({...input, poses: [pose, {...pose, body: [busy]}]}), /in use/);
const invalid = [
  {otherTargets: undefined}, {otherTargets: [new Uint8Array(31)]},
  {from: 4}, {from: 1}, {to: 32}, {from: -1}, {to: 1.5},
  {looks: []}, {looks: [new Array(32)]}, {looks: [[32768, ...looks[1].slice(1)]]},
  {poses: []}, ...[[], [1, 1], [-1], [3]].map(retire => ({poses: [{...pose, retire}]})),
  {poses: [{...pose, body: [...body, body[1]]}]},
  {poses: [{...pose, body: [{...body[0], xflip: true}]}]},
  {poses: [{...pose, body: [{...body[0], x: 0.5}]}]},
  {poses: [{...pose, detail: Array(7).fill(detail[0])}]}
];
for (const patch of invalid) assert.throws(() => stitch({...input, ...patch}));
for (const bad of [null, undefined, [], 'bad']) {
  assert.throws(() => stitch(bad), err => err instanceof TypeError && /expected stitch options object/.test(err.message));
}
for (const badPoses of [[null], [[]], [, pose]]) {
  assert.throws(() => stitch({...input, poses: badPoses}), err => err instanceof TypeError && /expected a pose object/.test(err.message));
}
for (const badCells of [[null], [[]], [, body[0]]]) {
  assert.throws(() => stitch({...input, poses: [{...pose, body: badCells}]}), err => err instanceof TypeError && /expected a sprite cell object/.test(err.message));
  assert.throws(() => stitch({...input, poses: [{...pose, detail: badCells, retire: [0]}]}), err => err instanceof TypeError && /expected a sprite cell object/.test(err.message));
}
const blank = stitch({...input, poses: [{body, detail: [cell(0, 0, [])], retire: [0]}]});
assert.deepEqual(blank.looks, looks);
console.log({accepts, refusals, restored, invalid: invalid.length});
