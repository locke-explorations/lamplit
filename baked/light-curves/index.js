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

const { W, H, N } = Glow;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkField(field, index) {
  if (!(Array.isArray(field) || field instanceof Float32Array || field instanceof Float64Array)) {
    throw new TypeError('lamp ' + index + ' field must be an Array, Float32Array or Float64Array');
  }
  if (field.length !== N) {
    throw new RangeError('lamp ' + index + ' field must have length ' + N);
  }
  for (let k = 0; k < N; k++) {
    if (!Number.isFinite(field[k]) || field[k] < 0) {
      throw new RangeError('lamp ' + index + ' field must contain finite nonnegative numbers');
    }
  }
}

const isChannel = v => Number.isFinite(v) && v >= 0 && v <= 255;

function checkPower(value, index) {
  if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
    throw new RangeError('lamp ' + index + ' power must be finite and nonnegative');
  }
}

function lampColor(c, index) {
  if (typeof c === 'string') {
    if (!/^#[0-9a-f]{6}$/i.test(c)) {
      throw new TypeError('lamp ' + index + ' color must be #rrggbb or [r, g, b]');
    }
    return [1, 3, 5].map(i => Scene.linear(parseInt(c.slice(i, i + 2), 16) / 255));
  }
  if (Array.isArray(c) && c.length === 3 && [c[0], c[1], c[2]].every(isChannel)) {
    return c.map(v => Scene.linear(v / 255));
  }
  throw new TypeError('lamp ' + index + ' color must be #rrggbb or [r, g, b]');
}

function lightCurves(config) {
  if (!isPlainObject(config)) {
    throw new TypeError('expected light curve options');
  }
  const {ambient, lamps} = config;
  if (!Array.isArray(ambient) || !ambient.length || !Array.isArray(lamps)) {
    throw new TypeError('expected ambient stops and lamp tracks');
  }
  let prev = -1;
  const stops = Array.from(ambient, stop => {
    if (!isPlainObject(stop)) throw new TypeError('expected an ambient stop');
    const {y, keys} = stop;
    if (!Number.isInteger(y) || y <= prev || y >= H) throw new RangeError('expected increasing screen rows');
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

  // Keep geometry and the list of bulbs fixed. Trace each static lamp once
  // and hoist all time-invariant buffers outside the per-frame closure.
  function render(scene) {
    if (!isPlainObject(scene)) throw new TypeError('expected a scene object');
    if (!(Array.isArray(scene.art) || ArrayBuffer.isView(scene.art)) || scene.art.length !== N * 3) {
      throw new RangeError('expected scene.art with length ' + (N * 3));
    }
    if (!Array.isArray(scene.lamps) || scene.lamps.length !== levels.length) {
      throw new Error('supply exactly one track per lamp in scene order');
    }
    const art = Float32Array.from(scene.art, (v, i) => {
      if (!isChannel(v)) throw new RangeError('expected scene.art channel in [0, 255] at ' + i);
      return Scene.linear(v / 255);
    });
    const haze = scene.haze === undefined ? 0.03 : scene.haze;
    if (!Number.isFinite(haze) || haze < 0) throw new RangeError('scene.haze must be finite and nonnegative');
    const fields = [];
    const tint = [];
    const bulbs = [];
    for (let i = 0; i < scene.lamps.length; i++) {
      const l = scene.lamps[i];
      if (!isPlainObject(l)) throw new TypeError('expected a lamp object at index ' + i);
      if (!Array.isArray(l.spots)) throw new TypeError('lamp ' + i + ' spots must be an Array');
      checkPower(l.power, i);
      for (let k = 0; k < l.spots.length; k++) {
        if (!isPlainObject(l.spots[k])) throw new TypeError('expected a spot object for lamp ' + i);
        checkPower(l.spots[k].power, i);
      }
      const field = l.field === undefined ? Scene.reach(l, scene.walls) : l.field;
      checkField(field, i);
      fields.push(l.field === undefined ? field : field.slice());
      const power = l.power === undefined ? 1 : l.power;
      tint.push(lampColor(l.color, i).map(v => v * power * 8));
      const o = [];
      for (const s of l.spots) {
        if (s.bulb !== false) {
          for (let y = Math.floor(s.y - s.r); y <= s.y + s.r; y++) {
            for (let x = Math.floor(s.x - s.r); x <= s.x + s.r; x++) {
              if (x >= 0 && y >= 0 && x < W && y < H && Math.hypot(x - s.x, y - s.y) <= s.r + 0.2) {
                o.push([y * W + x, s.power === undefined ? 1 : s.power]);
              }
            }
          }
        }
      }
      bulbs.push(o);
    }
    const air = new Float32Array(H * 3);
    const glow = new Float32Array(N);
    return t => {
      const pose = at(t);
      const ambStops = pose.ambient.map(s => [s.y, s.color.map(v => Scene.linear(v / 255))]);
      for (let y = 0; y < H; y++) {
        let i = 0;
        while (i < ambStops.length - 1 && ambStops[i + 1][0] <= y) i++;
        const a = ambStops[i], b = ambStops[Math.min(i + 1, ambStops.length - 1)];
        const f = b[0] > a[0] ? Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))) : 0;
        for (let q = 0; q < 3; q++) air[y * 3 + q] = a[1][q] * (1 - f) + b[1][q] * f;
      }
      glow.fill(0);
      for (let l = 0; l < bulbs.length; l++) {
        const level = pose.levels[l];
        const b = bulbs[l];
        for (let k = 0; k < b.length; k++) {
          const n = b[k][0], p = b[k][1];
          glow[n] = Math.max(glow[n], level * p);
        }
      }
      const o = new Float32Array(N * 3);
      for (let n = 0; n < N; n++) {
        const y = Math.floor(n / W);
        for (let q = 0; q < 3; q++) {
          let v = air[y * 3 + q] + glow[n];
          let h = 0;
          for (let l = 0; l < fields.length; l++) {
            const z = pose.levels[l] * fields[l][n] * tint[l][q];
            v += z;
            h += z;
          }
          o[n * 3 + q] = Math.min(1, Scene.shown(art[n * 3 + q] * Math.min(5, v) + haze * h));
        }
      }
      return o;
    };
  }
  return { at, render };
}

module.exports = { lightCurves };
