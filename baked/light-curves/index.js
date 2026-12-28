// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const Scene = require('../scene.js');
const Glow = require('../glow.js');

function time(t) {
  if (!Number.isSafeInteger(t) || t < 0) throw new RangeError('expected a nonnegative integer time');
  return t;
}

// A key specifies the time at which a value is reached. Duplicate values
// make holds. Clamping outside the keys lets lights start at different times.
function track(keys, color) {
  if (!Array.isArray(keys) || !keys.length) throw new TypeError('expected keyframes');
  const values = [];
  for (const pair of keys) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new TypeError('expected a time and value');
    const [t, value] = pair;
    if (time(t) <= (values.at(-1)?.t ?? -1)) throw new Error('times must increase');
    if (color) {
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('expected #rrggbb');
      const rgb = [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
      values.push({t, v: rgb.map(x => Scene.linear(x / 255))});
    } else {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('expected a level in [0, 1]');
      values.push({t, v: [value]});
    }
  }
  return t => {
    const last = values.at(-1);
    let mix = last.v;
    if (t <= values[0].t) mix = values[0].v;
    else if (t < last.t) {
      const i = values.findIndex(p => p.t >= t);
      const a = values[i - 1], b = values[i], f = (t - a.t) / (b.t - a.t);
      mix = b.v.map((x, k) => a.v[k] * (1 - f) + x * f);
    }
    // Scene.light accepts fractional channels. Round once in the bake.
    return color ? mix.map(x => Scene.shown(x) * 255) : mix[0];
  };
}

function lightCurves({ambient, lamps}) {
  if (!Array.isArray(ambient) || !ambient.length || !Array.isArray(lamps)) {
    throw new TypeError('expected ambient stops and lamp tracks');
  }
  let prev = -1;
  const stops = Array.from(ambient, ({y, keys}) => {
    if (!Number.isInteger(y) || y <= prev || y >= Glow.H) throw new RangeError('expected increasing screen rows');
    prev = y;
    return {y, read: track(keys, true)};
  });
  const levels = Array.from(lamps, keys => track(keys, false));
  function at(t) {
    time(t);
    return {
      ambient: stops.map(s => ({y: s.y, color: s.read(t)})),
      levels: levels.map(f => f(t))
    };
  }

  // Keep geometry and the list of bulbs fixed. Trace each static lamp once.
  function render(scene) {
    if (!Array.isArray(scene.lamps) || scene.lamps.length !== levels.length) {
      throw new Error('supply exactly one track per lamp in scene order');
    }
    const lights = scene.lamps.map(l => ({...l, field: l.field || Scene.reach(l, scene.walls)}));
    return t => {
      const pose = at(t);
      return Scene.light({...scene, lamps: lights, ambient: pose.ambient}).picture(pose.levels);
    };
  }
  return { at, render };
}

module.exports = { lightCurves };
