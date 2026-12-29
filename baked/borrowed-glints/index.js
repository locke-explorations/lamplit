// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// Reuse a live background animation through another palette, with optional
// priority and color constraints at every destination pixel.
function need(ok, message) {
  if (!ok) throw new RangeError(message);
}

function number(x, lo, hi, name) {
  need(Number.isInteger(x) && x >= lo && x <= hi, name);
  return x;
}

function list(values, name) {
  need(Array.isArray(values) && values.length, name);
  for (let i = 0; i < values.length; i++) need(Object.hasOwn(values, i), name);
  return values;
}

function distinct(values, name) {
  need(new Set(list(values, name)).size === values.length, name);
  return values;
}

function address(mode, tile) {
  need(mode === 'unsigned' || mode === 'signed', 'addressing mode');
  const start = mode === 'signed' ? 128 : 0;
  return number(tile, start, start + 255, 'unreachable tile') & 255;
}

function decode(tile, flip) {
  need([0, 32, 64, 96].includes(flip), 'flip');
  need(tile instanceof Uint8Array && tile.length === 16, 'one 2bpp tile');
  return Array.from({length: 64}, (_, i) => {
    const row = 2 * ((i >> 3) ^ (flip & 64 ? 7 : 0));
    const bit = (i & 7) ^ (flip & 32 ? 0 : 7);
    return ((tile[row] >> bit) & 1) | (((tile[row + 1] >> bit) & 1) << 1);
  });
}

const brightness = c => 2126 * (c & 31) + 7152 * ((c >> 5) & 31) + 722 * (c >> 10);
const rgb = c => number(c, 0, 32767, 'RGB555');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validate(options) {
  if (!isPlainObject(options)) throw new TypeError('expected request object');
  const {paths, looks, sources, originalAttr, allowed, flips, mode, limits} = options;
  if (!isPlainObject(limits)) throw new TypeError('expected limits object');
  number(originalAttr, 0, 255, 'attribute');
  number(limits.maxSpots, 1, 64, 'highlight area');
  number(limits.minSpots, 0, limits.maxSpots, 'minimum area');
  number(limits.maxDelta, 0, 64, 'loop change');
  number(limits.maxHandoff, 0, 64, 'handoff change');
  distinct(allowed, 'palette choices').forEach(v => number(v, 0, 7, 'palette'));
  distinct(flips, 'flip choices').forEach(v => need([0, 32, 64, 96].includes(v), 'flip'));
  for (const [items, name] of [[paths, 'path'], [looks, 'look']]) {
    list(items, name);
    for (const v of items) {
      if (!isPlainObject(v)) throw new TypeError('expected a ' + name + ' object');
      need(typeof v.key === 'string' && v.key.length, name + ' key');
    }
    distinct(items.map(v => v.key), name + ' keys');
  }
  for (const p of paths) {
    number(p.frames, 1, 512, 'path length');
    number(p.min, 1, p.frames, 'minimum visible poses');
    need(typeof p.depth === 'string' && /^[.01]{64}$/.test(p.depth), 'priority mask');
    need(typeof p.light === 'string' && /^[.x]{64}$/.test(p.light), 'light mask');
  }
  for (const l of looks) {
    need(list(l.pens, 'color table').length === 32, 'color table');
    l.pens.forEach(rgb);
    rgb(l.base);
    distinct(l.hot, 'highlights').forEach(c => {
      need(brightness(rgb(c)) > brightness(l.base), 'expected a brighter highlight');
    });
  }
  const taken = new Set();
  for (const s of list(sources, 'sources')) {
    if (!isPlainObject(s)) throw new TypeError('expected a source object');
    number(s.bank, 0, 1, 'bank');
    address(mode, s.tile);
    const key = s.bank * 384 + s.tile;
    need(!taken.has(key), 'duplicate slot');
    taken.add(key);
    need(isPlainObject(s.poses) && Object.keys(s.poses).length === paths.length, 'incomplete stream');
    for (const p of paths) {
      need(Object.hasOwn(s.poses, p.key), 'missing path');
      const poses = list(s.poses[p.key], 'poses');
      need(poses.length === p.frames, 'incomplete stream');
      for (const tile of poses) need(tile instanceof Uint8Array && tile.length === 16, 'truncated pose');
    }
  }
}

function difference(a, b) {
  let count = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) count++;
  return count;
}

