// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The parts of title.py that need the project's own JavaScript.
//   node night.js light        a picture (colors, labels, light table) comes in, the lit picture goes out
//   node night.js bake in out  eleven pictures in a folder become out.tiles and out.looks, and out.png to look at: wanted on the left, what the console shows on the right
//   node night.js take         takes the picture of the lake again: scenes/lakeside-day at dusk, 300 pictures after the start, with Down held until 205
'use strict';
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..'), [what, from, to] = process.argv.slice(2);
if (what === 'light') require(root + '/emulator/core/lightcore.js')().then(core => {
  const b = fs.readFileSync(0), n = 23040; fs.writeSync(1, Buffer.from(core.render(new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 2)), b.subarray(n * 2, n * 3), b.subarray(n * 3))));
});
if (what === 'bake') {
  const Glow = require(root + '/baked/glow.js'), Png = require(root + '/baked/png.js'), pics = Array.from({ length: 11 }, (_, i) => Float32Array.from(Png.read(fs.readFileSync(path.join(from, String(i).padStart(2, '0') + '.png'))).rgb, v => v / 255));
  const mind = Float32Array.from({ length: 23040 }, (_, n) => pics[7][n * 3] + pics[7][n * 3 + 1] + pics[7][n * 3 + 2] > 1.6 ? 0.8 : 0); // letters stay crisp
  const b = Glow.bake(pics, { mind }, [0, 1, 2, 3, 4, 5, 6, 7], () => {}), S = new Uint8Array(1288 * 438 * 3);
  fs.writeFileSync(to + '.tiles', Glow.tiles(b)); fs.writeFileSync(to + '.looks', Buffer.concat(pics.map((_, i) => Buffer.from(Glow.colors(b, i)))));
  pics.forEach((p, i) => [Uint8Array.from(p, v => Math.round(v * 255)), Glow.show(b, i)].forEach((q, r) => { for (let y = 0; y < 144; y++) S.set(q.subarray(y * 480, y * 480 + 480), (((i >> 2) * 146 + y) * 1288 + (i & 3) * 322 + r * 161) * 3); }));
  fs.writeFileSync(to + '.png', Png.write(1288, 438, S));
}
if (what === 'take') require(root + '/emulator/core/lightcore.js')().then(core => {
  const gb = core({ light: true }), save = (f, d) => fs.writeFileSync(path.join(__dirname, 'night/dusk.' + f), d); gb.load(new Uint8Array(fs.readFileSync(root + '/scenes/lakeside-day/lakeside.gbc')), 1);
  for (let i = 0; i <= 300; i++) { gb.setKeys(i >= 60 && i < 205 ? core.DOWN : 0); gb.frame(); }
  save('colors', Buffer.from(gb.pixels().slice().buffer)); save('labels', gb.labels()); save('table', gb.getTable());
});
