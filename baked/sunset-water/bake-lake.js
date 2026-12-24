// SPDX-License-Identifier: GPL-3.0-only
// bake-lake.js: paints the lake of the sunset again, for real waves. Needs ../sunset/day.rgb (see ../sunset/capture.js) and
// ../sunset/baked. node bake-lake.js, under a minute with 4 cores. Writes baked/N.lake and baked/N.looks, N = 0 to 15,
// and copies the tiles of the other lines from ../sunset/baked.
'use strict';
const fs = require('fs'), path = require('path'), { fork } = require('child_process'), Lake = require('../lake.js'), HOURS = 255, SIZE = 16, FROM = 80, LINES = 32, from = path.join(__dirname, '../sunset'), to = path.join(__dirname, 'baked');
if (process.argv[2] === undefined) {
  fs.mkdirSync(to, { recursive: true }); let next = 0; const go = () => { if (next * SIZE < HOURS) fork(__filename, [String(next++)]).on('exit', c => { if (c) process.exit(c); go(); }); }; for (let i = 0; i < Math.max(1, require('os').cpus().length); i++) go();
} else {
  const g = +process.argv[2], f = fs.openSync(path.join(from, 'day.rgb'), 'r'), l = fs.readFileSync(path.join(from, `baked/${g}.looks`)), targets = [], looks = [];
  const keep = Uint8Array.from({ length: LINES * 160 }, (_, i) => i % 160 >= 17 && i % 160 < 29 ? 1 : 0); // the trunk close by
  // the moon's path on the water. Height of the moon at every second hour from 156 on, in lines
  const MOON = [86, 84, 82, 80, 78, 76, 75, 73, 72, 71, 69, 68, 67, 65, 64, 63, 61, 60, 59, 57, 56, 55, 53, 52, 51, 49, 48, 47, 45, 44, 44, 43, 43, 42, 42, 42, 41, 41, 40, 40, 40, 39, 39, 39, 38, 38, 37, 37, 37, 36];
  const moonlit = (t, h) => { const y = MOON[(h >> 1) - 78]; return h < 156 ? t : Lake.glitter(t, FROM, LINES, [{ x: 80, y, color: [0.22, 0.32, 0.65], power: 0.1 * Math.min(1, Math.max(0, (88 - y) / 18)) }], 4, keep); };
  for (let h = g * SIZE; h < Math.min(HOURS, g * SIZE + SIZE); h++) { const b = Buffer.alloc(69120); fs.readSync(f, b, 0, 69120, h * 69120); targets.push(moonlit(Lake.mirror(b, FROM, LINES, keep), h)); looks.push(Uint16Array.from({ length: 73 * 16 }, (_, i) => l.readUInt16LE((h - g * SIZE) * 2336 + i * 2))); }
  const b = Lake.bake(targets, looks, { from: FROM, lines: LINES }), out = Buffer.alloc(l.length); b.looks.forEach((c, k) => c.forEach((v, i) => out.writeUInt16LE(v, k * 2336 + i * 2)));
  fs.writeFileSync(path.join(to, g + '.lake'), Buffer.concat([Lake.tiles(b), b.tile, b.light, b.dark].map(v => Buffer.from(v)))); fs.writeFileSync(path.join(to, g + '.looks'), out); fs.copyFileSync(path.join(from, `baked/${g}.tiles`), path.join(to, g + '.tiles')); console.log(`hours ${g * SIZE} to ${g * SIZE + targets.length - 1}, blurred error over all shifts ${b.error.toFixed(2)} of 255`);
}
