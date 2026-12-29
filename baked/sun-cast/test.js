// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const Glow = require('../glow.js');
const Scene = require('../scene.js');
const { sunCast } = require('./index.js');

const drawing = ['...#....', '..###...', '.##.##..', '###.#..#', '..##.##.', '..#.....'];
const camera = { height: 1.8, repeat: 3.4, focal: 96, poses: 16 };
const cast = { left: -0.4, span: 1.25, depth: 1.4, position: 0.65, skew: 0.175, rake: -0.044 };
const shadow = sunCast(drawing, camera, cast);
const soft = sunCast(drawing, camera, { ...cast, penumbra: 0.05 });
const clear = sunCast(['.'], camera, cast);

// Two rows of depth 0.1 leave exactly one empty row in a 0.3 repeat.
const pair = { left: 0, span: 1, depth: 0.2, position: 0 };
const snug = sunCast(['#', '#'], { ...camera, repeat: 0.3 }, pair);
for (const sign of [-1, 1]) {
  assert(Math.abs(snug.blocked(0.5, sign * 0.05) - 1) < 1e-12);
  assert(snug.blocked(0.5, sign * 0.15) < 1e-12);
}
assert.throws(() => sunCast(['#', '#'], { ...camera, repeat: 0.3 - 1e-12 }, pair), /blend crosses period/);

// Independently invert the two shears at every source cell, including repeats.
let centres = 0, points = 0, joins = 0, maxError = 0;
for (const [j, row] of drawing.entries()) for (let i = 0; i < row.length; i++) {
  const v = cast.depth * ((j + 0.5) / drawing.length - 0.5);
  const x = cast.left + v * cast.rake + (i + 0.5) * cast.span / row.length;
  const z = v - (x - cast.left) * cast.skew + cast.position;
  for (const k of [-51, -2, -1, 0, 1, 2, 51]) {
    assert(Math.abs(shadow.blocked(x, z + k * camera.repeat) - Number(row[i] === '#')) < 1e-11);
    centres++;
  }
}

// Same world point through the next and previous camera, including both loop joins.
for (let t = 0; t < camera.poses; t++) for (const dir of [-1, 1]) {
  const next = (t + dir + camera.poses) % camera.poses;
  for (let d = 16.5; d < 72; d++) for (let u = -65.5; u <= 65; u++) {
    const x = u * camera.height / d, z = camera.focal * camera.height / d;
    const d2 = camera.focal * camera.height / (z - dir * camera.repeat / camera.poses);
    const a = soft.sample(u, d, t), b = soft.sample(d2 * x / camera.height, d2, next);
    assert(a >= 0 && a <= 1 && Math.abs(a - b) < 1e-10);
    assert.equal(clear.sample(u, d, t), 0);
    maxError = Math.max(maxError, Math.abs(a - b));
    points++;
    if (Math.abs(next - t) > 1) joins++;
  }
}

const ground = new Uint8Array(Glow.N).fill(1);
ground[132 * Glow.W + 63] = 0;
const field = soft.field(2, { horizon: 72, ground, samples: 4 });
assert(field.slice(0, 72 * Glow.W).every(v => v === 0));
assert.equal(field[132 * Glow.W + 63], 0);
assert(field.every(v => v >= 0 && v <= 1));
const dark = field.findIndex((v, i) => i >= 80 * Glow.W && v > 0 && v < 0.1);
const bright = field.indexOf(1, 80 * Glow.W);
assert(dark >= 0 && bright >= 0);
const scene = Scene.light({
  art: new Uint8Array(3 * Glow.N).fill(160), ambient: '#555577', haze: 0,
  lamps: [{ field, spots: [], color: '#ffe5ac', power: 0.13 }]
});
const pictures = [scene.picture([0]), scene.picture([1])];
assert.equal(pictures[0][3 * dark], pictures[0][3 * bright]);
assert(pictures[1][3 * bright] > pictures[1][3 * dark] + 0.2);
const baked = Glow.bake(pictures, { tries: 1, rounds: 6, touch: 1, seed: 7 });
const rgb = Glow.show(baked, 1);
assert(rgb[3 * bright] > rgb[3 * dark] + 30);
assert.equal(Glow.tiles(baked).length, 6120);
assert.notDeepEqual(Glow.colors(baked, 0), Glow.colors(baked, 1));

for (const rows of [[], [''], ['.', '##'], ['?'], ['#', , '#']]) {
  assert.throws(() => sunCast(rows, camera, cast));
}
assert.throws(() => sunCast(drawing, camera, { ...cast, depth: 4 }));
assert.throws(() => soft.field(0, { horizon: 12, samples: 0 }));
assert.throws(() => soft.field(0, { horizon: 12, ground: ground.slice(1) }));
assert.throws(() => soft.sample(0, 0, 0));
// Regression: extreme tiny d / huge coordinates overflow repeat period safely.
for (const d of [1e-20, 1e-10, 1e-300]) {
  assert.throws(() => soft.sample(0, d, 0), err => err instanceof RangeError && /projection overflow/.test(err.message));
}
for (const z of [1e20, -1e20, NaN, Infinity, -Infinity]) {
  assert.throws(() => shadow.blocked(0, z), err => err instanceof RangeError && /projection overflow/.test(err.message));
}
// Regression: null/non-object guards before destructuring.
for (const bad of [null, undefined, [], 'bad']) {
  assert.throws(() => sunCast(drawing, bad, cast), TypeError);
  assert.throws(() => sunCast(drawing, camera, bad), TypeError);
}
for (const bad of [null, [], 'bad']) {
  assert.throws(() => soft.field(0, bad), TypeError);
}
console.log({ centres, points, joins, maxError, litRed: rgb[3 * bright], shadedRed: rgb[3 * dark] });
