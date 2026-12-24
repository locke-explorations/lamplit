// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node sprites.js rom frames keys : how full the list of 40 sprites gets, and how many of the 10 a line are used. Reads the console's own list after every picture
const fs = require('fs'), [rom, frames, keys] = process.argv.slice(2);
require(process.env.LIGHTCORE || '../../../emulator/core/lightcore.js')().then(core => {
  const gb = core({light: true}), seed = +(process.env.SEED || 1); gb.load(new Uint8Array(fs.readFileSync(rom)), seed);
  const script = (keys || '').split(',').filter(Boolean).map(s => { const [a, b, k] = s.split(':'); return [+a, +b, k]; });
  const names = ['RIGHT', 'LEFT', 'UP', 'DOWN', 'A', 'B', 'SELECT', 'START']; let r = seed, held = 0, left = 0, full = [0, 0], line = [0, 0, 0], over = 0, places = [], paths = [];
  for (let i = 0; i < +frames; i++) {
    let k = 0;
    for (const [a, b, c] of script) if (i >= a && i < b) {
      if (c != 'RANDOM') { k |= core[c]; continue; }
      if (!left--) { r = Math.imul(r, 1103515245) + 12345 >>> 0; left = (r >>> 16) % 90; r = Math.imul(r, 1103515245) + 12345 >>> 0; held = (r >>> 16) % 11; }
      if (held < 8) k |= core[names[held]];
    }
    gb.setKeys(k); gb.frame(); if (i < 20) continue;
    const m = gb.memory('oam'), s = [], n = new Uint8Array(144); for (let j = 0; j < 40; j++) s.push([...m.slice(j * 4, j * 4 + 4)]);
    const used = s.filter(v => v[0]).length; if (used > full[0]) full = [used, i];
    for (const v of s) for (let y = Math.max(0, v[0] - 16); y < Math.min(144, v[0]); y++) if (v[0]) n[y]++;
    const most = Math.max(...n); if (most > line[0]) line = [most, i, n.indexOf(most)]; if (most > 10) { over++; places.push(i + ':' + n.indexOf(most) + ':' + most); }
    if (process.env.PATH_OF) { const h = s.find(v => v[2] == +process.env.PATH_OF); if (h) paths.push([i, h[1] - 8, h[0] - 16]); }
  }
  console.log('most sprites', full[0], 'at picture', full[1], '| most on a line', line[0], 'at picture', line[1], 'line', line[2], '| pictures with a line over 10:', over, places.length ? process.env.LIST ? places.join(' ') : places[0] + '..' + places[places.length - 1] : '');
  if (paths.length) console.log(paths.map(p => p.join(',')).join(' '));
});
