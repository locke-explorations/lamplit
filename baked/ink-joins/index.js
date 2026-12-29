// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const SLOTS = 32;

function palette(words, size) {
  if (!Array.isArray(words) || words.length !== size) throw new TypeError('expected ' + size + ' inks');
  for (let i = 0; i < size; i++) {
    if (!Number.isInteger(words[i]) || words[i] < 0 || words[i] > 32767) {
      throw new RangeError('invalid RGB555 word at ' + i);
    }
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// A slot can refer to another word after a palette upload. A shared word
// stays the same variable wherever it appears, even in another slot.
function resolveBands(bands, frames, width, length, size) {
  if (!Array.isArray(bands) || !bands.length || bands[0]?.y !== 0) throw new Error('first band must start at row 0');
  const rows = [];
  for (let b = 0; b < bands.length; b++) {
    const band = bands[b];
    if (!isPlainObject(band)) throw new TypeError('expected a band object at index ' + b);
    const {y, words} = band;
    if (!Number.isSafeInteger(y) || y < rows.length || y >= length / width) {
      throw new RangeError('expected increasing band rows within the picture');
    }
    if (!Array.isArray(words) || words.length !== SLOTS) throw new TypeError('expected 32 word indices');
    for (const i of words) {
      if (!Number.isInteger(i) || i < 0 || i >= size) throw new RangeError('word index at row ' + y);
    }
    while (rows.length < y) rows.push(rows[rows.length - 1]);
    rows.push(words);
  }
  while (rows.length < length / width) rows.push(rows[rows.length - 1]);
  return frames.map((frame, f) => {
    const resolved = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      const slot = frame[i];
      if (slot >= SLOTS) throw new RangeError('frame ' + f + ', slot ' + slot + ' at ' + i);
      resolved[i] = rows[Math.floor(i / width)][slot];
    }
    return resolved;
  });
}

// Each frame holds resolved background slots, 4 * palette number + pen.
// Track equality only where the artist actually joined the two inks.
function joins(options) {
  if (!isPlainObject(options)) throw new TypeError('expected joins options object');
  let {base, frames, width, transitions, locks = [], corners = false, bands} = options;
  const size = bands === undefined ? SLOTS : base?.length;
  if (!size || size > 256) throw new RangeError('expected 1 to 256 ink words');
  palette(base, size);
  base = base.slice();
  if (!Array.isArray(locks) || typeof corners !== 'boolean') throw new TypeError('invalid options');
  const held = new Set();
  for (const i of locks) {
    if (!Number.isInteger(i) || i < 0 || i >= size || held.has(i)) throw new RangeError('lock index');
    held.add(i);
  }
  if (!Array.isArray(frames) || !frames.length || !Number.isSafeInteger(width) || width < 1) {
    throw new RangeError('expected frames and positive width');
  }
  const length = frames[0]?.length;
  if (!length || length % width) throw new RangeError('expected complete rows');

  for (const [f, frame] of frames.entries()) {
    if (!(frame instanceof Uint8Array) || frame.length !== length) throw new TypeError('bad frame ' + f);
  }
  if (bands !== undefined) frames = resolveBands(bands, frames, width, length, size);

  const usage = Array(size).fill(0), edges = new Map();
  const parent = Array.from({length: size}, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }

  function link(a, b, kind, f, at, target) {
    if (a === b || base[a] !== base[b]) return;
    if (a > b) [a, b] = [b, a];
    const key = a * size + b;
    let edge = edges.get(key);
    if (!edge) {
      edge = {a, b, across: 0, down: 0, corner: 0, time: 0, total: 0, first: {}};
      edges.set(key, edge);
      const x = root(a), y = root(b);
      parent[Math.max(x, y)] = Math.min(x, y);
    }
    edge.total++;
    if (++edge[kind] === 1) edge.first[kind] = [f, at % width, Math.floor(at / width), target];
  }

  for (const [f, p] of frames.entries()) {
    for (let i = 0; i < length; i++) {
      const x = i % width, a = p[i];
      if (a >= size) throw new RangeError('frame ' + f + ', slot ' + a + ' at ' + i);
      usage[a]++;
      if (x) link(p[i - 1], a, 'across', f, i, i - 1);
      if (i < width) continue;
      link(p[i - width], a, 'down', f, i, i - width);
      if (corners && x) link(p[i - width - 1], a, 'corner', f, i, i - width - 1);
      if (corners && x + 1 < width) link(p[i - width + 1], a, 'corner', f, i, i - width + 1);
    }
  }

  if (!Array.isArray(transitions)) throw new TypeError('supply transitions, even if empty');
  const visited = new Set();
  for (const pair of transitions) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new TypeError('expected a frame pair');
    const [f, g] = pair;
    if (f === g || ![f, g].every(i => Number.isInteger(i) && i >= 0 && i < frames.length)) {
      throw new RangeError('invalid frame pair');
    }
    const key = Math.min(f, g) + '-' + Math.max(f, g);
    if (visited.has(key)) throw new Error('duplicate transition');
    visited.add(key);
    for (let i = 0; i < length; i++) link(frames[f][i], frames[g][i], 'time', f, i, g);
  }
  const groups = Array.from({length: size}, () => []);
  for (let i = 0; i < size; i++) groups[root(i)].push(i);
  const classes = groups.filter(g => g.length);

  function inspect(next) {
    palette(next, size);
    const conflicts = [], counts = {across: 0, down: 0, corner: 0, time: 0};
    for (const e of edges.values()) {
      if (next[e.a] === next[e.b]) continue;
      for (const kind of Object.keys(counts)) counts[kind] += e[kind];
      conflicts.push(structuredClone(e));
    }
    const moved = base.flatMap((v, i) => held.has(i) && v !== next[i] ? [i] : []);
    return {ok: !moved.length && !conflicts.length, counts, conflicts, moved};
  }

  function fit(target, weights = usage) {
    palette(target, size);
    if (!Array.isArray(weights) || weights.length !== size) throw new TypeError('expected ' + size + ' weights');
    const next = base.slice();
    for (const group of classes) {
      let total = 0;
      const sum = [0, 0, 0];
      for (const i of group) {
        const w = weights[i];
        if (!Number.isSafeInteger(w) || w < 0 || w >= 2 ** 40) throw new RangeError('weight at ' + i);
        total += w;
        for (let c = 0; c < 3; c++) sum[c] += w * ((target[i] >> (5 * c)) & 31);
      }
      if (!total || group.some(i => held.has(i))) continue;
      // The nearest integer to each weighted mean minimizes squared error.
      // Round ties upward. Even with 256 words, 31.5 * total stays below 2^53.
      const ink = sum.reduce((v, s, c) => v | (Math.floor((s + Math.floor(total / 2)) / total) << (5 * c)), 0);
      for (const i of group) next[i] = ink;
    }
    return next;
  }

  // When other scenes use some of the table, patch only what was seen
  // here or deliberately locked. Leave all other target words alone.
  function corrections(target, weights) {
    const next = fit(target, weights);
    return next.flatMap((color, i) => (usage[i] || held.has(i)) && color !== target[i]
      ? [{word: i, before: target[i], after: color}] : []);
  }

  return {width, height: length / width, classes: structuredClone(classes),
    usage: usage.slice(), edges: structuredClone([...edges.values()]), fit, inspect, corrections};
}

module.exports = { joins };
