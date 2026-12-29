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

// Haze contributes to every channel, even when no lamps are on.
for (const haze of [NaN, Infinity, -Infinity, -1, '0.1', null]) {
  assert.throws(() => fade.render({art: room.art, lamps: [], haze}), /scene.haze/);
}
const dimLamp = {...bulb, field: new Float32Array(Glow.N).fill(0.015)};
for (const haze of [0, 0.03, 1.25]) {
  const hazy = {...room, lamps: [dimLamp], haze};
  assert.deepEqual(still.render(hazy)(6), Scene.light(hazy).picture([0.5]));
}

for (const t of [-1, 0.5, Infinity]) assert.throws(() => fade.at(t));
for (const bad of [[], [[0, '#fff']], [[0, 'violet']], [[1, '#000000'], [1, '#ffffff']]]) {
  assert.throws(() => lightCurves({ambient: [{y: 0, keys: bad}], lamps: []}));
}
for (const level of [NaN, -1, 2, '0.5']) {
  assert.throws(() => lightCurves({ambient: [{y: 0, keys}], lamps: [[[1, level]]]}));
}
assert.throws(() => lightCurves({ambient: [{y: 4, keys}, {y: 3, keys}], lamps: []}));
assert.throws(() => curves.render(room));

// Regression: null, non-object, and sparse-element guards.
for (const bad of [null, undefined, [], 'bad']) {
  assert.throws(() => lightCurves(bad), TypeError);
  assert.throws(() => curves.render(bad), TypeError);
}
assert.throws(() => lightCurves({ambient: [null], lamps: []}), TypeError);
assert.throws(() => lightCurves({ambient: [, {y: 0, keys}], lamps: []}), TypeError);
assert.throws(() => lightCurves({ambient: [{y: 0, keys}], lamps: [null]}), TypeError);
assert.throws(() => still.render({...room, lamps: [null]}), TypeError);
assert.throws(() => still.render({...room, lamps: []}), Error);
assert.throws(() => still.render({...room, lamps: [{...bulb, spots: null}]}), TypeError);
assert.throws(() => still.render({...room, lamps: [{...bulb, spots: [null]}]}), TypeError);
assert.throws(() => still.render({...room, art: new Uint8Array(10)}), RangeError);

// Regression: validate lamp.field type, length, and finiteness.
for (const badField of [null, false, 123, {}, new Uint8Array(Glow.N), new Float32Array(10), []]) {
  assert.throws(() => still.render({...room, lamps: [{...bulb, field: badField}]}),
    err => err instanceof TypeError || err instanceof RangeError);
}
for (const nonFinite of [NaN, Infinity, -Infinity]) {
  const f = new Float32Array(Glow.N);
  f[123] = nonFinite;
  assert.throws(() => still.render({...room, lamps: [{...bulb, field: f}]}), RangeError);
}
const sparseField = Array(Glow.N).fill(0);
delete sparseField[42];
assert.throws(() => still.render({...room, lamps: [{...bulb, field: sparseField}]}), RangeError);
const badElemField = Array(Glow.N).fill(0);
badElemField[42] = '0.5';
assert.throws(() => still.render({...room, lamps: [{...bulb, field: badElemField}]}), RangeError);

// Array.every skips missing elements. Check all three RGB channels and both power inputs.
const bright = new Float32Array(Glow.N).fill(1.45);
const withLamp = l => still.render({...room, lamps: [{...bulb, field: bright, ...l}]});
for (const color of [[255, , 64], [-1, 0, 0], [0, 0, 256], [NaN, 1, 2]]) {
  assert.throws(() => withLamp({color}), /lamp 0 color/);
}
for (const power of [-1, NaN, Infinity, '1']) {
  assert.throws(() => withLamp({power}), /lamp 0 power/);
  assert.throws(() => withLamp({spots: [{...bulb.spots[0], power}]}), /lamp 0 power/);
}
const negative = bright.slice();
negative[42] = -0.5;
assert.throws(() => withLamp({field: negative}), /nonnegative/);
const brokenArt = Array.from(room.art);
delete brokenArt[5];
assert.throws(() => still.render({...room, art: brokenArt}), /scene.art channel/);
assert.throws(() => withLamp({field: undefined, spots: [{y: 15, r: 1, through: true}]}), /field/);
// Channels may be fractional, and a bright field or power can exceed one.
const strong = {...bulb, color: [0, 100.5, 255], field: bright, power: 2,
  spots: [{...bulb.spots[0], power: 1.5}]};
assert.deepEqual(withLamp(strong)(6), Scene.light({...room, lamps: [strong]}).picture([0.5]));

// Regression: bit-for-bit equivalence with Scene.light().picture() across all frames
// (both field-only cove and bulb-equipped room, plus Array field and mutation safety).
for (let t = 0; t <= 7; t++) {
  const pose = curves.at(t);
  const expected = Scene.light({...scene, ambient: pose.ambient}).picture(pose.levels);
  const actual = render(t);
  assert.deepEqual(new Uint8Array(actual.buffer), new Uint8Array(expected.buffer));
}
const arrayField = Array.from({length: Glow.N}, (_, i) => (i % 7) / 10);
const arrayFieldCopy = arrayField.slice();
const roomWithField = {...room, lamps: [{...bulb, field: arrayField}]};
const renderRoom = still.render(roomWithField);
arrayField.fill(0);
for (const t of [2, 4, 6]) {
  const pose = still.at(t);
  const expected = Scene.light({...room, lamps: [{...bulb, field: arrayFieldCopy}], ambient: pose.ambient}).picture(pose.levels);
  const actual = renderRoom(t);
  assert.deepEqual(new Uint8Array(actual.buffer), new Uint8Array(expected.buffer));
}

// Keep double-precision field samples and take a private copy, as for Array fields.
const precise = Float64Array.from({length: Glow.N}, (_, i) => (i % 43 + 1) / 73);
const preciseRoom = {...room, lamps: [{...bulb, field: precise}]};
const expectedPrecise = Scene.light(preciseRoom).picture([0.5]);
const renderPrecise = still.render(preciseRoom);
precise.fill(0);
assert.deepEqual(renderPrecise(6), expectedPrecise);
precise[0] = NaN;
assert.throws(() => still.render(preciseRoom), /finite/);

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
