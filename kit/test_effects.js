// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Lights that move: effects.c, effects.asm and the light editor must agree on every wave, clock and mark.
// Without a toolchain it compares the tables. With RGBDS or GBDK_HOME it also runs the built code in the emulator.
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_effects.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const KIT = __dirname, text = f => fs.readFileSync(path.join(KIT, f), 'utf8');

const numbers = s => (s.match(/-?\d+/g) || []).map(Number);
const c = numbers(text('gbdk/effects.c').split('waves[5][64] = {')[1].split('};')[0].replace(/\/\/.*/g, ''));
const asm = numbers(text('rgbds/effects.asm').split('LightWaves:')[1].split('POPS')[0].replace(/;.*/g, ''));
assert.equal(c.length, 320); assert.deepEqual(asm, c);
const names = s => [...s.matchAll(/(?:#define|DEF) LIGHT_(\w+)\s+(?:EQU )?(\d)/g)].map(m => m[1] + m[2]);
assert.deepEqual(names(text('gbdk/effects.h')), names(text('rgbds/effects.inc')));
assert.equal(names(text('gbdk/effects.h')).length, 5);
const page = text('editor/editor.src.html');
if (page.includes('const WAVES = [')) {
  const js = numbers(page.split('const WAVES = [')[1].split('/* end of WAVES */')[0]);
  assert.deepEqual(js, c, 'the editor has other waves than the kit');
  console.log('ok  the editor has the same waves');
}
console.log('ok  C and assembly have the same five waves');

function expected(wave, clock, mark) {
  const glow = mark >> 4; if (!glow || wave > 4) return mark;
  const m = mark & 15 | Math.max(0, Math.min(15, glow + c[wave * 64 + (clock >> 2)])) << 4;
  return m == 15 ? 14 : m;
}
/* a small game that works out 6 waves x 64 steps x 21 marks into video memory, with the screen off */
const MARKS = [0, 5, 14, 15, 16, 31, 47, 63, 80, 95, 111, 128, 138, 143, 160, 176, 192, 208, 224, 240, 255];
const want = [];
for (let w = 0; w < 6; w++) for (let t = 0; t < 256; t += 4) for (const m of MARKS) want.push(expected(w, t + w % 4, m));
const mainC = `#include <gb/gb.h>
#include "effects.h"
static const uint8_t marks[${MARKS.length}] = {${MARKS}};
void main(void) {
  uint8_t w, t, m, *out = (uint8_t *)0x8000;
  DISPLAY_OFF;
  for (w = 0; w != 6; w++) {
    t = w & 3;
    do { for (m = 0; m != ${MARKS.length}; m++) *out++ = light_wave(w, t, marks[m]); t += 4; } while (t > 3);
  }
  *(uint8_t *)0x9FFF = 0xA5;
  while (1);
}`;
const mainAsm = `INCLUDE "effects.inc"
SECTION "Header", ROM0[$100]
    nop
    jp Start
    ds $150 - @, 0
Start:
    di
    ld   sp, $E000
.wait
    ldh  a, [$FF44]
    cp   144
    jr   nz, .wait
    xor  a
    ldh  [$FF40], a
    ld   de, $8000
    ld   b, 0
.wave
    ld   a, b
    and  3
.clock
    ld   [$C801], a
    ld   hl, Marks
.mark
    ld   a, [hl+]
    ld   c, a
    ld   a, [$C801]
    call LightWave                 ; must keep b, de and hl
    ld   a, c
    ld   [de], a
    inc  de
    ld   a, l
    cp   LOW(Marks.end)
    jr   nz, .mark
    ld   a, [$C801]
    add  4
    jr   nc, .clock
    inc  b
    ld   a, b
    cp   6
    jr   nz, .wave
    ld   a, $A5
    ld   [$9FFF], a
.stop
    jr   .stop
SECTION "Marks", ROM0
Marks: db ${MARKS}
.end
`;
(async () => {
  const core = await require('../emulator/core/lightcore.js')();
  for (const [kit, tool] of [['gbdk', process.env.GBDK_HOME], ['rgbds', process.env.RGBDS]]) {
    if (tool === undefined) { console.log(`--  ${kit}: skipped, its folder wasn't given`); continue; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effects-'));
    const sh = (f, ...a) => execFileSync(f, a, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
    try {
      if (kit == 'gbdk') {
        fs.writeFileSync(path.join(dir, 'main.c'), mainC);
        for (const f of ['effects.c', 'effects.h']) fs.copyFileSync(path.join(KIT, 'gbdk', f), path.join(dir, f));
        sh(path.join(tool, 'bin/lcc'), '-Wm-yC', '-o', 't.gbc', 'main.c', 'effects.c');
      } else {
        fs.writeFileSync(path.join(dir, 'main.asm'), mainAsm);
        for (const f of ['effects.asm', 'effects.inc']) fs.copyFileSync(path.join(KIT, 'rgbds', f), path.join(dir, f));
        for (const f of ['main', 'effects']) sh(tool + 'rgbasm', '-Wall', '-Werror', '-o', f + '.o', f + '.asm');
        sh(tool + 'rgblink', '-o', 't.gbc', 'main.o', 'effects.o'); sh(tool + 'rgbfix', '-v', '-C', '-p', '0xFF', 't.gbc');
      }
      const gb = core({ light: true }); gb.load(new Uint8Array(fs.readFileSync(path.join(dir, 't.gbc'))));
      for (let i = 0; i < 600; i++) gb.frame();
      const out = gb.memory('vram');
      assert.equal(out[0x1FFF], 0xA5, kit + ' did not finish');
      assert.deepEqual([...out.subarray(0, want.length)], want, kit + ' disagrees');
      console.log(`ok  ${kit}: ${want.length.toLocaleString('en')} marks right`);
    } finally { fs.rmSync(dir, { recursive: true }); }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
