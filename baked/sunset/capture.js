// capture.js: step 1, photographs the lakeside with the live light at 255 hours of a day, in the emulator of this repository.
//   node capture.js     writes day.rgb. Four parts at the same time, about 20 seconds with 4 cores
// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const fs = require('fs'), path = require('path'), { fork } = require('child_process'), at = f => path.join(__dirname, f), PARTS = [0, 64, 128, 192, 255];
if (process.argv[2] === undefined) {
  let left = 4;
  for (let i = 0; i < 4; i++) fork(__filename, [String(i)]).on('exit', c => { if (c) process.exit(c); if (--left) return; fs.writeFileSync(at('day.rgb'), Buffer.concat([0, 1, 2, 3].map(k => fs.readFileSync(at(`part${k}.rgb`))))); [0, 1, 2, 3].forEach(k => fs.unlinkSync(at(`part${k}.rgb`))); console.log('day.rgb, 255 pictures'); });
} else (async () => {
  const part = +process.argv[2], from = PARTS[part], to = PARTS[part + 1], core = await require('../../emulator/core/lightcore.js')(), gb = core({ light: true }); gb.load(new Uint8Array(fs.readFileSync(at('lakeside/lake.gbc'))), 1);
  const run = (k, n) => { gb.setKeys(k); for (let i = 0; i < n; i++) gb.frame(); }; run(0, 70); run(core.LEFT, 20); run(0, 4); if (from) run(core.DOWN, from); run(0, 60);
  const f = fs.openSync(at(`part${part}.rgb`), 'w');
  for (let h = from; h < to; h++) { const p = gb.lit(), o = Buffer.alloc(69120); for (let i = 0; i < 23040; i++) for (let q = 0; q < 3; q++) o[i * 3 + q] = p[i * 4 + q]; fs.writeSync(f, o); run(core.DOWN, 1); run(0, 50); }
})();
