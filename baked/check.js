// check.js: runs a cartridge in an emulator (SameBoy) and compares every picture with what the maker promised, dot by dot.
//   node check.js folder [refreshes] [buttons]     folder: what make.js wrote. buttons: "80:84:B,300:340:RIGHT" (from:to:which)
// Needs ../emulator/core/lightcore.js of this repository. SPDX-License-Identifier: MIT
'use strict';
const fs = require('fs'), path = require('path'), Glow = require('./glow.js'), core = path.join(__dirname, '../emulator/core/lightcore.js');
if (!fs.existsSync(core)) { console.error('check.js needs the emulator from the same download: emulator/core/lightcore.js, beside this folder'); process.exit(1); }
const create = require(core);
(async () => {
  const dir = process.argv[2] || path.join(__dirname, 'lanterns/out'), refreshes = +process.argv[3] || 700, keys = (process.argv[4] || '80:84:B,200:204:B,300:304:A,340:344:A,400:500:RIGHT,520:524:A,600:604:B').split(',').map(s => s.split(':'));
  const file = e => path.join(dir, fs.readdirSync(dir).find(f => f.endsWith(e))), t = fs.readFileSync(file('.tiles')), l = fs.readFileSync(file('.looks'));
  const P = [2, 4, 8].find(p => l.length % (Glow.steps(p) * 32) === 0 && fs.readFileSync(file('.inc'), 'utf8').includes(`GLOW_P == ${p}`)), size = Glow.steps(P) * 32, looks = [];
  const wet = fs.readdirSync(dir).find(f => f.endsWith('.lake')), lake = wet ? fs.readFileSync(path.join(dir, wet)) : null, from = lake ? 152 - lake[1] : 144, end = lake ? from + lake[0] * 8 : 144, dry = n => n < from * 160 || n >= end * 160; // waves can't be promised
  for (let k = 0; k < l.length / size; k++) {
    const p = new Uint16Array(23040);
    for (let n = 0; n < 23040; n++) { const y = Math.floor(n / 160), x = n % 160, c = (y >> 3) * 20 + (x >> 3), a = t[5760 + c], s = c * 16 + (y & 7) * 2, b = 7 - (x & 7), v = t[s] >> b & 1 | (t[s + 1] >> b & 1) << 1, g = Math.floor(y / P), step = (a >> 2) === (g & 1) ? g + 1 : g, e = k * size + (step * 16 + (a & 3) * 4 + v) * 2; p[n] = l[e] | l[e + 1] << 8; }
    looks.push(p);
  }
  const core = await create(), gb = core({ light: false }); gb.load(new Uint8Array(fs.readFileSync(file('.gbc'))), 1); let worst = 0, wrong = 0, pictures = 0; const seen = new Set();
  for (let i = 0; i < refreshes; i++) {
    let k = 0; for (const [a, b, x] of keys) if (i >= +a && i < +b) k |= core[x]; gb.setKeys(k); gb.frame(); if (i < 30) continue; // the console starts up
    const c = gb.lit(), p = Uint16Array.from({ length: 23040 }, (_, n) => c[n * 4] >> 3 | (c[n * 4 + 1] >> 3) << 5 | (c[n * 4 + 2] >> 3) << 10); let best = 1e9, which = 0; looks.forEach((q, j) => { let d = 0; for (let n = 3; n < 23040; n += 37) if (dry(n) && p[n] !== q[n]) d++; if (d < best) { best = d; which = j; } });
    let d = 0; for (let n = 0; n < 23040; n++) if (dry(n) && p[n] !== looks[which][n]) d++; pictures++; seen.add(which); worst = Math.max(worst, d); if (d > 100) wrong++;
  }
  console.log(`${pictures} pictures, ${seen.size} of ${looks.length} looks seen. At most ${worst} of 23040 dots differ (the walker covers 74).${lake ? ` The lake, lines ${from} to ${end - 1}, isn't compared.` : ''} ${wrong ? wrong + ' WRONG PICTURES' : 'No wrong picture.'}`); process.exit(wrong ? 1 : 0);
})();
