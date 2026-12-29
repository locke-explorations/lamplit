// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Build the garden example with an evening in it, for both toolkits, and compare it with the light editor's preview.
// It runs in the emulator with the light part. Nothing here touches a console. Tested with RGBDS 1.0.4 and GBDK 4.5.0.
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_evening.js [part of a test name]
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const run = require('node:util').promisify(require('node:child_process').execFile);

const KIT = __dirname, W = 160, H = 144, HOURS = [6, 13, 20, 31];
const RGBDS = process.env.RGBDS || '', LCC = path.join(process.env.GBDK_HOME || path.join(KIT, '../../gbdk'), 'bin/lcc');
const text = f => fs.readFileSync(path.join(KIT, f), 'utf8');
const swap = (s, from, to) => { assert.equal(s.split(from).length, 2, 'expected exactly one: ' + from); return s.replace(from, () => to); };

/* ---- the editor's own evening code, with a stand-in for the few controls it reads */
const page = text('editor/editor.src.html');
const evening = page.slice(page.indexOf('const EVENING = ['), page.indexOf('function eveningPanel()'));
let core;
function editor(kit, style, hour = 0) {
  const controls = { hour: { value: String(hour) }, horizon: { value: '80' }, evening: { querySelector: () => ({ value: style }) } };
  return vm.runInNewContext(`(() => {${evening}; return { eveningPicture, eveningText, eveningLight } })()`,
    { $: id => controls[id], kit: () => kit, label: () => 'garden', W, H, core, Uint8ClampedArray, Math, Array });
}

/* ---- building, a few at a time */
let free = 4;
const queue = [];
async function slot(work) {
  if (free) free--; else await new Promise(go => queue.push(go));
  try { return await work(); } finally { if (queue.length) queue.shift()(); else free++; }
}
const build = (kit, source, style, file) => slot(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evening-'));
  try {
    const put = (name, s) => fs.writeFileSync(path.join(dir, name), s);
    if (kit == 'gbdk') {
      for (const f of ['light.c', 'light.h', 'evening.h', 'evening.c', 'evening_sky.c']) put(f, text('gbdk/' + f));
      for (const f of fs.readdirSync(path.join(KIT, 'example/art'))) fs.mkdirSync(path.join(dir, 'art'), { recursive: true }), fs.copyFileSync(path.join(KIT, 'example/art', f), path.join(dir, 'art', f));
      put('garden_light.h', text('example/gbdk/garden_light.h'));
      put('garden_evening.h', editor(kit, style).eveningText());
      put('main.c', source.replaceAll('"../art/', '"art/'));
      await run(LCC, ['-Wm-yC', '-Wm-ynGARDEN', '-o', 'garden.gbc', 'main.c', 'light.c', ...file ? [file] : []], { cwd: dir });
    } else {
      put('main.asm', source);
      put('garden_evening.inc', editor(kit, style).eveningText());
      const from = ['.', ...['rgbds', 'example/art', 'example/rgbds'].map(f => path.join(KIT, f))].flatMap(f => ['-I', f]);
      for (const [o, f] of [['main.o', 'main.asm'], ['light.o', path.join(KIT, 'rgbds/light.asm')], ['evening.o', path.join(KIT, 'rgbds/evening.asm')]])
        await run(RGBDS + 'rgbasm', ['-Wall', '-Werror', ...from, '-o', o, f], { cwd: dir });
      await run(RGBDS + 'rgblink', ['-o', 'garden.gbc', 'main.o', 'light.o', 'evening.o'], { cwd: dir });
      await run(RGBDS + 'rgbfix', ['-v', '-C', '-p', '0xFF', 'garden.gbc'], { cwd: dir });
    }
    return fs.readFileSync(path.join(dir, 'garden.gbc'));
  } finally { fs.rmSync(dir, { recursive: true }); }
});

