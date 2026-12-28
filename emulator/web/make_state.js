// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Takes uCity through its menus to its first ready-made city, so the player can open there: node make_state.js ucity.gbc [out.state]
'use strict'
const crypto = require('crypto'), fs = require('fs'), path = require('path')

if (process.argv.length < 3 || process.argv.length > 4) {
  console.error('Usage: node make_state.js ucity.gbc [out.state]')
  process.exit(1)
}
const romPath = process.argv[2]
const outPath = process.argv[3] || path.join(__dirname, 'city.state')
let rom
try {
  rom = fs.readFileSync(romPath)
} catch (err) {
  console.error(`Cannot read ${romPath}: ${err.message}`)
  process.exit(1)
}
if (!rom.length) {
  console.error(`ROM file ${romPath} is empty`)
  process.exit(1)
}

function writeAtomic(target, data) {
  const dir = path.dirname(target)
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`)
  try {
    fs.writeFileSync(tmp, data, { mode: 0o644, flag: 'wx' })
    fs.renameSync(tmp, target)
  } catch (err) {
    try { fs.unlinkSync(tmp) } catch {}
    throw err
  }
}

require('../core/lightcore.js')().then(core => {
  const gb = core()
  let state
  try {
    const run = (keys, pictures) => { gb.setKeys(keys); for (let i = 0; i < pictures; i++) gb.frame(); gb.setKeys(0) }
    gb.load(rom, 1)
    run(0, 200)
    for (const key of [core.START, core.DOWN, core.DOWN, core.A, core.A]) { run(key, 6); run(0, 60) }
    run(0, 120)
    state = gb.saveState()
  } finally {
    gb.free()
  }
  if (!state || !state.length) throw new Error('saveState returned empty data')
  writeAtomic(outPath, state)
}).catch(err => {
  console.error(err && err.message ? err.message : String(err))
  process.exit(1)
})
