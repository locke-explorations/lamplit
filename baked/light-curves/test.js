// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { lightCurves } = require('./index.js');
const { cove, bakeCove } = require('./cove.js');
const Scene = require('../scene.js');
const Glow = require('../glow.js');

const {scene, curves} = cove();
const original = structuredClone(scene);
const render = curves.render(scene);
assert.deepEqual(curves.at(2).levels, [0.6 + 0.25 * (2/3), 0, 0, 0]);
assert.deepEqual(curves.at(3).levels, [0.85, 0.4, 0, 0]);
assert.deepEqual(curves.at(4).levels, [0.28, 0.7, 0.3, 0]);
assert.deepEqual(curves.at(5).levels, [0, 1, 0.6, 0]);
assert.deepEqual(curves.at(7), curves.at(90));

// A directly specified keyframe should reproduce the existing renderer.
const direct = Scene.light({...scene, ambient: [
  {y: 0, color: '#191b43'}, {y: 45, color: '#4c4a87'}, {y: 61, color: '#778bcc'},
  {y: 94, color: '#414779'}, {y: 143, color: '#242443'}
]}).picture([0, 1, 0.9, 1]);
const late = render(7);
assert(late.every((v, i) => Math.abs(direct[i] - v) < 1e-6));
render(0);
assert.deepEqual(render(7), late);
assert.deepEqual(scene, original);

// Linear-light midpoint, no lamps, and constant levels.
const keys = [[2, '#000000'], [6, '#ffffff']];
const fade = lightCurves({ambient: [{y: 0, keys}], lamps: []});
const mid = fade.at(4).ambient[0].color;
assert(mid.every(c => Math.abs(Scene.linear(c / 255) - 0.5) < 1e-12));
assert.deepEqual(fade.at(0), fade.at(2));
assert.deepEqual(fade.at(7), fade.at(6));
const bulb = {spots: [{x: 24, y: 20, r: 4, through: true}], color: '#fafcda'};
const room = {art: scene.art, lamps: [bulb], ambient: '#ffffff'};
const still = lightCurves({ambient: [{y: 0, keys}], lamps: [[[3, 0.5]]]});
assert.deepEqual(still.render(room)(6), Scene.light(room).picture([0.5]));

for (const t of [-1, 0.5, Infinity]) assert.throws(() => fade.at(t));
for (const bad of [[], [[0, '#fff']], [[0, 'violet']], [[1, '#000000'], [1, '#ffffff']]]) {
  assert.throws(() => lightCurves({ambient: [{y: 0, keys: bad}], lamps: []}));
}
for (const level of [NaN, -1, 2, '0.5']) {
  assert.throws(() => lightCurves({ambient: [{y: 0, keys}], lamps: [[[1, level]]]}));
}
assert.throws(() => lightCurves({ambient: [{y: 4, keys}, {y: 3, keys}], lamps: []}));
assert.throws(() => curves.render(room));

const baked = bakeCove();
assert.equal(baked.colors.length, 8);
assert.equal(Glow.tiles(baked).length, 6120);
const pixel = (i, x, y) => Glow.show(baked, i)[3 * (y * Glow.W + x)];
const sky = [0, 7].map(t => pixel(t, 65, 12));
const pane = [0, 7].map(t => pixel(t, 116, 67));
const reflected = [3, 7].map(t => pixel(t, 120, 106));
assert(sky[1] < sky[0]);
assert(pixel(7, 75, 8) > pixel(7, 76, 8) + 75);
assert(pane[1] > pane[0] + 65);
assert(pane[1] > pixel(7, 118, 69) + 100);
assert(reflected[1] > reflected[0]);
console.log({sky, pane, reflected});