/* ---- the garden with the lines the editor gives you. clock: the hour moves on by itself. still: nothing moves */
const STAT = 'SECTION "STAT handler", ROM0[$48]\n    jp EveningLine\n';
const garden = {
  gbdk({ hour = 0, clock, still, stop }) {
    let s = text('example/gbdk/main.c');
    s = swap(s, '#include "garden_light.h"', '#include "evening.h"\n#include "garden_evening.h"\n#include "garden_light.h"\nstatic uint8_t tick, left = 100, hour = ' + hour + ';');
    s = swap(s, '    set_palettes();\n\n    SPRITES', '    set_palettes();\n    evening_start(garden_evening, hour);\n\n    SPRITES');
    s = swap(s, 'if (clock & 1) fade();', 'evening_frame();'
      + (clock ? ' if (!(++tick & 31) && hour != 31) evening_hour(++hour);' : '') + (stop ? ' if (!--left) evening_stop();' : ''));
    return still ? swap(s, '        clock++;\n', '') : s;
  },
  rgbds({ hour = 0, clock, still, stop, sky }) {
    let s = text('example/rgbds/main.asm');
    s = swap(s, 'SECTION "Header"', (sky ? STAT : '') + 'SECTION "Header"');
    s = swap(s, '    call SetPalettes\n\n', `    call SetPalettes\n    xor a\n    ld [wTick], a\n    ld a, 100\n    ld [wLeft], a\n    ld hl, garden_evening\n    ld a, ${hour}\n    ld [wHour], a\n    call EveningStart\n\n`);
    s = swap(s, '    ld   a, IE_VBLANK\n    ldh  [rIE], a\n', '    ldh  a, [rIE]\n    or   IE_VBLANK\n    ldh  [rIE], a\n');
    s = swap(s, '    call Fade\n', '    call EveningFrame\n'
      + (clock ? '    ld hl, wTick\n    inc [hl]\n    ld a, [hl]\n    and 31\n    jr nz, .same\n    ld a, [wHour]\n    cp 31\n    jr z, .same\n    inc a\n    ld [wHour], a\n    call EveningHour\n.same\n' : '')
      + (stop ? '    ld hl, wLeft\n    dec [hl]\n    call z, EveningStop\n' : ''));
    if (still) s = swap(s, '    ld   hl, hClock\n    inc  [hl]\n', '');
    return s + '\nSECTION "Clock", WRAM0\nwHour: db\nwTick: db\nwLeft: db\nSECTION "Evening table", ROM0\nINCLUDE "garden_evening.inc"\n';
  },
};
const make = (kit, style, how) => build(kit, garden[kit]({ ...how, sky: style == 'sky' }), style, style == 'sky' ? 'evening_sky.c' : 'evening.c');

/* ---- running */
const start = (rom, light = true) => { const g = core({ light }); g.load(rom, 1); return g; };
const later = (g, n) => { while (n--) g.frame(); return g; };
const night = g => [...g.getTable().slice(128, 131)];
// dots that differ from the preview, the largest difference of 255, and how many aren't on the first line of a band
function compare(goal, got) {
  let dots = 0, most = 0, elsewhere = 0;
  for (let i = 0; i < goal.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map(q => Math.abs(goal[i + q] - got[i + q])));
    if (d) { dots++; most = Math.max(most, d); if ((i / (W * 4) | 0) % 8) elsewhere++; }
  }
  return { dots, most, elsewhere };
}
// The light changes partway through a band's first line. Every dot there lies between the two bands' light, give or take 4 for rounding.
function between(got, a, b) {
  for (let i = 0; i < got.length; i++) if (i % 4 != 3 && (got[i] < Math.min(a[i], b[i]) - 4 || got[i] > Math.max(a[i], b[i]) + 4)) return false;
  return true;
}

