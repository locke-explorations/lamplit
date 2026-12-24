// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node late.js measure.gbc frames keys : a build with DEF=-DMEASURE writes the line where each refresh's work ended, and the hour. SEED as in run.js
const fs = require('fs'), [rom, frames, keys] = process.argv.slice(2);
require(process.env.LIGHTCORE || '../../../emulator/core/lightcore.js')().then(core => {
  const gb = core({light: true}), seed = +(process.env.SEED || 1); gb.load(new Uint8Array(fs.readFileSync(rom)), seed);
  const script = (keys || '').split(',').filter(Boolean).map(s => { const [a, b, k] = s.split(':'); return [+a, +b, k]; });
  const names = ['RIGHT', 'LEFT', 'UP', 'DOWN', 'A', 'B', 'SELECT', 'START']; let r = seed, held = 0, left = 0, top = [0, 0, 0], jump = 0, was = -1, marks = [];
  for (let i = 0; i < +frames; i++) {
    let k = 0;
    for (const [a, b, c] of script) if (i >= a && i < b) {
      if (c != 'RANDOM') { k |= core[c]; continue; }
      if (!left--) { r = Math.imul(r, 1103515245) + 12345 >>> 0; left = (r >>> 16) % 90; r = Math.imul(r, 1103515245) + 12345 >>> 0; held = (r >>> 16) % 11; }
      if (held < 8) k |= core[names[held]];
    }
    gb.setKeys(k); gb.frame(); if (i < 10) continue;
    const l = gb.io(0xFF72), h = gb.io(0xFF4A); if (l > top[0]) top = [l, i, h];
    if (was >= 0) jump = Math.max(jump, Math.abs(h - was)); if (h != was && [0, 64, 191, 255].includes(h) && marks.length < 12) marks.push([i, h]); was = h;
  }
  console.log('latest line', top[0], 'of 144, at picture', top[1], 'hour', top[2], '| largest step of the hour', jump, '| moments', JSON.stringify(marks));
});
