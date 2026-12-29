// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const { W, H } = require('../glow.js');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Rows increase away from the camera. A # blocks light at a cell centre.
// The half-cell margins fade to air, including on the far side of a repeat.
function sunCast(rows, camera, placement) {
  const h = rows?.length, w = rows?.[0]?.length;
  if (!Array.isArray(rows) || !h || !w || Array.from(rows).some(row =>
    typeof row !== 'string' || row.length !== w || /[^.#]/.test(row))) {
    throw new TypeError('expected a rectangular drawing of # and .');
  }
  if (!isPlainObject(camera) || !isPlainObject(placement)) {
    throw new TypeError('expected camera and placement objects');
  }
  const mask = rows.slice();
  const { focal, height, repeat, poses } = camera;
  const { left, span, depth, position, skew = 0, rake = 0, penumbra = 0 } = placement;
  if (![focal, height, repeat, poses, span, depth].every(v => Number.isFinite(v) && v > 0)
      || !Number.isSafeInteger(poses) || ![left, position, skew, rake, penumbra].every(Number.isFinite)
      || penumbra < 0) throw new RangeError('invalid projection geometry');
  // Compare fractions of a repeat so roundoff at a one-row gap is scale independent.
  if (depth / repeat > h / (h + 1) + Number.EPSILON) throw new RangeError('blend crosses period');

  function dot(x, y) {
    return mask[y]?.[x] === '#' ? 1 : 0;
  }

  function plane(x, z) {
    // Wrap where both adjacent copies are transparent, even for negative z.
    let v = z + (x - left) * skew - position;
    const periods = (v + depth / 2 + depth / (2 * h)) / repeat;
    if (!Number.isFinite(periods) || Math.abs(periods) > 2 ** 32) {
      throw new RangeError('projection overflow');
    }
    v -= repeat * Math.floor(periods);
    const u = (x - left - v * rake) * w / span - 0.5;
    const t = (v / depth + 0.5) * h - 0.5;
    if (!Number.isFinite(u) || !Number.isFinite(t)) throw new RangeError('projection overflow');
    const i = Math.floor(u), j = Math.floor(t), r = u - i, s = t - j;
    return (1 - s) * ((1 - r) * dot(i, j) + r * dot(i + 1, j)) +
      s * ((1 - r) * dot(i, j + 1) + r * dot(i + 1, j + 1));
  }

  function blocked(x, z) {
    const a = penumbra;
    if (!a) return plane(x, z);
    return 0.5 * plane(x, z) + 0.125 * (plane(x + a, z) + plane(x - a, z)
      + plane(x, z + a) + plane(x, z - a));
  }

  // Continuous screen position relative to the vanishing point.
  function sample(u, d, pose) {
    if (![u, d, pose].every(Number.isFinite) || d <= 0) throw new RangeError('invalid ground point');
    return blocked(u * height / d, focal * height / d + (pose % poses) * repeat / poses);
  }

  // Integrate over a screen pixel. Return incident light for Scene.light.
  function field(pose, options = {}) {
    if (!isPlainObject(options)) throw new TypeError('expected field options object');
    const { horizon, centre = W / 2, samples = 2, ground } = options;
    if (!Number.isFinite(pose) || !Number.isFinite(centre) || !Number.isInteger(horizon)
        || horizon < 0 || horizon > H || !Number.isInteger(samples) || samples < 1 || samples > 16) {
      throw new RangeError('invalid field geometry');
    }
    if (ground !== undefined && (!(ground instanceof Uint8Array) || ground.length !== W * H)) {
      throw new TypeError('ground must have one byte per pixel');
    }
    const out = new Float32Array(W * H);
    for (let y = horizon; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (ground && !ground[p]) continue;
      let sum = 0;
      for (let j = 0; j < samples; j++) for (let i = 0; i < samples; i++) {
        sum += sample(x - centre + (i + 0.5) / samples, y - horizon + (j + 0.5) / samples, pose);
      }
      out[p] = Math.max(0, 1 - sum / (samples * samples));
    }
    return out;
  }
  return { blocked, sample, field };
}

module.exports = { sunCast };
