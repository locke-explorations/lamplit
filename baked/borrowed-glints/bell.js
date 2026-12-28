// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// A copper bell borrows a ripple on a brook.
const { borrow } = require('./index.js');

function glint(x, y) {
  const tile = new Uint8Array(16);
  tile[2 * y] = 192 >> x;
  tile[2 * y + 1] = 64 >> x;
  return tile;
}

function request() {
  const looks = [
    {key: 'morning', gold: 0x19ff, white: 0x57ff, base: 0x1950},
    {key: 'haze', gold: 0x2e7b, white: 0x5b9f, base: 0x20ee}
  ].map(l => {
    const pens = Array(32).fill(0);
    pens.splice(8, 4, 0x2885, 0x418a, 0x65b0, 0x770e);
    pens.splice(12, 4, l.base, l.gold, 0x0803, l.white);
    return {key: l.key, base: l.base, hot: [l.gold, l.white], pens};
  });
  return {
    mode: 'signed', originalAttr: 0x10, looks, minSpots: 2, maxSpots: 2, maxDelta: 3, maxHandoff: 4,
    paths: [{key: 'west', frames: 4, min: 3}, {key: 'east', frames: 2, min: 2}].map(s => ({
      ...s, light: '.'.repeat(17) + 'xxxx' + '.'.repeat(43), depth: '.'.repeat(64)
    })),
    sources: [{bank: 1, tile: 300, poses: {
      west: [1, 2, 3, 2].map(x => glint(x, 2)),
      east: [3, 2].map(x => glint(x, 2))
    }}]
  };
}

module.exports = { request, glint };
if (require.main === module) console.log(borrow(request()).fits);
