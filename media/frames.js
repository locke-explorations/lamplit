// frames.js: plays a cartridge in the emulator and writes its pictures as raw RGB, for clips.py. SPDX-License-Identifier: GPL-3.0-only
// node frames.js game.gbc first count step "from:to:KEY,.." [sides]      one picture every <step> refreshes. sides: lit, or plain,lit for the same picture without and with the light
const fs = require('fs'), [rom, first, count, step, keys, sides] = process.argv.slice(2)
require('../emulator/core/lightcore.js')().then(core => {
  const gb = core({light: true}), held = (keys || '').split(',').filter(Boolean).map(k => k.split(':')), size = 160 * 144
  gb.load(new Uint8Array(fs.readFileSync(rom)), 1)
  for (let i = 0; i < +first + count * step; i++) {
    gb.setKeys(held.reduce((all, [a, b, key]) => i >= +a && i < +b ? all | core[key] : all, 0)); gb.frame()
    if (i < first || (i - first) % step) continue
    for (const side of (sides || 'lit').split(',')) {
      const from = gb[side](), to = Buffer.alloc(size * 3)
      for (let n = 0; n < size; n++) { to[n * 3] = from[n * 4]; to[n * 3 + 1] = from[n * 4 + 1]; to[n * 3 + 2] = from[n * 4 + 2] }
      fs.writeSync(1, to)
    }
  }
})
