// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const SIZE = 32;

function palette(words) {
  if (!Array.isArray(words) || words.length !== SIZE) throw new TypeError('expected 32 inks');
  for (let i = 0; i < SIZE; i++) {
    if (!Number.isInteger(words[i]) || words[i] < 0 || words[i] > 32767) {
      throw new RangeError('invalid RGB555 word at ' + i);
    }
  }
}

// Each frame holds resolved background slots, 4 * palette number + pen.
// Track equality only where the artist actually joined the two inks.
function joins({base, frames, width, transitions, locks = [], corners = false}) {
  palette(base);
  base = base.slice();
  if (!Array.isArray(locks) || typeof corners !== 'boolean') throw new TypeError('invalid options');
  const held = new Set();
  for (const i of locks) {
    if (!Number.isInteger(i) || i < 0 || i >= SIZE || held.has(i)) throw new RangeError('lock index');
    held.add(i);
  }
  if (!Array.isArray(frames) || !frames.length || !Number.isSafeInteger(width) || width < 1) {
    throw new RangeError('expected frames and positive width');
  }
  const length = frames[0]?.length;
  if (!length || length % width) throw new RangeError('expected complete rows');

  const usage = Array(SIZE).fill(0), edges = new Map();
  const parent = Array.from({length: SIZE}, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }

  function link(a, b, kind, f, at, target) {
    if (a === b || base[a] !== base[b]) return;
    if (a > b) [a, b] = [b, a];
    const key = a * SIZE + b;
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
    if (!(p instanceof Uint8Array) || p.length !== length) throw new TypeError('bad frame ' + f);
    for (let i = 0; i < length; i++) {
      const x = i % width, a = p[i];
      if (a >= SIZE) throw new RangeError('frame ' + f + ', slot ' + a + ' at ' + i);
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
  const groups = Array.from({length: SIZE}, () => []);
  for (let i = 0; i < SIZE; i++) groups[root(i)].push(i);
  const classes = groups.filter(g => g.length);

  function inspect(next) {
    palette(next);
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
    palette(target);
    if (!Array.isArray(weights) || weights.length !== SIZE) throw new TypeError('expected 32 weights');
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
      // Round halves up. The weight bound keeps each numerator exact.
      const ink = sum.reduce((v, s, c) => v | (Math.floor((2 * s + total) / (2 * total)) << (5 * c)), 0);
      for (const i of group) next[i] = ink;
    }
    return next;
  }

  return {width, height: length / width, classes: structuredClone(classes),
    usage: usage.slice(), edges: structuredClone([...edges.values()]), fit, inspect};
}

module.exports = { joins };