/* ---- small programs for the two measurements. They leave their answer in the window's map, which isn't on the screen */
const answer = (rom, bytes) => {
  const g = start(rom);
  for (let i = 0; i < 4000 && g.vram(0, 0x9C04) != 0xA5; i += 20) later(g, 20);
  assert.equal(g.vram(0, 0x9C04), 0xA5, 'the program never finished');
  let v = 0;
  while (bytes--) v = v * 256 + g.vram(0, 0x9C00 + bytes);
  g.free();
  return v;
};
const program = {
  // mode: 0 no sky, 1 a steady sky, 3 a sky that glides. It counts during 128 pictures
  gbdk: { count: (mode, fast) => `#include <gb/gb.h>
#include <gb/cgb.h>
#include "light.h"
#include "evening.h"
#include "garden_evening.h"
#include "garden_light.h"
volatile uint8_t what = ${mode};
void main(void) {
    uint32_t n = 0; uint8_t last, f = 0, i, *p = (uint8_t *)&n;
    ${fast ? 'cpu_fast();' : ''}
    light_set(&garden_light);
    evening_start(garden_evening, what == 3 ? 0 : 13);
    evening_hour(what == 3 ? 31 : 13);
    DISPLAY_ON;
    for (i = 0; i != 10; i++) { vsync(); if (what) evening_frame(); }
    last = (uint8_t)sys_time;
    while (f != 128) { n++; if ((uint8_t)sys_time != last) { last = (uint8_t)sys_time; f++; if (what) evening_frame(); } }
    disable_interrupts();
    for (i = 0; i != 4; i++) set_win_tile_xy(i, 0, p[i]);
    set_win_tile_xy(4, 0, 0xA5);
    while (1);
}`,
  // 120 times 448 tiles, each at another moment of the picture. how: 0 no sky, 1 a sky, 2 no sky and no waiting either
  write: (how, fast) => `#include <gb/gb.h>
#include <gb/cgb.h>
#include "light.h"
#include "evening.h"
#include "garden_evening.h"
#include "garden_light.h"
void main(void) {
    uint16_t bad = 0; uint8_t pass, x, y, d, r = 1, last = 0;
    ${fast ? 'cpu_fast();' : ''}
    light_set(&garden_light);
    ${how == 1 ? 'evening_start(garden_evening, 13);' : ''}
    DISPLAY_ON;
    for (pass = 1; pass != 121; pass++) {
        for (y = 18; y != 32; y++) for (x = 0; x != 32; x++) {
            if ((uint8_t)sys_time != last) { last = (uint8_t)sys_time; evening_frame(); }
            r = r * 5 + 17; for (d = (r >> 3) & 31; d; d--) __asm__("nop");
            ${how == 2 ? '*(uint8_t *)(0x9800 + y * 32 + x) = pass;' : 'set_bkg_tile_xy(x, y, pass);'}
        }
        disable_interrupts();
        for (y = 18; y != 32; y++) for (x = 0; x != 32; x++) if (get_bkg_tile_xy(x, y) != pass) bad++;
        enable_interrupts();
    }
    disable_interrupts();
    set_win_tile_xy(0, 0, (uint8_t)bad); set_win_tile_xy(1, 0, bad >> 8); set_win_tile_xy(4, 0, 0xA5);
    while (1);
}` },
  rgbds: {},
};
const asm = (fast, body) => `INCLUDE "hardware.inc"
INCLUDE "light.inc"
INCLUDE "garden_light.inc"
SECTION "VBlank handler", ROM0[$40]
    push af
    ld   a, 1
    ldh  [hFrame], a
    pop  af
    reti
${STAT}SECTION "Header", ROM0[$100]
    nop
    jp   Start
    ds   $150 - @, 0
SECTION "Game", ROM0
Start:
    di
    ld   sp, $E000
${fast ? '    ld   a, $30\n    ldh  [$FF00], a\n    ld   a, 1\n    ldh  [$FF4D], a\n    stop\n' : ''}    xor  a
    ldh  [hFrame], a
    ldh  [hCount], a
    ldh  [$FFFF], a
    ldh  [$FF0F], a
    ld   hl, garden_light
    call LightSet
    ld   a, $91
    ldh  [rLCDC], a
${body}
On:
    ldh  a, [$FFFF]
    or   1
    ldh  [$FFFF], a
    ei
    ret
Tell:                                       ; e = where in $9C00, a = what
    push af
.wait
    ldh  a, [rSTAT]
    and  2
    jr   nz, .wait
    pop  af
    ld   d, $9C
    ld   [de], a
    ret
Done:
    ld   a, $A5
    ld   e, 4
    call Tell
Hang: jr Hang
SECTION "Evening table", ROM0
INCLUDE "garden_evening.inc"
SECTION "Variables", HRAM
hFrame: db
hCount: db
hHigh:  db
hSeed:  db
hBad:   dw
`;
program.rgbds.count = (mode, fast) => asm(fast, `${mode ? `    ld   hl, garden_evening
    ld   a, ${mode == 3 ? 0 : 13}
    call EveningStart
    ld   a, ${mode == 3 ? 31 : 13}
    call EveningHour
` : ''}    call On
    ld   b, 10                              ; let it settle
.settle
    push bc
.wait
    ldh  a, [hFrame]
    and  a
    jr   z, .wait
    call Now
    pop  bc
    dec  b
    jr   nz, .settle
    ld   de, 0
    xor  a
    ldh  [hHigh], a
.count
    inc  de
    ld   a, d
    or   e
    jr   z, .carry
.back
    ldh  a, [hFrame]
    and  a
    jr   z, .count
    push de
    call Now
    pop  de
    ld   hl, hCount
    inc  [hl]
    bit  7, [hl]                            ; 128 pictures
    jr   z, .count
    di
    ld   b, d
    ld   a, e
    ld   e, 0
    call Tell
    ld   a, b
    ld   e, 1
    call Tell
    ldh  a, [hHigh]
    ld   e, 2
    call Tell
    jp   Done
.carry
    ld   hl, hHigh
    inc  [hl]
    jr   .back
Now:
    xor  a
    ldh  [hFrame], a
${mode ? '    jp   EveningFrame' : '    ret'}
`);
program.rgbds.write = (how, fast) => asm(fast, `${how == 1 ? '    ld   hl, garden_evening\n    ld   a, 13\n    call EveningStart\n' : ''}    xor  a
    ldh  [hBad], a
    ldh  [hBad + 1], a
    inc  a
    ldh  [hSeed], a
    call On
    ld   c, 1
.pass
    ld   hl, $9A40
.tile
    ldh  a, [hFrame]
    and  a
    jr   z, .same
    xor  a
    ldh  [hFrame], a
${how == 1 ? '    push bc\n    push hl\n    call EveningFrame\n    pop  hl\n    pop  bc\n' : ''}.same
    ldh  a, [hSeed]                         ; another moment every time
    ld   b, a
    add  a
    add  a
    add  b
    add  17
    ldh  [hSeed], a
    rrca
    rrca
    rrca
    and  31
    inc  a
.later
    dec  a
    jr   nz, .later
${how == 2 ? '' : '.wait                                       ; the usual way: wait until STAT mode 0 or 1, then write\n    ldh  a, [rSTAT]\n    and  2\n    jr   nz, .wait\n'}    ld   a, c
    ld   [hl+], a
    ld   a, h
    cp   $9C
    jr   nz, .tile
    di
    ld   hl, $9A40
.check
    ldh  a, [rSTAT]
    and  2
    jr   nz, .check
    ld   a, [hl+]
    cp   c
    jr   z, .right
    ldh  a, [hBad]
    add  1
    ldh  [hBad], a
    ldh  a, [hBad + 1]
    adc  0
    ldh  [hBad + 1], a
.right
    ld   a, h
    cp   $9C
    jr   nz, .check
    ei
    inc  c
    ld   a, c
    cp   121
    jr   nz, .pass
    di
    ldh  a, [hBad]
    ld   e, 0
    call Tell
    ldh  a, [hBad + 1]
    ld   e, 1
    call Tell
    jp   Done
`);

