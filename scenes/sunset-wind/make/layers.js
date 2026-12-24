// SPDX-License-Identifier: GPL-3.0-only
// Runs the lakeside with the live light through 255 hours and writes what the light part sees: work/layers.bin, 162 KB for each hour:
// the unlit colors (15 bits), which palette every dot came from, the light table, the air's light on every line, and the lit picture.
const fs = require('fs'), path = require('path'), here = f => path.join(__dirname, f);
fs.mkdirSync(here('work'), {recursive: true});
require(here('../../../emulator/core/lightcore.js'))().then(core => {
  const gb = core({light: true}); gb.load(new Uint8Array(fs.readFileSync(here('../../../baked/sunset/lakeside/lake.gbc'))), 1);
  const run = (k, n) => { gb.setKeys(k); for (let i = 0; i < n; i++) gb.frame(); };
  run(0, 70); run(core.LEFT, 20); run(0, 4); run(0, 60);
  const fd = fs.openSync(here('work/layers.bin'), 'w'); let off = -1;
  for (let h = 0; h < 255; h++) {
    // the program's own list of what changes on which line: 44 entries of 5 bytes, found in a saved state by its line counts
    const st = gb.saveState();
    if (off < 0 || st[off + 1] != 4 || st[off + 6] != 8) {
      off = -1;
      for (let p = 0; p < st.length - 220 && off < 0; p++) {
        let ok = true, n = 0;
        for (let e = 0; e < 43 && ok; e++) { n += e < 19 ? 4 : e < 35 ? 2 : 4; ok = st[p + e * 5 + 1] == n; }
        if (ok) off = p;
      }
      if (off < 0) throw 'the list of lines was not found';
    }
    const amb = new Uint8Array(432); let line = 0;
    for (let e = 0; e < 44; e++) { const end = e == 43 ? 144 : st[off + e * 5 + 1]; for (; line < end; line++) for (let q = 0; q < 3; q++) amb[line * 3 + q] = st[off + e * 5 + 2 + q]; }
    fs.writeSync(fd, Buffer.from(gb.pixels().slice().buffer, 0, 46080)); fs.writeSync(fd, Buffer.from(gb.labels()).subarray(0, 23040));
    fs.writeSync(fd, Buffer.from(gb.getTable())); fs.writeSync(fd, Buffer.from(amb)); fs.writeSync(fd, Buffer.from(gb.lit()));
    run(core.DOWN, 1); run(0, 50);
  }
  fs.closeSync(fd); console.log('work/layers.bin: 255 hours');
});
