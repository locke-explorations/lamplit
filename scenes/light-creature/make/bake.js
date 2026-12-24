// SPDX-License-Identifier: GPL-3.0-only
// 54 parts of the sky: each gets its own tiles, and colors for every place in it. node bake.js writes ../light/ from work/places.rgb.
// The dots are placed by direct binary search (Analoui and Allebach, 1992), see ../../../baked/glow.js
const fs = require('fs'), os = require('os'), path = require('path'), {fork} = require('child_process'), Glow = require('../../../baked/glow.js');
process.chdir(__dirname); const N = 69120, NI = 25, NJ = 33, OUT = '../light', parts = [];
for (let j = 0; j < NJ; j += 6) for (let i = 0; i < NI; i += 3) parts.push([j, i]);
const placesOf = ([j0, i0]) => { const o = []; for (let j = j0; j < Math.min(NJ, j0 + 6); j++) for (let i = i0; i < Math.min(NI, i0 + 3); i++) o.push(j * NI + i); return o; };
if (process.argv[2] === undefined) {
  let n = 0, left = parts.length; fs.mkdirSync(OUT, {recursive: true});
  const next = () => { if (n < parts.length) fork(__filename, [String(n++)]).on('exit', c => { if (c) process.exit(c); if (--left) next(); else join(); }); };
  const join = () => {
    const all = Buffer.alloc(NI * NJ * 2336);
    parts.forEach((p, k) => { const l = fs.readFileSync(`work/${k}.looks`); placesOf(p).forEach((g, i) => l.copy(all, g * 2336, i * 2336, i * 2336 + 2336)); });
    fs.writeFileSync(`${OUT}/looks.bin`, all); console.log('54 sets of tiles, 825 looks');
  };
  for (let i = 0; i < os.cpus().length; i++) next();
} else {
  const k = +process.argv[2], f = fs.openSync('work/places.rgb', 'r'), ids = placesOf(parts[k]);
  const looks = ids.map(i => { const b = Buffer.alloc(N); fs.readSync(f, b, 0, N, i * N); return Float32Array.from(b, v => v / 255); });
  const on = ids.map((_, i) => i).filter(i => i % 2 === 0 || ids.length < 8).slice(0, 10), b = Glow.bake(looks, {tries: 3, rounds: 140, axes: 9}, on);
  fs.writeFileSync(`${OUT}/${k}.tiles`, Glow.tiles(b)); fs.writeFileSync(`work/${k}.looks`, Buffer.concat(looks.map((_, i) => Buffer.from(Glow.colors(b, i)))));
}
