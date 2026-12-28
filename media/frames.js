// frames.js: plays a cartridge in the emulator and writes its pictures as raw RGB, for clips.py. SPDX-License-Identifier: GPL-3.0-only
// node frames.js game.gbc first count step "from:to:KEY,.." [sides]      one picture every <step> refreshes. sides: lit, or plain,lit for the same picture without and with the light
const fs = require('fs')

function writeAll(fd, buf, write = fs.writeSync) {
  for (let off = 0; off < buf.length;) {
    const n = write(fd, buf, off, buf.length - off)
    if (n <= 0) throw new Error('short write')
    off += n
  }
}

module.exports = {writeAll}

if (require.main === module) {
  const [rom, first, count, step, keys, sides] = process.argv.slice(2)
  const firstN = +first, countN = +count, stepN = +step
  require('../emulator/core/lightcore.js')().then(core => {
    const gb = core({light: true}), held = (keys || '').split(',').filter(Boolean).map(k => k.split(':')), size = 160 * 144
    gb.load(new Uint8Array(fs.readFileSync(rom)), 1)
    for (let i = 0; i < firstN + countN * stepN; i++) {
      gb.setKeys(held.reduce((all, [a, b, key]) => i >= +a && i < +b ? all | core[key] : all, 0)); gb.frame()
      if (i < firstN || (i - firstN) % stepN) continue
      for (const side of (sides || 'lit').split(',')) {
        const from = gb[side](), to = Buffer.alloc(size * 3)
        for (let n = 0; n < size; n++) { to[n * 3] = from[n * 4]; to[n * 3 + 1] = from[n * 4 + 1]; to[n * 3 + 2] = from[n * 4 + 2] }
        writeAll(1, to)
      }
    }
  })
}