/* ---- the tests. Each runs for both toolkits */
const tests = {
  async 'still pictures match the editor'(kit) {
    const note = [];
    await Promise.all(['sky', 'flat'].flatMap(style => HOURS.map(async hour => {
      const g = later(start(await make(kit, style, { hour, still: true })), 260), e = editor(kit, style, hour), t = g.getTable();
      const goal = e.eveningPicture(g.pixels(), g.labels(), t), off = compare(goal, g.lit());
      if (style == 'flat') assert.equal(off.dots, 0, `Seen from above, hour ${hour}: ${off.dots} dots differ`);
      else {
        assert.equal(off.elsewhere, 0, `hour ${hour}: ${off.elsewhere} dots differ below a band's first line`);
        const light = e.eveningLight(hour), above = new Uint8ClampedArray(W * H * 4);
        light.forEach((_, n) => { t.set(light[Math.max(0, n - 1)], 128); above.set(core.render(g.pixels(), g.labels(), t).subarray(n * 8 * W * 4, (n + 1) * 8 * W * 4), n * 8 * W * 4); });
        assert(between(g.lit(), goal, above), `hour ${hour}: a dot isn't between the light of two bands`);
        note.push([hour, off.most]);
      }
      g.free();
    })));
    return 'seen from above 0 dots, sky at most ' + note.sort((a, b) => a[0] - b[0]).map(([h, m]) => `${m} at hour ${h}`).join(', ');
  },

  async 'an evening passes, and the lamp still switches'(kit) {
    const keys = i => i > 400 && i < 460 ? 1 : i == 700 || i == 760 ? 16 : 0;
    for (const style of ['sky', 'flat']) {
      const g = start(await make(kit, style, { clock: true })), h = start(fs.readFileSync(path.join(KIT, 'example', kit, 'garden.gbc'))), lamp = [];
      let last, most = 0;
      for (let i = 0; i < 1700; i++) {
        for (const x of [g, h]) { x.setKeys(keys(i)); x.frame(); }
        const now = night(g);
        if (i > 200) most = Math.max(most, ...now.map((v, k) => Math.abs(v - last[k])));
        last = now;
        if ([690, 730, 800].includes(i)) lamp.push(g.getTable().slice(9, 11).join());
      }
      assert.equal(most, 1, style + ': the light jumped'); assert.deepEqual(last, [9, 12, 26]);
      assert.deepEqual(g.getTable().slice(0, 128), h.getTable().slice(0, 128), style + ': the marks differ from the unchanged garden');
      assert.equal(lamp[1], '0,0'); assert.notEqual(lamp[0], '0,0'); assert.equal(lamp[0], lamp[2]);
      g.free(); h.free();
    }
    return 'one step a picture, ends at 9, 12, 26';
  },

  async 'all 54 values of a sky glide'(kit) {
    const g = start(await make(kit, 'sky', { hour: 6, clock: true, still: true })), rows = [6, 31].map(h => editor(kit, 'sky').eveningLight(h, 'sky', 80).flat());
    const memory = () => Buffer.from(g.saveState());
    let at = -1;
    for (let i = 0; i < 60 && at < 0; i++) { g.frame(); at = memory().indexOf(Buffer.from(rows[0])); }
    assert(at >= 0, 'the light wasn\'t found in memory');
    let last = memory().subarray(at, at + 54), most = 0, moved = 0;
    for (let i = 0; i < 1700; i++) {
      g.frame();
      const now = memory().subarray(at, at + 54), steps = [...now].map((v, k) => Math.abs(v - last[k]));
      most = Math.max(most, ...steps); moved = Math.max(moved, steps.filter(Boolean).length); last = now;
    }
    assert.equal(most, 1); assert(moved <= 18, moved + ' values moved in one picture'); assert.deepEqual([...last], rows[1]);
    g.free();
    return `at most ${moved} in one picture, one step each`;
  },

  async 'without the light part the game looks the same'(kit) {
    const film = (rom, by) => {
      const g = start(rom, false), l = [];
      for (let i = 0; i < 900; i++) { g.setKeys(i > 400 + by && i < 460 + by ? 1 : i == 700 + by ? 16 : 0); g.frame(); l.push(Buffer.from(g.lit())); }
      g.free();
      return l;
    };
    // A game with an evening starts a moment later, so it may see a button one picture later.
    const old = [0, 1].map(by => film(fs.readFileSync(path.join(KIT, 'example', kit, 'garden.gbc')), by));
    for (const style of ['sky', 'flat']) {
      const mine = film(await make(kit, style, { clock: true }), 0);
      assert.equal(Math.min(...old.map(o => o.filter((v, i) => !v.equals(mine[i])).length)), 0, style + ': pictures differ');
    }
    return '900 of 900 pictures, both kinds';
  },

  async 'the evening stops'(kit) {
    const g = later(start(await make(kit, 'sky', { hour: 13, still: true, stop: true })), 60);
    assert.equal(g.io(0xFF41) >> 6 & 1, 1);
    const light = night(later(g, 200));
    assert.equal(g.io(0xFF41) >> 6 & 1, 0, 'the STAT source is still on'); assert.deepEqual(night(later(g, 60)), light);
    g.free();
    return 'the STAT source is off, the light stays';
  },

  async 'no tile is lost while a sky is on'(kit) {
    const note = [];
    for (const fast of [false, true]) {
      const [none, sky, rash] = (await Promise.all([0, 1, 2].map(how => build(kit, program[kit].write(how, fast), 'sky', 'evening_sky.c')))).map(rom => answer(rom, 2));
      assert(rash > 1000, 'the control lost too little to prove anything'); assert.equal(none, 0); assert.equal(sky, 0, `${sky} of 53760 lost`);
      note.push(`${fast ? 'double' : 'normal'} speed 0 of 53760 (${rash} without waiting)`);
    }
    return note.join(', ');
  },

  async 'processor time of a sky'(kit) {
    const note = [];
    for (const fast of [false, true]) {
      const [none, steady, glides] = (await Promise.all([0, 1, 3].map(mode => build(kit, program[kit].count(mode, fast), 'sky', 'evening_sky.c')))).map(rom => answer(rom, 3));
      const part = v => (100 * (1 - v / none)).toFixed(1);
      assert(none > 10000); assert(part(glides) < 15, 'a sky takes ' + part(glides) + '%');
      note.push(`${fast ? 'double' : 'normal'} speed ${part(steady)}%, gliding ${part(glides)}%`);
    }
    return note.join('; ');
  },
};

(async () => {
  core = await require('../emulator/core/lightcore.js')();
  const jobs = Object.entries(tests).filter(([name]) => name.includes(process.argv[2] || '')).flatMap(([name, test]) => ['rgbds', 'gbdk'].map(kit => [name, kit, test]));
  assert(jobs.length, 'no test has that name');
  let wrong = 0;
  await Promise.all(jobs.map(async ([name, kit, test]) => {
    try { console.log(`ok    ${kit.toUpperCase()}, ${name}: ${await test(kit)}`); }
    catch (e) { wrong++; console.log(`WRONG ${kit.toUpperCase()}, ${name}: ${e.code == 'ENOENT' ? e.message + '. Set RGBDS and GBDK_HOME' : (e.stdout || '') + (e.stderr || e.message)}`); }
  }));
  console.log(wrong ? wrong + ' WRONG' : 'all right');
  process.exitCode = wrong ? 1 : 0;
})();
