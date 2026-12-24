// SPDX-License-Identifier: GPL-3.0-only
// bake-day.js: step 2, 255 lit pictures (day.rgb) become 16 sets of tiles and 255 looks. node bake-day.js, about half a minute with 4 cores
'use strict';
const fs = require('fs'), path = require('path'), { fork } = require('child_process'), Glow = require('../glow.js');
const HOURS = 255, SIZE = 16, GROUPS = Math.ceil(HOURS / SIZE), dir = path.join(__dirname, 'baked');
if (process.argv[2] === undefined) {
  fs.mkdirSync(dir, { recursive: true }); let next = 0; const many = Math.max(1, require('os').cpus().length);
  const go = () => { if (next < GROUPS) fork(__filename, [String(next++)]).on('exit', c => { if (c) process.exit(c); go(); }); }; for (let i = 0; i < many; i++) go();
} else {
  const g = +process.argv[2], f = fs.openSync(path.join(__dirname, 'day.rgb'), 'r'), looks = [];
  for (let h = g * SIZE; h < Math.min(HOURS, g * SIZE + SIZE); h++) { const b = Buffer.alloc(69120); fs.readSync(f, b, 0, 69120, h * 69120); looks.push(Float32Array.from(b, v => v / 255)); }
  const on = [...new Set([0, 1, 2, 3, 4, 5, 6, 7].map(i => Math.round(i * (looks.length - 1) / 7)))], b = Glow.bake(looks, { tries: 6, rounds: 200, axes: 9 }, on);
  fs.writeFileSync(path.join(dir, g + '.tiles'), Glow.tiles(b)); fs.writeFileSync(path.join(dir, g + '.looks'), Buffer.concat(looks.map((_, i) => Buffer.from(Glow.colors(b, i))))); fs.writeFileSync(path.join(dir, g + '.rgb'), Buffer.concat(looks.map((_, i) => Buffer.from(Glow.show(b, i))))); console.log('hours', g * SIZE, 'to', g * SIZE + looks.length - 1);
}
