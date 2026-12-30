// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// A saved state brings the light back. Runs the shipped core/lightcore.js, so it also notices when that file is older than its source.
//   node emulator/tests/test_saved_state.js
'use strict'
const assert = require('assert'), fs = require('fs'), path = require('path')
const up = path.join(__dirname, '../..'), createLightCore = require(path.join(up, 'emulator/core/lightcore.js'))
const SETTLE = 4 // the light is one or two pictures behind the game and isn't part of the state, so it needs a moment

const same = (a, b, what) => assert(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)), what)

createLightCore().then(core => {
  for (const [name, still] of [['scenes/test-garden/glow.gbc', false], ['kit/example/rgbds/garden.gbc', true]]) {
    const rom = new Uint8Array(fs.readFileSync(path.join(up, name)))
    const a = core({light: true}), b = core({light: true})
    a.load(rom, 1)
    for (let i = 0; i < 200; i++) a.frame()
    assert(a.isLit(), `${name}: not lit before saving`)
    b.load(rom, 2)
    assert(b.loadState(a.saveState()), `${name}: the state wasn't accepted`)
    same(a.getTable(), b.getTable(), `${name}: the light table was lost`)
    for (let i = 0; i < 30; i++) {
      a.frame(); b.frame()
      same(a.pixels(), b.pixels(), `${name}: picture ${i} without light differs`)
      same(a.getTable(), b.getTable(), `${name}: light table ${i} differs`)
      if (i >= SETTLE) assert(b.isLit(), `${name}: the light stayed off after loading`)
      if (still && i >= SETTLE) same(a.screen(), b.screen(), `${name}: lit picture ${i} differs`)
    }
    a.free(); b.free()
    console.log(`${name}: light, table and 30 pictures are back after loading a saved state`)
  }
}).catch(e => { console.error(e.message); process.exit(1) })
