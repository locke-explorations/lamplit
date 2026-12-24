// build.js: puts the program, the title and the baked day into one 1 MB cartridge. node build.js (needs program/code.gbc, see build.sh)
// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const fs = require('fs'), path = require('path'), at = f => path.join(__dirname, f), Rom = require('../rom.js');
const TITLE = 47, RISE = 48, LOOKS = 50, BANK = 0x4000, title = f => fs.readFileSync(at(`../../scenes/title/baked/sunset.${f}`));
const code = fs.readFileSync(at('program/code.gbc')); if (code.some((v, i) => i >= BANK && !(i >= TITLE * BANK && i < TITLE * BANK + 0x2800) && v !== 0 && v !== 255)) throw new Error('the program has to fit into bank 0, the title into the first 10 KB of bank 47');
const rom = new Uint8Array(0x100000); rom.set(code.subarray(0, BANK)); rom.set(code.subarray(TITLE * BANK, TITLE * BANK + 0x2800), TITLE * BANK); let hour = 0;
for (let g = 0; g < 16; g++) {
  const t = fs.readFileSync(at(`baked/${g}.tiles`)), w = fs.readFileSync(at(`baked/${g}.lake`)), l = fs.readFileSync(at(`baked/${g}.looks`)), base = (1 + (g >> 1)) * 0x4000 + (g & 1) * 0x2000, half = (g & 1) << 3;
  rom.set(t.subarray(0, 1920), base); rom.set(w.subarray(0, 1344), base + 1920); rom.set(t.subarray(1920, 3200), base + 3264); rom.set(t.subarray(4480, 5760), base + 4544); // rows 0 to 5, the lake, rows 6 to 9 and 14 to 17
  const put = (r, c, v) => { rom[base + 0x16C0 + r * 32 + c] = v; }, own = w.subarray(1344), light = own.subarray(84), dark = own.subarray(168);
  for (let r = 0; r < 18; r++) if (r < 10 || r > 13) for (let c = 0; c < 20; c++) put(r, c, t[5760 + r * 20 + c] | half);
  for (let c = 0; c < 21; c++) { put(18, c, own[c] | half | 0x40); put(23, c, own[63 + c] | half | 0x40); }          // upside down above and below the lake
  for (let r = 0; r < 4; r++) for (let c = 0; c < 21; c++) {
    const n = r * 21 + c; put(19 + r, c, own[n] | half); put(24 + r, c, light[n] >> 2); put(28 + r, c, dark[n] >> 2);  // glints and dark dips: one of four plain tiles
    rom[base + 0x1AC0 + r * 32 + c] = 124 + (light[n] & 3); rom[base + 0x1B40 + r * 32 + c] = 124 + (dark[n] & 3);
  }
  for (let i = 0; i < l.length / 2336; i++, hour++) rom.set(l.subarray(i * 2336, i * 2336 + 2336), (9 + Math.floor(hour / 7)) * 0x4000 + hour % 7 * 2336);
}
rom.set(fs.readFileSync(at('baked/live.colors')), 46 * BANK);
rom.set(title('tiles'), TITLE * BANK + 0x2800); const looks = title('looks'); rom.set(looks.subarray(0, 7 * 2336), LOOKS * BANK); rom.set(looks.subarray(7 * 2336), (LOOKS + 1) * BANK);
// after the title the light comes up out of the dark in 12 steps, 4 refreshes each, red first and blue last. The clock runs already, so each step takes the hour it is shown in
const dim = (from, n, share) => { const o = new Uint8Array(n); for (let i = 0; i < n; i += 2) { const v = rom[from + i] | rom[from + i + 1] << 8; let w = 0; for (let k = 0; k < 3; k++) w |= Math.round((v >> 5 * k & 31) * share[k]) << 5 * k; o[i] = w & 255; o[i + 1] = w >> 8; } return o; };
for (let i = 0; i < 12; i++) {
  const h = Math.floor((4 * i + 1) * Math.floor(65536 * 510 / 5376) / 65536), share = [0.8, 1, 1.25].map(p => Math.pow((i + 1) / 13, p));
  rom.set(dim((9 + Math.floor(h / 7)) * BANK + h % 7 * 2336, 2336, share), (RISE + Math.floor(i / 7)) * BANK + i % 7 * 2336); rom.set(dim(46 * BANK + h * 16, 16, share), 46 * BANK + (hour + i) * 16);
}
Rom.header(rom, 'SUNSET'); fs.writeFileSync(at('sunset.gbc'), rom); console.log('sunset.gbc', rom.length, 'bytes,', hour, 'hours');
