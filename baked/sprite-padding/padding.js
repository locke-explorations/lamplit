// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const WIDTH = 160, HEIGHT = 144, LIMIT = 10;

function checkPair(data) {
  if (!(data instanceof Uint8Array) || data.length !== 32)
    throw new TypeError('expected an 8x16 pair of 32 planar bytes');
}

// dy is added to screen Y. Compensate in tile space, including across row 8.
function move(data, dy, yflip = false) {
  checkPair(data);
  if (!Number.isInteger(dy) || Math.abs(dy) > 15 || typeof yflip !== 'boolean')
    throw new RangeError('expected a shift from -15 to 15 and a boolean flip');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const j = i + 2 * (yflip ? dy : -dy);
    if (j >= 0 && j < 32) out[j] = data[i];
    else if (data[i]) throw new RangeError('would clip ink at tile row ' + (i >> 1));
  }
  return out;
}

function validY(y) {
  return Number.isInteger(y) && y >= -16 && y <= 239;
}

// Native CGB OAM priority, transparent backdrop. A pixel identifies both
// the winning OAM slot and the 2-bit pen, independent of the palette.
function select(items) {
  if (!Array.isArray(items) || items.length > 40)
    throw new RangeError('expected up to 40 objects in OAM order');
  const counts = new Uint8Array(HEIGHT);
  const all = new Uint8Array(WIDTH * HEIGHT), paint = new Uint8Array(all.length);
  let excess = 0, missing = 0;
  for (const [i, item] of items.entries()) {
    const {x, y, data, xflip = false, yflip = false} = item || {};
    if (!Number.isInteger(x) || x < -8 || x > 247 || !validY(y) ||
        typeof xflip !== 'boolean' || typeof yflip !== 'boolean')
      throw new TypeError('invalid position or flip at OAM slot ' + i);
    checkPair(data);
    for (let line = Math.max(0, y); line < Math.min(HEIGHT, y + 16); line++) {
      // Selection uses Y alone, even for hidden X or a transparent row.
      const admitted = ++counts[line] <= LIMIT;
      if (!admitted) excess++;
      const row = 2 * (yflip ? 15 - (line - y) : line - y);
      for (let col = Math.max(0, x); col < Math.min(WIDTH, x + 8); col++) {
        const bit = xflip ? col - x : 7 - (col - x);
        const pen = ((data[row] >> bit) & 1) | (((data[row + 1] >> bit) & 1) << 1);
        const k = line * WIDTH + col;
        // A rejected slot cannot have a later admitted slot behind it.
        if (!pen || all[k]) continue;
        all[k] = 4 * (i + 1) + pen;
        if (admitted) paint[k] = all[k];
        else missing++;
      }
    }
  }
  return {counts, all, paint, peak: Math.max(...counts), excess, missing};
}

function difference(a, b) {
  let recovered = 0, lost = 0;
  for (let k = 0; k < a.all.length; k++) {
    if (a.all[k] !== b.all[k])
      throw new Error('unlimited drawing changed at ' + [k % WIDTH, Math.floor(k / WIDTH)]);
    if (a.paint[k] && !b.paint[k]) lost++;
    if (!a.paint[k] && b.paint[k]) recovered++;
  }
  return {recovered, lost};
}

function metrics({peak, excess, missing}) {
  return {peak, excess, missing};
}

function compare(before, after) {
  const a = select(before), b = select(after);
  if (before.length !== after.length) throw new Error('OAM length changed');
  const result = difference(a, b);
  // Inspect even pixels hidden behind another object or outside the viewport.
  for (const [i, p] of before.entries()) {
    const q = after[i];
    if (p.x !== q.x || !!p.xflip !== !!q.xflip || !!p.yflip !== !!q.yflip ||
        Math.abs(q.y - p.y) > 15 ||
        move(p.data, q.y - p.y, p.yflip).some((byte, j) => byte !== q.data[j]))
      throw new Error('drawing or order changed at OAM slot ' + i);
  }
  return {before: metrics(a), after: metrics(b), ...result};
}

// One shared unflipped offset across all poses. A vertically flipped use
// needs the opposite screen-space offset to share the same repacked data.
function optimize(frames, pairs) {
  if (!Array.isArray(frames) || !frames.length || !Array.isArray(pairs) ||
      !pairs.length || new Set(pairs).size !== pairs.length)
    throw new TypeError('expected poses and distinct target pairs');
  const targets = new Set(pairs), seen = new Set();
  let lo = -15, hi = 15;
  for (const pair of pairs) {
    checkPair(pair);
    if (!pair.some(Boolean)) throw new Error('empty target pair');
    for (let i = 0; i < 32; i++) if (pair[i]) {
      lo = Math.max(lo, (i >> 1) - 15);
      hi = Math.min(hi, i >> 1);
    }
  }
  const plans = [];
  for (let delta = lo; delta <= hi; delta++)
    plans.push({delta, tiles: new Map(pairs.map(p => [p, delta === 0 ? p : move(p, delta)])),
      recovered: 0, peak: 0, excess: 0, missing: 0});

  function adjust(frame, plan) {
    return frame.map(p => plan.delta !== 0 && plan.tiles.has(p.data)
      ? {...p, data: plan.tiles.get(p.data), y: p.y + (p.yflip ? -plan.delta : plan.delta)}
      : p);
  }

  const before = {peak: 0, excess: 0, missing: 0};
  for (const frame of frames) {
    const a = select(frame);
    before.peak = Math.max(before.peak, a.peak);
    before.excess += a.excess;
    before.missing += a.missing;
    for (const p of frame) if (targets.has(p.data)) seen.add(p.data);
    for (const plan of plans) {
      if (plan.rejected) continue;
      const next = adjust(frame, plan);
      if (next.some(({y}, i) => !validY(y) ||
          ((frame[i].y === -16 || frame[i].y >= HEIGHT) && y > -16 && y < HEIGHT))) {
        plan.rejected = true;
        continue;
      }
      const b = select(next);
      const {lost, recovered} = difference(a, b);
      if (lost) {
        plan.rejected = true;
        continue;
      }
      plan.recovered += recovered;
      plan.peak = Math.max(plan.peak, b.peak);
      plan.excess += b.excess;
      plan.missing += b.missing;
    }
  }
  if (seen.size !== targets.size) throw new Error('unused target pair reference');
  // Zero is always feasible. Prefer smaller edits on equivalent results.
  const [best] = plans.filter(p => !p.rejected).sort((a, b) =>
    b.recovered - a.recovered || a.excess - b.excess || a.peak - b.peak ||
    Math.abs(a.delta) - Math.abs(b.delta) || a.delta - b.delta);
  return {delta: best.delta, pairs: [...best.tiles.values()], frames: frames.map(f => adjust(f, best)),
    before, after: metrics(best), recovered: best.recovered, lost: 0};
}

module.exports = {move, select, compare, optimize};
