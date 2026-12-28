// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const Glow = require('../glow.js');

// Both scroll bytes must belong to the same displayed frame.
function checkScroll(rows, bias = 0) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('expected scroll samples');
  if (!Number.isSafeInteger(bias)) throw new Error('expected integer scroll bias');
  const offsets = [];
  let lastTick = -1, lastExpected;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3) throw new Error('expected [tick, actual, reference]');
    const [tick, actual, reference] = row;
    if (!Number.isSafeInteger(tick) || tick <= lastTick) throw new Error('expected increasing nonnegative ticks');
    for (const value of [actual, reference]) {
      if (!Number.isInteger(value) || value < 0 || value > 255) throw new Error('invalid scroll byte at tick ' + tick);
    }
    const expected = (reference + (bias & 255)) & 255;
    if (actual !== expected) {
      const dx = ((expected - actual + 128) & 255) - 128;
      const matchesPrevious = tick === lastTick + 1 && actual === lastExpected;
      offsets.push({ tick, actual, expected, dx, matchesPrevious });
    }
    lastTick = tick;
    lastExpected = expected;
  }
  return { frames: rows.length, aligned: rows.length - offsets.length, offsets };
}

// Positive dx moves the camera right. A pixel at x in B was at x + dx in A.
function overlap(a, b, width, dx, maskA = null, maskB = null) {
  if (!Number.isSafeInteger(width) || !Number.isInteger(dx) || Math.abs(dx) >= width) {
    throw new Error('expected a positive width and integer shift smaller than the width');
  }
  for (const frame of [a, b]) {
    if (!(frame instanceof Uint16Array || frame instanceof Uint32Array)) {
      throw new Error('expected packed Uint16Array or Uint32Array pixels (use overlapGlow for RGB bytes)');
    }
  }
  if (!a.length || a.length !== b.length || a.length % width) throw new Error('expected equal, complete rows');
  for (const mask of [maskA, maskB]) {
    if (mask !== null && (!(mask instanceof Uint8Array) || mask.length !== a.length)) {
      throw new Error('expected one mask byte per pixel');
    }
  }

  const start = Math.max(0, -dx), end = Math.min(width, width - dx);
  let seen = 0, covered = 0, mismatch = 0, first = null;
  for (let row = 0; row < a.length; row += width) {
    for (let x = start; x < end; x++) {
      const j = row + x, i = j + dx;
      if (maskA?.[i] || maskB?.[j]) {
        covered++;
        continue;
      }
      seen++;
      if (a[i] !== b[j]) {
        mismatch++;
        if (!first) first = { y: row / width, xA: x + dx, xB: x, a: a[i], b: b[j] };
      }
    }
  }
  if (!seen) throw new Error('no visible pixels in overlap');
  return { seen, covered, mismatch, first };
}

function pack(rgb) {
  if (!(rgb instanceof Uint8Array) || rgb.length !== Glow.N * 3) throw new Error('expected a complete Glow.show() frame');
  const pixels = new Uint32Array(Glow.N);
  for (let i = 0, j = 0; i < pixels.length; i++, j += 3) {
    pixels[i] = (rgb[j] << 16) | (rgb[j + 1] << 8) | rgb[j + 2];
  }
  return pixels;
}

function overlapGlow(a, b, dx, maskA, maskB) {
  return overlap(pack(a), pack(b), Glow.W, dx, maskA, maskB);
}

module.exports = { checkScroll, overlap, overlapGlow };
