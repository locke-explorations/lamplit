// SPDX-License-Identifier: GPL-3.0-only
// build.js: puts the program and the baked day into one 1 MB cartridge. node build.js (needs program/code.gbc, see build.sh)
'use strict';
const fs = require('fs'), path = require('path'), at = f => path.join(__dirname, f), Rom = require('../rom.js');
const code = fs.readFileSync(at('program/code.gbc')); if (code.subarray(0x4000).some(v => v !== 0 && v !== 255)) throw new Error('the program has to fit into bank 0');
const rom = new Uint8Array(0x100000); rom.set(code.subarray(0, 0x4000)); let hour = 0;
for (let g = 0; g < 16; g++) {
  const t = fs.readFileSync(at(`baked/${g}.tiles`)), l = fs.readFileSync(at(`baked/${g}.looks`)), base = (1 + (g >> 1)) * 0x4000 + (g & 1) * 0x2000, half = (g & 1) << 3; rom.set(t.subarray(0, 5760), base);
  for (let r = 0; r < 18; r++) for (let c = 0; c < 32; c++) { const from = c < 20 ? c : c === 20 ? 19 : c === 31 ? 0 : -1; rom[base + 5760 + r * 32 + c] = from < 0 ? half : t[5760 + r * 20 + from] | half | (c >= 20 ? 0x20 : 0); }
  for (let i = 0; i < l.length / 2336; i++, hour++) rom.set(l.subarray(i * 2336, i * 2336 + 2336), (9 + Math.floor(hour / 7)) * 0x4000 + hour % 7 * 2336);
}
Rom.header(rom, 'SUNSET'); fs.writeFileSync(at('sunset.gbc'), rom); console.log('sunset.gbc', rom.length, 'bytes,', hour, 'hours');
