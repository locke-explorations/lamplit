// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// Offline only. Work on one actor in local coordinates before mirroring.
// All sampled pairs have the same priority and use pen zero for transparency.
function readPair(data, visit) {
  if (!(data instanceof Uint8Array) || data.length !== 32) throw new TypeError('expected an 8x16 pair');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
    const b = 7 - x;
    const ink = (data[2 * y] >> b & 1) | (data[2 * y + 1] >> b & 1) << 1;
    if (ink) visit(x, y, ink);
  }
}

function put(cell, p, ink) {
  const x = p.x - cell.x, y = p.y - cell.y;
  if (x < 0 || x >= 8 || y < 0 || y >= 16) throw new Error('outside pair');
  cell.data[2 * y] |= (ink & 1) << (7 - x);
  cell.data[2 * y + 1] |= (ink >> 1) << (7 - x);
}

function covers(cell, p) {
  return p.y >= cell.y && p.y < cell.y + 16;
}

// Keep each surviving Y. For the leftmost uncovered dot we need only try
// each available Y once. Sliding the chosen rectangle right to that dot
// cannot lose another uncovered dot. Never extend the actor's outer box.
function cover(dots, available, right) {
  if (!dots.length) return [];
  if (!available.length) return null;
  const first = dots[0];
  const x = Math.min(first.x, right - 7);
  const seen = new Set();
  for (const choice of available) {
    if (!covers(choice, first) || seen.has(choice.y)) continue;
    seen.add(choice.y);
    const cell = {x, y: choice.y, data: new Uint8Array(32)};
    const left = [];
    for (const p of dots) {
      if (p.x < x + 8 && covers(cell, p)) put(cell, p, p.ink);
      else left.push(p);
    }
    const rest = cover(left, available.filter(c => c !== choice), right);
    if (rest) return [[choice.index, cell], ...rest];
  }
  return null;
}

function slot(i) {
  if (!Number.isInteger(i) || i < 1 || i > 31 || !(i & 3)) throw new RangeError('expected an opaque OBJ slot');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stitch(options) {
  if (!isPlainObject(options)) throw new TypeError('expected stitch options object');
  const {from, to, looks, poses, otherTargets} = options;
  slot(from);
  slot(to);
  if ((from >> 2) === (to >> 2)) throw new Error('use two different OBJ palettes');
  if (!Array.isArray(looks) || !looks.length || !Array.isArray(poses) || !poses.length ||
      !Array.isArray(otherTargets)) throw new TypeError('supply looks, poses and otherTargets');
  function spare(x, y, ink) {
    if (ink === (to & 3)) throw new Error('destination pen is in use');
  }
  for (const data of otherTargets) readPair(data, spare);
  const palettes = [];
  for (const colors of looks) {
    if (!Array.isArray(colors) || colors.length !== 32) throw new TypeError('expected 32 OBJ colors per look');
    for (const v of colors) {
      if (!Number.isInteger(v) || v < 0 || v > 32767) throw new RangeError('expected RGB555 colors');
    }
    const next = colors.slice();
    next[to] = colors[from];
    palettes.push(next);
  }

  const results = [];
  for (const [pIndex, pose] of poses.entries()) {
    if (!isPlainObject(pose)) throw new TypeError('expected a pose object at index ' + pIndex);
    const {body, detail, retire} = pose;
    if (![body, detail, retire].every(Array.isArray) || !body.length || !detail.length ||
        body.length + detail.length > 40 || detail.length > 6 || !retire.length) {
      throw new RangeError('supply body, one to six detail pairs and slots to retire');
    }
    const skip = new Set();
    for (const i of retire) {
      if (!Number.isInteger(i) || i < 0 || i >= detail.length || skip.has(i)) throw new RangeError('retire index');
      skip.add(i);
    }
    const occupied = new Set(), accents = [], base = [], available = [];
    let right = -Infinity;
    function sample(cell, isBody) {
      if (!isPlainObject(cell)) throw new TypeError('expected a sprite cell object');
      const {x, y, data} = cell;
      if (![x, y].every(v => Number.isInteger(v) && Math.abs(v) <= 512)) throw new RangeError('actor coordinate');
      if (cell.xflip || cell.yflip) throw new Error('resolve flips before stitching');
      readPair(data, (dx, dy, ink) => {
        const p = {x: x + dx, y: y + dy, ink};
        const key = p.x + ',' + p.y;
        if (occupied.has(key)) throw new Error('overlapping opaque dots');
        occupied.add(key);
        if (isBody) spare(dx, dy, ink);
        else accents.push(p);
      });
    }
    for (const cell of body) {
      sample(cell, true);
      base.push({x: cell.x, y: cell.y, data: Uint8Array.from(cell.data)});
    }
    for (const [index, cell] of detail.entries()) {
      sample(cell, false);
      right = Math.max(right, cell.x + 7);
      if (!skip.has(index)) available.push({index, y: cell.y});
    }
    const remaining = [];
    let moved = 0;
    for (const p of accents) {
      const dst = p.ink === (from & 3) &&
        base.find(c => covers(c, p) && p.x >= c.x && p.x < c.x + 8);
      if (!dst) remaining.push(p);
      else {
        put(dst, p, to & 3);
        moved++;
      }
    }
    remaining.sort((a, b) => a.x - b.x || a.y - b.y);
    const plan = cover(remaining, available, right);
    if (!plan) throw new Error('remaining detail does not fit');
    const out = Array(detail.length).fill(null);
    for (const [index, cell] of plan) out[index] = cell;
    results.push({body: base, detail: out, moved, removed: detail.length - plan.length});
  }
  // A purely geometric fit does not need a palette edit.
  const used = results.some(r => r.moved);
  return {looks: used ? palettes : looks.map(c => c.slice()), poses: results};
}

module.exports = { stitch };
