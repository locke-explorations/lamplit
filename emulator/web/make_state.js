// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Takes uCity through its menus to its first ready-made city, so the player can open there: node make_state.js ucity.gbc
const fs = require('fs'), path = require('path')
require('../core/lightcore.js')().then(core => {
  const gb = core()
  const run = (keys, pictures) => { gb.setKeys(keys); for (let i = 0; i < pictures; i++) gb.frame(); gb.setKeys(0) }
  gb.load(fs.readFileSync(process.argv[2]), 1)
  run(0, 200)
  for (const key of [core.START, core.DOWN, core.DOWN, core.A, core.A]) { run(key, 6); run(0, 60) }
  run(0, 120)
  fs.writeFileSync(path.join(__dirname, 'city.state'), gb.saveState())
})
