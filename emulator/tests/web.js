// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The web version against the native one: every picture must have the same colors.
//   ../scenes/test-garden/build/run game.gbc cgb_boot_fast.bin 1 900 > lit.rgb          (add TABLE=... in front for a game without one)
//   node web.js game.gbc lit.rgb [file.table] [lightcore.js]
const fs = require('fs'), path = require('path')
const [rom, film, table, core] = process.argv.slice(2)
require(path.resolve(core || path.join(__dirname, '../core/lightcore.js')))().then(make => {
  const gb = make({light: true}), want = fs.readFileSync(film), size = 160 * 144 * 3
  gb.load(fs.readFileSync(rom), 1)
  if (table) gb.setTable(fs.readFileSync(table))
  let different = 0, first = -1, lit = 0, ms = 0
  const pictures = want.length / size
  for (let n = 0; n < pictures; n++) {
    const start = performance.now()
    gb.frame()
    ms += performance.now() - start
    const got = gb.screen()
    let same = true
    for (let i = 0, j = n * size; i < got.length; i += 4, j += 3) if (got[i] != want[j] || got[i + 1] != want[j + 1] || got[i + 2] != want[j + 2]) { same = false; break }
    if (!same) { different++; if (first < 0) first = n }
    lit += gb.isLit()
  }
  // The light alone must give what the console gives once its light has settled
  const a = gb.relight(), b = make.render(gb.pixels(), gb.labels(), gb.getTable())
  const alone = a.every((v, i) => v == b[i])
  console.log(`${pictures} pictures, ${lit} with the light on, ${different} different${first < 0 ? '' : ' (first: ' + first + ')'}, ${(ms / pictures).toFixed(1)} ms each; the light alone ${alone ? 'gives the same' : 'DIFFERS'}`)
  process.exit(different || !alone || !lit ? 1 : 0)
})
