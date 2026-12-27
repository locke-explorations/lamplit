// check.js: runs a cartridge in an emulator (SameBoy) and compares every picture with what the maker promised, dot by dot.
//   node check.js folder [refreshes] [buttons]     folder: what make.js wrote. buttons: "80:84:B,300:340:RIGHT" (from:to:which)
// Needs ../emulator/core/lightcore.js of this repository.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const fs = require('fs'), path = require('path'), Glow = require('./glow.js'), corePath = path.join(__dirname, '../emulator/core/lightcore.js');
const fail = m => { console.error(m); process.exit(1); };
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: node check.js [folder] [refreshes] [buttons]\n  folder: what make.js wrote (default: baked/lanterns/out)\n  buttons: "80:84:B,300:340:RIGHT" (from:to:which)');
  process.exit(0);
}
if (!fs.existsSync(corePath)) fail('check.js needs the emulator from the same download: emulator/core/lightcore.js, beside this folder');
const create = require(corePath);
(async () => {
  const dir = process.argv[2] || path.join(__dirname, 'lanterns/out');
  const refreshes = process.argv[3] === undefined || process.argv[3] === '' ? 700 : +process.argv[3];
  if (!Number.isInteger(refreshes) || refreshes <= 0) fail(`refreshes has to be a positive whole number, not "${process.argv[3]}"`);
  const keys = (process.argv[4] || '80:84:B,200:204:B,300:304:A,340:344:A,400:500:RIGHT,520:524:A,600:604:B').split(',').map(s => s.split(':'));
  if (!fs.existsSync(dir)) fail(`can't find ${dir}`);
  if (!fs.statSync(dir).isDirectory()) fail(`${dir} is not a folder`);
  const entries = fs.readdirSync(dir);
  const file = e => {
    const f = entries.find(n => n.endsWith(e));
    if (!f) fail(`can't find a ${e} file in ${dir}`);
    return path.join(dir, f);
  };
  const tilesPath = file('.tiles'), looksPath = file('.looks'), incPath = file('.inc'), romPath = file('.gbc');
  const t = fs.readFileSync(tilesPath), l = fs.readFileSync(looksPath), inc = fs.readFileSync(incPath, 'utf8'), rom = fs.readFileSync(romPath);
  if (t.length < 6120) fail(`${tilesPath} is too short (${t.length} bytes, expected 6120)`);
  if (rom.length < 0x8000) fail(`${romPath} is too short to be a Game Boy cartridge`);
  const P = [2, 4, 8].find(p => new RegExp(`\\bGLOW_P\\s*==\\s*${p}\\b`).test(inc));
  if (!P) fail(`can't find GLOW_P (2, 4 or 8) in ${incPath}`);
  const size = Glow.steps(P) * 32, looks = [];
  if (!l.length || l.length % size !== 0) fail(`${looksPath} has ${l.length} bytes, which is not a whole number of looks for GLOW_P == ${P}`);
  const wet = entries.find(f => f.endsWith('.lake')), lake = wet ? fs.readFileSync(path.join(dir, wet)) : null;
  if (lake && lake.length < 2) fail(`${path.join(dir, wet)} is too short`);
  const from = lake ? 152 - lake[1] : 144, end = lake ? from + lake[0] * 8 : 144, dry = n => n < from * 160 || n >= end * 160; // waves can't be promised
  for (let k = 0; k < l.length / size; k++) {
    const p = new Uint16Array(23040);
    for (let n = 0; n < 23040; n++) { const y = Math.floor(n / 160), x = n % 160, c = (y >> 3) * 20 + (x >> 3), a = t[5760 + c], s = c * 16 + (y & 7) * 2, b = 7 - (x & 7), v = t[s] >> b & 1 | (t[s + 1] >> b & 1) << 1, g = Math.floor(y / P), step = (a >> 2) === (g & 1) ? g + 1 : g, e = k * size + (step * 16 + (a & 3) * 4 + v) * 2; p[n] = l[e] | l[e + 1] << 8; }
    looks.push(p);
  }
  const core = await create(), gb = core({ light: false });
  let worst = 0, wrong = 0, pictures = 0; const seen = new Set();
  try {
    gb.load(new Uint8Array(rom), 1);
    for (let i = 0; i < refreshes; i++) {
      let k = 0; for (const [a, b, x] of keys) if (i >= +a && i < +b) k |= core[x]; gb.setKeys(k); gb.frame(); if (i < 30) continue; // the console starts up
      const c = gb.lit(), p = Uint16Array.from({ length: 23040 }, (_, n) => c[n * 4] >> 3 | (c[n * 4 + 1] >> 3) << 5 | (c[n * 4 + 2] >> 3) << 10); let best = 1e9, which = 0; looks.forEach((q, j) => { let d = 0; for (let n = 3; n < 23040; n += 37) if (dry(n) && p[n] !== q[n]) d++; if (d < best) { best = d; which = j; } });
      let d = 0; for (let n = 0; n < 23040; n++) if (dry(n) && p[n] !== looks[which][n]) d++; pictures++; seen.add(which); worst = Math.max(worst, d); if (d > 100) wrong++;
    }
  } finally {
    gb.free();
  }
  console.log(`${pictures} pictures, ${seen.size} of ${looks.length} looks seen. At most ${worst} of 23040 dots differ (the walker covers 74).${lake ? ` The lake, lines ${from} to ${end - 1}, isn't compared.` : ''} ${wrong ? wrong + ' WRONG PICTURES' : 'No wrong picture.'}`); process.exit(wrong ? 1 : 0);
})().catch(e => fail(e.message));
