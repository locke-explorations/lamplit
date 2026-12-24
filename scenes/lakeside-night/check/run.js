// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node run.js rom out.bin what frames "from:to:KEY,.." first every
// what: lit = the lit pictures (160x144x4), labels = the label of every pixel. KEY is RIGHT, LEFT, UP, DOWN, A, B, SELECT, START, or RANDOM: buttons from a fixed list of chance
// LIGHTCORE: path to lightcore.js from the emulator folder. SEED: what the random buttons and the memory at power-on start from
const fs = require('fs'), [rom, out, what, frames, keys, first, every] = process.argv.slice(2);
require(process.env.LIGHTCORE || '../../../emulator/core/lightcore.js')().then(core => {
  const gb = core({light: true, sampleRate: 48000}), seed = +(process.env.SEED || 1); gb.load(new Uint8Array(fs.readFileSync(rom)), seed);
  const script = (keys || '').split(',').filter(Boolean).map(s => { const [a, b, k] = s.split(':'); return [+a, +b, k]; });
  const names = ['RIGHT', 'LEFT', 'UP', 'DOWN', 'A', 'B', 'SELECT', 'START']; let r = seed, held = 0, left = 0, crc = 0;
  const fd = out == '-' ? 0 : fs.openSync(out, 'w'), snd = process.env.WAV ? fs.openSync(process.env.WAV, 'w') : 0;
  for (let i = 0; i < +frames; i++) {
    let k = 0;
    for (const [a, b, c] of script) if (i >= a && i < b) {
      if (c != 'RANDOM') { k |= core[c]; continue; }
      if (!left--) { r = Math.imul(r, 1103515245) + 12345 >>> 0; left = (r >>> 16) % 90; r = Math.imul(r, 1103515245) + 12345 >>> 0; held = (r >>> 16) % 11; }
      if (held < 8) k |= core[names[held]];
    }
    gb.setKeys(k); gb.frame(); const s = gb.sound(); if (snd && i >= +(first || 0)) fs.writeSync(snd, Buffer.from(s.buffer, s.byteOffset, s.byteLength));
    if (i >= +(first || 0) && (i - +(first || 0)) % +(every || 1) == 0) { const p = Buffer.from(what == 'labels' ? gb.labels() : gb.lit()); if (fd) fs.writeSync(fd, p); else crc = require('zlib').crc32 ? require('zlib').crc32(p, crc) : require('crypto').createHash('md5').update(p).update(String(crc)).digest('hex'); }
  }
  if (!fd) console.log(rom, frames, 'pictures, checksum', crc);
});
