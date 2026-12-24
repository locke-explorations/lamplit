// water.js: writes the program for a lake with real waves: as text for GBDK (sdasgb) or RGBDS, or as finished bytes. No dependencies.
// SPDX-License-Identifier: MIT
//
// How it works: while a line of the lake is drawn, the vertical scroll is written again for every 8 pixels, 20 or 21 times.
// So every sliver of 8 x 1 pixels can show another line of the mirrored picture. Which one follows from the slope of the water
// there, and the water is a small simulation: the height of a sliver becomes half the sum of its four neighbors minus its own
// height before, less a little friction. Even and odd lines take turns, so one height for each sliver is enough. The slivers of
// odd lines sit half a sliver to the left, that is why the picture is shifted by 4 there.
// (Writing the vertical scroll in the middle of a line is known from LIJI32's GBVideoPlayer. The rule for waves is a textbook one.)
//
// Timing: the first scroll of a line has to come 38 machine cycles after the line starts. We tried every value: right are 35 to 38 in
// SameBoy as Game Boy Color D and E and as Advance, 37 and 38 as the older ones, 38 and 39 in Gambatte and in the ModRetro Chromatic's chip
// (simulated). mGBA wants 39, and draws two dots of some slivers too early with 38.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Water = make(); })(this, function () {
'use strict';
const CYCLES = { 'ld a,(hl+)': 2, 'ldh (c),a': 2, 'pop de': 3, 'ld (hl),e': 2, 'ld (hl),d': 2, halt: 0, nop: 1, 'ld (NEXT),sp': 5 };
function cycles(op) {
  if (op in CYCLES) return CYCLES[op]; if (/^ldh/.test(op)) return 3; if (/^ld (hl|bc|de),#/.test(op)) return 3; if (/^(ld|cp|and|add) .*#/.test(op)) return 2;
  if (/^(xor|inc|ld) [a-l](,[a-l])?$/.test(op)) return 1; throw new Error('how long does this take? ' + op);
}
const DEFAULTS = {
  from: 80, lines: 32,              // the lake: first line (a multiple of 8), how many (a multiple of 8, 16 to 64)
  still: [[], []],                  // slivers of even and odd lines that no wave ever reaches, to save their time
  land: null,                       // for each line of the lake a list of slivers that never move: banks, posts, islands. Waves bounce off them
  page: 0xD0, tables: 0x34,         // work memory: lines / 4 + 1 pages. Tables in bank 0: 3 pages for every 8 lines
  row: 18,                          // map rows: one turned row, the lake, one turned row, glints, dark dips
  bend: [0.45, 0.65, 0.85, 1.0], limit: [2, 4, 6, 6],   // from the far shore to the near one: how much a slope bends the mirror, and at most by how many lines
  glint: [7, 6, 6, 6],              // steeper slivers than this shine or go dark
  loss: [[24, 0], [8, 1]],          // friction: a part of the height, and that much more. The second one on every fourth sliver
  first: [38, 38], colors: 145,     // machine cycles from the start of a line to the first scroll (even and odd lines), and to the first color
  scratch: 0xEF,                    // one byte of high memory
  top: 0xF5, low: 0xF6,             // LCDC for the lake and for the lines below it, in high memory. Sprites are 8 x 8 in the lake
  glow: false                       // true: for player/glow.asm. It ends in GlowLakeOut, and other interrupts are kept for later
};
// the program as lines for sdasgb, with names where a number depends on where things are: PAGE, TABLES, SCRATCH, TOP, LOW, IE, NEXT
function program(o) {
  const S = [], hex = (v, n) => '0x' + v.toString(16).toUpperCase().padStart(n || 2, '0'), rows = o.lines / 8, base = o.row * 8 + 8 - o.from, shine = base + (rows + 1) * 8, dark = shine + rows * 8;
  if (o.from % 8 || o.lines % 8 || o.lines < 16 || o.lines > 32) throw new Error('a lake is 16, 24 or 32 lines high and starts at a multiple of 8');
  const quiet = o.glow ? ['ldh a,(0x0F)', 'and a,#0xFD', 'ldh (0x0F),a'] : ['xor a,a', 'ldh (0x0F),a'], along = (l, g) => { const x = g * 3 / (rows - 1), i = Math.min(2, Math.floor(x)); return l[i] + (l[i + 1] - l[i]) * (x - i); };
  // ---- drawing. t counts machine cycles, 0 is the first instruction after waking up at the start of a line
  let t = 0; const w = (...l) => S.push(...l), op = (...l) => l.forEach(i => { S.push(' ' + i); t += cycles(i); }), until = n => { if (n < t) throw new Error(`too late: ${t} instead of ${n}`); while (t < n) op('nop'); };
  const slivers = n => { for (let i = 0; i < n; i++) op('ld a,(hl+)', 'ldh (c),a'); }, colors = () => { op('ld hl,#0xFF69'); for (let i = 0; i < 16; i++) op('pop de', 'ld (hl),e', 'ld (hl),d'); };
  const sleep = (l, inc) => { op('ld a,#4', 'ldh (0x43),a', `ld l,#${l}`); if (inc) op('inc h'); op(...quiet, 'halt'); t = 0; }; // the next line is shifted by 4
  w('.area _CODE', '; Jump here from the interrupt two lines above the lake\'s last line before it, its colors written. SP: the colors that follow.', '_lake::'); if (o.glow) op('ld a,c', 'ldh (IE),a'); for (let i = 0; i < 24; i++) w(' nop');
  op('ld a,#0x20', 'ldh (0x41),a', ...quiet, 'ld b,#PAGE', 'ld c,#0x42', 'halt'); t = 0;
  until(o.colors - 11); op(o.glow ? 'ldh a,(LOW)' : 'ldh a,(TOP)', 'and a,#0xFB', 'ldh (0x40),a'); until(o.colors - 3); colors(); t -= 228; const start = t;
  w('lake_go:'); op('ld h,b', 'ld l,#0xA0'); until(o.first[0]); slivers(20); sleep(0xC0);
  until(o.first[1]); slivers(21); until(o.colors - 7); op('xor a,a', 'ldh (0x43),a'); colors(); t -= 228;
  op('ld h,b', 'ld l,#0xE0'); until(o.first[0]); slivers(20); sleep(0x80, true);
  until(o.first[1]); slivers(21); op('inc b', 'ld a,b', `cp a,#PAGE+${o.lines / 4}`); const fork = t; w(' jr z,lake_end'); t += 2;
  until(o.colors - 11); op('xor a,a', 'ldh (0x43),a'); colors(); w(' jp lake_go'); t += 4 - 228; if (t !== start) throw new Error('the loop is off by ' + (t - start));
  w('lake_end:'); t = fork + 3; op('ldh a,(LOW)', 'ldh (0x40),a'); until(o.colors - 7); op('xor a,a', 'ldh (0x43),a'); colors(); op('xor a,a', 'ldh (0x42),a', `ld a,#${o.from + o.lines + 1}`, 'ldh (0x45),a'); if (o.glow) op('ld (NEXT),sp', 'ldh a,(IE)', 'ld c,a'); w(' jp lake_out');
  w('.area _MOVES'); // from here on nothing is in a hurry: with RGBDS this part and the tables share a bank of their own
  // ---- waves: void waves_even(first page), void waves_odd(first page): half of the lines on half of the pages
  const half = rows;
  const line = q => {
    const odd = (q + 1) & 1, loses = q === 3 || q === 0, want = i => loses && i & 1 ? 2 : 0; let at = 0; const go = p => { for (; at < p; at++) w(' inc d'); for (; at > p; at--) w(' dec d'); };
    for (let i = 0; i < 20 + odd; i++) {
      if (o.still[odd].includes(i)) continue; const j = i + 1 - odd; go(want(i));
      w(` ld l,#${((q + 3) & 3) * 32 + j}`); if (q === 0) w(' dec h');
      w(' ld a,(hl+)', ' add a,(hl)', ' sra a', ' ld b,a', ` ld l,#${((q + 1) & 3) * 32 + j}`); if (q === 0 || q === 3) w(' inc h');      // the two neighbors above
      w(' ld a,(hl+)', ' adc a,(hl)', ' sra a', ' ld c,a', (i + loses) & 1 ? ' adc a,b' : ' add a,b'); if (q === 3) w(' dec h');             // the two below. Every second sliver rounds up
      w(` ld l,#${q * 32 + i + 1}`, ' sub a,(hl)', ' ld e,a', ' ld a,(de)', ' ld (hl),a', ' ld a,c', ' sub a,b', ' ld e,a'); go(1); w(' ld a,(de)', ` ld l,#${128 + q * 32 + i}`, ' ld (hl),a');
    }
    go(0);
  };
  // after a step the land is put back to rest: height 0, and the scroll of calm water. first: which half of the pages
  const rest = (a, b, first) => {
    const runs = []; for (let p = first; p < first + half; p++) for (const q of [a, b]) {
      const page = q ? p : p + 1, list = o.land[page * 4 + q - 1] || []; list.forEach((i, n) => { if (n && list[n - 1] === i - 1) runs[runs.length - 1].n++; else runs.push({ page, at: q * 32 + i, n: 1 }); });
    }
    let page = -1; for (const [value, at] of [[' xor a,a', 1], [` ld a,#${base & 255}`, 128]]) { if (runs.length) w(value); for (const r of runs) { if (r.page !== page) w(` ld h,#PAGE+${page = r.page}`); w(` ld l,#${r.at + at}`); for (let i = 0; i < r.n; i++) w(' ld (hl+),a'); } }
    w(' pop bc', ' ret');
  };
  const step = (name, a, b) => {
    w(`_${name}::`, ' push bc', ' ld h,a', ` add a,#${half}`, ' ldh (SCRATCH),a', `${name}_go:`, ' ld a,h', ' sub a,#PAGE', ' srl a', ' ld d,a', ' add a,a', ' add a,d', ' add a,#TABLES', ' ld d,a'); line(a); if (b === 0) w(' inc h'); line(b); if (b) w(' inc h'); w(' ldh a,(SCRATCH)', ' cp a,h', ` jp nz,${name}_go`); if (!o.land) return w(' pop bc', ' ret');
    w(` cp a,#PAGE+${half}`, ` jp nz,${name}_far`); rest(a, b, 0); w(`${name}_far:`); rest(a, b, half);
  };
  step('waves_even', 1, 3); step('waves_odd', 2, 0);
  // ---- drops: void drop_big(sliver, line) and so on. sliver 2 to 17, line 4 to lines - 6, even. Without land, keep them 3 slivers away from still ones
  const stamps = { big: [60, 13, 2.4], mid: [44, 10, 1.6], small: [16, 7, 0.9] };
  for (const n in stamps) w(`_drop_${n}::`, ` ld hl,#drop_${n}_is`, ' jr drop');
  w('drop:', ' push bc', ' ld b,a', ' ld c,e', ' ld d,h', ' ld e,l', ' ld a,(de)', ' inc de', ' add a,c', ' ld c,a', ' rrca', ' rrca', ' and a,#0x3F', ' add a,#PAGE', ' ld h,a', ' ld a,c', ' and a,#3', ' swap a', ' add a,a', ' add a,b', ' dec a', ' ld l,a', ' ld a,(de)', ' inc de', ' ld c,a',
    'drop_line:', ' ld b,#6', 'drop_cell:', ' ld a,(de)', ' inc de', ' add a,(hl)', ' bit 7,a', ' jr z,drop_ok', ' cp a,#196', ' jr nc,drop_ok', ' ld a,#196', 'drop_ok:', ' ld (hl+),a', ' dec b', ' jr nz,drop_cell', ' ld a,l', ' add a,#26', ' ld l,a', ' bit 7,l', ' jr z,drop_same', ' res 7,l', ' inc h', 'drop_same:', ' dec c', ' jr nz,drop_line', ' pop bc', ' ret');
  const bytes = l => { for (let i = 0; i < l.length; i += 16) w(' .db ' + l.slice(i, i + 16).join(',')); };
  for (const n in stamps) { // first line, how many lines, then 6 slivers for each
    const [deep, wide, high] = stamps[n], all = Array.from({ length: 9 }, (_, k) => Array.from({ length: 6 }, (_, i) => Math.round(deep * Math.exp(-(Math.pow(((i - 2) * 8 - (k & 1 ? 4 : 0)) / wide, 2) + Math.pow((k - 4) / high, 2)))))), k = all.map((r, i) => r.some(v => v) ? i : -1).filter(i => i >= 0);
    w(`drop_${n}_is:`, ` .db ${(k[0] - 3) & 255},${k.length}`); k.forEach(i => w(' .db ' + all[i].map(v => -v & 255).join(',')));
  }
  // ---- tables
  const signed = a => a > 127 ? a - 256 : a, table = f => Array.from({ length: 256 }, (_, a) => f(signed(a)) & 255);
  const friction = ([part, more]) => table(v => { let m = Math.abs(v); m = Math.max(0, m - Math.floor(m / part) - (m ? more : 0)); return Math.sign(v) * Math.min(60, m); });
  w('.area _TABLES');
  for (let g = 0; g < rows; g++) { const bend = along(o.bend, g), limit = 2 * Math.round(along(o.limit, g) / 2), glint = Math.round(along(o.glint, g)); bytes(friction(o.loss[0])); bytes(table(s => s > glint ? shine : s < -glint ? dark : base + Math.max(-limit, Math.min(limit, 2 * Math.floor(-s * bend / 2 + 0.5))))); bytes(friction(o.loss[1])); }
  return S;
}
const NOTE = o => `made by water.js, a lake on lines ${o.from} to ${o.from + o.lines - 1}`, fill = (l, v) => l.replace(/\b(PAGE|TABLES|SCRATCH|TOP|LOW|IE|NEXT)\b/g, k => v[k]);
const numbers = o => ({ PAGE: o.page, TABLES: o.tables, SCRATCH: o.scratch, TOP: o.top, LOW: o.low, IE: o.ie, NEXT: o.next });
// for GBDK. waves_even, waves_odd, drop_big, drop_mid and drop_small can be called from C
function water(options) {
  const o = Object.assign({}, DEFAULTS, options), text = program(o).filter(l => l !== '.area _MOVES').map(l => l === '.area _TABLES' ? `.area _WATER (ABS)\n.org 0x${o.tables.toString(16)}00` : fill(l, numbers(o)));
  return `; ${NOTE(o)}\n; SPDX-License-Identifier: MIT\n.module water\n.globl lake_out\n${text.join('\n')}\n`;
}
// for RGBDS, together with player/glow.asm and player/lake.asm
function rgbds(options) {
  const o = Object.assign({}, DEFAULTS, options, { glow: true }), v = { PAGE: 'HIGH(wGlowWater)', TABLES: 'HIGH(GlowWaterTables)', SCRATCH: 'hGlowScratch', TOP: 'hGlowTop', LOW: 'hGlowLow', IE: 'hGlowIe', NEXT: 'hGlowNext' };
  const names = { _lake: 'GlowLake', lake_out: 'GlowLakeOut', _waves_even: 'GlowWavesEven', _waves_odd: 'GlowWavesOdd', _drop_big: 'GlowWaterBig', _drop_mid: 'GlowWaterMid', _drop_small: 'GlowWaterSmall' };
  const text = program(o).map(l => {
    if (l[0] === '.' || l[0] === ';') return l;
    return fill(l, v).replace(/\.db/, 'db').replace(/#/g, '').replace(/\((0x..)\)/, (_, n) => `[$FF${n.slice(2)}]`).replace(/\((hGlow\w+|hl\+?|de|c)\)/, '[$1]').replace(/0x/g, '$').replace(/\b_?(lake|waves|drop)[a-z_]*/g, n => names[n] || 'glow_' + n).replace(/ld ([a-l]),\$([0-9A-F]{4})\b/, 'ld $1,$$$2');
  });
  const part = (from, to) => text.slice(text.indexOf(from) + 1, to ? text.indexOf(to) : text.length).join('\n');
  return `; ${NOTE(o)}. INCLUDE it once, after glow.asm and lake.asm\n; SPDX-License-Identifier: MIT\nDEF GLOW_LAKE_LINES EQU ${o.lines}\nASSERT GLOW_LAKE == ${o.from}\nSECTION "glow water",ROM0\n${part('.area _CODE', '.area _MOVES')}\nSECTION "glow water moves",ROMX,ALIGN[8]\nGlowWaterTables::\n${part('.area _TABLES')}\n${part('.area _MOVES', '.area _TABLES')}\nIF DEF(GLOW_WATER_RAM)\nSECTION "glow water heights",WRAMX,BANK[GLOW_WATER_RAM],ALIGN[8]\nELSE\nSECTION "glow water heights",WRAM0,ALIGN[8]\nENDC\nwGlowWater:: ds ${(o.lines / 4 + 1) * 256}\n`;
}
// as finished bytes, for a program that is compiled already. at: where the code goes, out: the address of GlowLakeOut
// Gives { code, tables, labels }
function binary(options) {
  const o = Object.assign({}, DEFAULTS, options, { glow: true }), R = { b: 0, c: 1, d: 2, e: 3, h: 4, l: 5, '(hl)': 6, a: 7 }, MATH = ['add', 'adc', 'sub', 'sbc', 'and', 'xor', 'or', 'cp'], IF = { nz: 0, z: 8, nc: 16, c: 24 }, labels = { lake_out: o.out }, later = [], code = [], tables = []; let out = code;
  const value = v => v.replace('#', '').split('+').reduce((a, x) => a + Number(x), 0), known = { 'ld a,(hl+)': 0x2A, 'ld (hl+),a': 0x22, 'ld a,(de)': 0x1A, 'ldh (c),a': 0xE2, 'inc de': 0x13, 'push bc': 0xC5, 'pop bc': 0xC1, 'pop de': 0xD1, rrca: 0x0F, ret: 0xC9, halt: 0x76, nop: 0 };
  for (const line of program(o)) {
    if (line[0] === ';' || line === '.area _CODE' || line === '.area _MOVES') continue; if (line === '.area _TABLES') { out = tables; continue; } const label = /^(\w+)::?$/.exec(line); if (label) { labels[label[1]] = o.at + out.length; continue; }
    const l = fill(line.trim(), numbers(o)), [op, rest = ''] = l.split(/ (.*)/), p = rest.split(','), word = v => { if (/^#?\d/.test(v)) { const n = value(v); out.push(n & 255, n >> 8); } else { later.push([out.length, v.replace('#', ''), 2]); out.push(0, 0); } };
    if (l in known) out.push(known[l]); else if (op === '.db') rest.split(',').forEach(v => out.push(+v));
    else if (op === 'jr') { out.push(p[1] ? 0x20 + IF[p[0]] : 0x18); later.push([out.length, p[p.length - 1], 1]); out.push(0); } else if (op === 'jp') { out.push(p[1] ? 0xC2 + IF[p[0]] : 0xC3); word(p[p.length - 1]); }
    else if (op === 'ldh') { const store = p[1] === 'a'; out.push(store ? 0xE0 : 0xF0, value(p[store ? 0 : 1].slice(1, -1))); } else if (l.endsWith(',sp')) { out.push(0x08); word(p[0].slice(1, -1)); }
    else if (op === 'ld' && p[0] === 'hl') { out.push(0x21); word(p[1]); } else if (op === 'ld' && p[1][0] === '#') out.push(6 + 8 * R[p[0]], value(p[1])); else if (op === 'ld' && p[0] in R && p[1] in R) out.push(0x40 + 8 * R[p[0]] + R[p[1]]);
    else if (MATH.includes(op)) { const k = MATH.indexOf(op) * 8; if (p[1][0] === '#') out.push(0xC6 + k, value(p[1])); else out.push(0x80 + k + R[p[1]]); } else if (op === 'inc' && p[0] in R) out.push(4 + 8 * R[p[0]]); else if (op === 'dec' && p[0] in R) out.push(5 + 8 * R[p[0]]);
    else if (op === 'sra' || op === 'srl' || op === 'swap') out.push(0xCB, { sra: 0x28, swap: 0x30, srl: 0x38 }[op] + R[p[0]]); else if (op === 'bit' || op === 'res') out.push(0xCB, (op === 'bit' ? 0x40 : 0x80) + 8 * p[0] + R[p[1]]); else throw new Error('what is ' + l);
  }
  for (const [i, name, size] of later) { const n = labels[name]; if (n === undefined) throw new Error('no label ' + name); if (size === 1) { const d = n - (o.at + i + 1); if (d < -128 || d > 127) throw new Error('too far: ' + name); code[i] = d & 255; } else { code[i] = n & 255; code[i + 1] = n >> 8; } }
  return { code: Uint8Array.from(code), tables: Uint8Array.from(tables, v => v & 255), labels };
}
return { water, rgbds, binary, DEFAULTS };
});
if (typeof require === 'function' && require.main === module) { const [out, options] = process.argv.slice(2); require('fs').writeFileSync(out, module.exports.water(options ? JSON.parse(options) : {})); } // node water.js out.s '{"from":80}'