// Compare resolved colors. Two different pens can show the same color.
function trial(paths, looks, frames, palette, limits) {
  const poses = paths.map(() => Infinity);
  let maxArea = 0, maxChange = 0, maxHandoff = 0, spots = 0, compared = 0;
  for (const look of looks) {
    const ink = look.pens.slice(palette * 4, palette * 4 + 4);
    const pictures = frames.map(loop => loop.map(p => p.map(j => ink[j])));
    for (const [n, path] of paths.entries()) {
      const seen = new Set(), loop = pictures[n];
      const fail = (reason, frame, pixel = null) => ({reason, path: path.key, look: look.key, frame, pixel});
      for (const [f, picture] of loop.entries()) {
        let lit = 0;
        for (const [i, color] of picture.entries()) {
          const depth = frames[n][f][i] === 0 ? '0' : '1';
          if (path.depth[i] !== '.' && depth !== path.depth[i]) return fail('priority', f, i);
          if (color === look.base) continue;
          if (path.light[i] !== 'x' || !look.hot.includes(color)) return fail('escaped light', f, i);
          if (++lit > limits.maxSpots) return fail('area', f, i);
        }
        if (lit < limits.minSpots) return fail('light went out', f);
        const delta = difference(picture, loop.at(f - 1));
        if (delta > limits.maxDelta) return fail('jump', f);
        seen.add(String.fromCharCode(...picture));
        spots += lit;
        compared += 64;
        maxArea = Math.max(maxArea, lit);
        maxChange = Math.max(maxChange, delta);
      }
      if (seen.size < path.min) return fail('motion lost', 0);
      poses[n] = Math.min(poses[n], seen.size);

      // A camera switch can land anywhere in another loop, even mid-pose.
      for (let k = 0; k < n; k++) for (const [f, a] of loop.entries()) {
        for (const [to, b] of pictures[k].entries()) {
          const jump = difference(a, b);
          if (jump > limits.maxHandoff) {
            return {...fail('handoff', f), other: paths[k].key, to, jump};
          }
          maxHandoff = Math.max(maxHandoff, jump);
        }
      }
    }
  }
  return {maxArea, maxChange, maxHandoff, spots, compared, poses};
}

function borrow(options) {
  if (!isPlainObject(options)) throw new TypeError('expected borrow options object');
  const {mode, originalAttr, looks, paths, sources, flips = [0, 32, 64, 96],
    allowed = [0, 1, 2, 3, 4, 5, 6, 7], minSpots = 0, maxSpots = 6, maxDelta = 8,
    maxHandoff = maxDelta} = options;
  const limits = {minSpots, maxSpots, maxDelta, maxHandoff};
  validate({mode, originalAttr, looks, paths, sources, allowed, flips, limits});
  const fits = [], refused = [];
  for (const source of sources) for (const flip of flips) {
    const {tile, bank} = source;
    const frames = paths.map(p => source.poses[p.key].map(t => decode(t, flip)));
    for (const palette of allowed) {
      const attr = (originalAttr & 0x90) | (bank << 3) | flip | palette;
      const result = trial(paths, looks, frames, palette, limits);
      const row = {bank, tile, id: address(mode, tile), flip, palette, attr, ...result};
      (result.reason ? refused : fits).push(row);
    }
  }
  fits.sort((a, b) => a.maxChange - b.maxChange || a.maxArea - b.maxArea ||
    a.bank - b.bank || a.tile - b.tile || a.palette - b.palette || a.flip - b.flip);
  return {fits, refused};
}

// Inspect observed uploads separately. The original water might stop
// animating once it scrolls out, even while the second use stays visible.
function rests(readings, limit) {
  number(limit, 1, Number.MAX_SAFE_INTEGER, 'limit');
  const zones = new Map();
  let old = null, last = -1;
  for (const [i, reading] of list(readings, 'observations').entries()) {
    if (!isPlainObject(reading)) throw new TypeError('expected an observation object at index ' + i);
    const {tick, visible, tile, zone} = reading;
    number(tick, 0, Number.MAX_SAFE_INTEGER, 'tick');
    need(tick > last && typeof visible === 'boolean', 'tick order or visibility');
    last = tick;
    if (!visible) {
      old = null;
      continue;
    }
    need(typeof zone === 'string' && zone.length, 'zone');
    const mark = decode(tile, 0).join(''), linked = old && old.tick === tick - 1 && zone === old.zone;
    const v = zones.get(zone) || {visible: 0, movements: 0, longest: 0};
    v.visible++;
    if (linked && old.mark !== mark) v.movements++;
    const length = linked && old.mark === mark ? old.length + 1 : 1;
    if (length > v.longest) {
      v.longest = length;
      v.from = tick - length + 1;
    }
    zones.set(zone, v);
    old = {tick, zone, mark, length};
  }
  return Array.from(zones, ([zone, v]) => ({zone, ...v, review: v.longest > limit}));
}

module.exports = { borrow, address, decode, rests };
