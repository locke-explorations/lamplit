// lake-rom.js: gives a glow scene a lake with real waves. Joins lake.js (paints it) and water.js (moves it) with the maker.
// Runs in Node and in a browser. SPDX-License-Identifier: MIT
//
// lake: { from: 80, lines: 32, wind: 1, own: 0, front: ... }
//   from   first line, a multiple of 8, 48 or more           lines  16, 24 or 32. What is drawn there is replaced by the mirror
//   own    0 to 1, how much of the water's drawn color shows under the mirror. For water seen a little from above
//   wind   0 (calm until something touches it) to 3           front  one value for every dot of the picture, more than 127: something
//          stands in front of the water there and stays as it is drawn, for example the banks of a pond. Waves bounce off it. The water
//          right beside it, up to 7 dots, is still
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./lake.js'), require('./water.js'), require('./rom.js')); else root.LakeRom = make(root.Lake, root.Water, root.Rom); })(this, function (Lake, Water, Rom) {
'use strict';
const W = 160, BANK = 0x4000, ROW = 18, PLAIN = 128, EDGE = 132; // the map row of the turned line above the lake, four plain tiles, the tiles of the 21st column
function check(lake, ground, every, lamps) {
  const l = Object.assign({ from: 80, lines: 32, wind: 1, own: 0, front: null }, lake), end = l.from + l.lines; if (every && every !== 2) throw new Error('a lake needs the best picture, without --half');
  if (![16, 24, 32].includes(l.lines)) throw new Error('a lake is 16, 24 or 32 lines high'); if (l.from % 8 || l.from < 48 || end > 136) throw new Error('a lake starts on line 48, 56, 64 and so on, and ends at line 136 at the latest');
  if (ground && ground > l.from && ground < end + 16) throw new Error(`the walker is in the water: set the ground to ${end + 16} or more, or to ${l.from} or less`); if (![0, 1, 2, 3].includes(l.wind)) throw new Error('wind is 0, 1, 2 or 3'); if (!(l.own >= 0 && l.own <= 1)) throw new Error('own is a number from 0 to 1');
  l.keep = l.front ? Uint8Array.from({ length: l.lines * W }, (_, i) => l.front[l.from * W + i] > 127 ? 1 : 0) : new Uint8Array(l.lines * W);
  for (const a of lamps || []) for (const s of a.spots) if (s.bulb !== false) for (let r = 0; r < l.lines; r++) for (let x = 0; x < W; x++) if (Math.hypot(x - s.x, l.from + r - s.y) <= s.r + 1.2) l.keep[r * W + x] = 1; // a lamp that floats
  // slivers of 8 dots with something in front of the water stand still. On odd lines they sit 4 dots to the left
  l.land = Array.from({ length: l.lines }, (_, r) => Array.from({ length: 20 + (r & 1) }, (_, i) => i).filter(i => { for (let x = i * 8 - (r & 1) * 4, k = 0; k < 8; k++, x++) if (x >= 0 && x < W && l.keep[r * W + x]) return true; return false; }));
  l.still = [0, 1].map(s => Array.from({ length: 20 + s }, (_, i) => i).filter(i => l.land.every((a, r) => (r & 1) !== s || a.includes(i)))); if (!l.land.some(a => a.length)) l.land = null;
  return l;
}
// pics: the lit pictures, 0 to 1. Gives them back with the calm mirror where the lake is. lamps and looks (how bright each lamp is in
// each picture, 0 to 1): with wind every lamp above the lake also has its sparkling path on the water
function mirror(pics, l, lamps, looks) {
  const color = c => { const v = [1, 3, 5].map(i => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2)), m = Math.max(...v, 0.01); return v.map(z => z / m * 0.7 + 0.12); };
  const lights = k => !lamps || !l.wind ? [] : lamps.flatMap((a, i) => a.spots.filter(s => s.bulb !== false && s.y < l.from - 1).map(s => ({ x: s.x, y: s.y, color: color(a.color).map(v => v * Math.min(1, looks[k][i] * 1.2)), power: 0.1 * Math.min(1, looks[k][i] * 2) })));
  const own = (m, p) => { if (l.own) for (let i = 0; i < m.length; i++) m[i] += (p[l.from * W * 3 + i] * 255 - m[i]) * l.own; return m; };
  return pics.map((p, k) => { const o = Float32Array.from(p), m = Lake.glitter(own(Lake.mirror(Float32Array.from(p, v => v * 255), l.from, l.lines, l.keep), p), l.from, l.lines, lights(k), l.wind * 2, l.keep); for (let i = 0; i < m.length; i++) o[l.from * W * 3 + i] = m[i] / 255; return o; });
}
// after Glow.bake: paints the lake again, so that it looks right with every wave. pics: what mirror() gave
// begin() gives what Lake.attempt needs, into() takes the tries. See begin() in glow.js
function begin(baked, pics, l, options) {
  const taken = new Uint8Array(73 * 16); // the colors that the picture above and below the lake needs
  for (let n = 0; n < W * 144; n++) { const y = Math.floor(n / W); if (y >= l.from && y < l.from + l.lines) continue; const g = y >> 1, a = baked.tile[(y >> 3) * 20 + (n % W >> 3)]; taken[(a >> 2 === (g & 1) ? g + 1 : g) * 16 + (a & 3) * 4 + baked.dots[n]] = 1; }
  const at = l.from * W; return Lake.begin(pics.map(p => Float32Array.from(p.subarray(at * 3, (at + l.lines * W) * 3), v => v * 255)), baked.colors, Object.assign({ from: l.from, lines: l.lines, taken }, options));
}
function into(baked, l, begun, tried) {
  const at = l.from * W, b = Lake.finish(begun, tried), rows = l.lines / 8;
  for (let r = 0; r < l.lines; r++) for (let x = 0; x < W; x++) baked.dots[at + r * W + x] = b.dots[r * (W + 8) + x];
  for (let r = 0; r < rows; r++) for (let c = 0; c < 20; c++) baked.tile[(l.from / 8 + r) * 20 + c] = b.tile[r * 21 + c];
  baked.colors = b.looks; baked.lake = Object.assign({}, l, { rows, tile: b.tile, light: b.light, dark: b.dark, tiles: Lake.tiles(b), dots: b.dots, error: b.error }); return baked;
}
// like Glow.show: the picture a console will show while the water is calm
function show(Glow, baked, look) {
  const o = Glow.show(baked, look), l = baked.lake, c = baked.colors[look || 0]; if (!l) return o;
  for (let r = 0; r < l.lines; r++) for (let x = 0; x < W; x++) { const X = x + (r & 1) * 4, a = l.tile[(r >> 3) * 21 + (X >> 3)], g = l.from + r >> 1, step = a >> 2 === (g & 1) ? g + 1 : g, v = c[step * 16 + (a & 3) * 4 + l.dots[r * (W + 8) + X]]; for (let q = 0; q < 3; q++) o[((l.from + r) * W + x) * 3 + q] = Math.round((v >> 5 * q & 31) * 255 / 31); }
  return o;
}
// NAME.lake, for GlowLakeLoad: rows, the scroll of calm water, tiles of the 21st column, then map and attributes, 2 + 3 * rows lines of 21
function data(baked) {
  const l = baked.lake, R = l.rows, out = [R, (ROW * 8 + 8 - l.from) & 255], map = [], attr = [], cell = (r, c) => c < 20 ? (l.from / 8 + r) * 20 + c + 24 & 255 : EDGE + r;
  for (let r = 0; r < R; r++) out.push(...l.tiles.subarray((r * 21 + 20) * 16, (r * 21 + 21) * 16));
  const line = (r, turned) => { for (let c = 0; c < 21; c++) { map.push(cell(r, c)); attr.push(l.tile[r * 21 + c] | turned); } }, plain = v => { map.push(PLAIN + (v & 3)); attr.push(v >> 2); };
  line(0, 0x40); for (let r = 0; r < R; r++) line(r, 0); line(R - 1, 0x40); l.light.forEach(plain); l.dark.forEach(plain); return Uint8Array.from([...out, ...map, ...attr]);
}
const free = l => Array.from({ length: 32 }, (_, i) => i > 1 && i < 18 && (!l.land || l.land.filter(a => !a.includes(i)).length > l.lines / 2) ? 1 : 0); // slivers with enough water for drops
// the way of a skipped stone, 3 bytes for every refresh: how far to the side, height on the screen, line of the lake if it touches the water
function stone(l, ground) {
  const o = [], last = l.lines - 6, hops = [[0, 0], [17, 0.86], [35, 0.52], [50, 0.27], [61, 0.08]], end = l.from + l.lines, y0 = ground && ground > l.from ? ground - 10 : Math.min(138, end + 14);
  const line = f => 4 + 2 * Math.round((last - 4) * f / 2), y = hops.map(([, f], i) => i ? l.from + line(f) : y0), side = hops.map(([, f], i) => i ? Math.round(22 + 58 * (1 - f)) : 4), high = [9, 13, 8, 4];
  if (!ground) hops.forEach(([, f], i) => { // nobody walks there: from the left over the widest water of each line it touches
    if (!i) return; let best = [2, 17], n = 0; if (l.land) { best = [2, 2]; for (let c = 2; c < 19; c++) { if (c < 18 && !l.land[line(f)].includes(c)) { n++; continue; } if (n > best[1] - best[0]) best = [c - n, c - 1]; n = 0; } }
    side[i] = Math.round((best[0] + (best[1] - best[0]) * [0, 0.15, 0.5, 0.75, 0.95][i]) * 8 + 4); if (i === 1) side[0] = Math.max(0, side[1] - 50);
  });
  for (let i = 0; i < 4; i++) { const [a] = hops[i], [b] = hops[i + 1]; for (let t = a + (i ? 1 : 0); t <= b; t++) { const u = (t - a) / (b - a); o.push([Math.round(side[i] + (side[i + 1] - side[i]) * u), Math.round(y[i] + (y[i + 1] - y[i]) * u - 4 * high[i] * u * (1 - u)) + 16 - 4, t === b ? line(hops[i + 1][1]) : 0]); } }
  return [...o.flat(), 255];
}
// rom: a cartridge from Rom.make or Rom.show with player/demo-lake.bin in front. Gives back the one with the lake
function finish(rom, baked, name, ground) {
  const l = baked.lake, word = a => rom[a] | rom[a + 1] << 8, old = rom.length / BANK; let used = old; while (used > 2 && rom.subarray((used - 1) * BANK, used * BANK).every(v => !v)) used--;
  if (!word(0x3020)) throw new Error('this needs player/demo-lake.bin'); const at = 0x1012, w = Water.binary({ from: l.from, lines: l.lines, still: l.still, land: l.land, at, out: word(0x3022), next: word(0x3024), ie: rom[0x3026], scratch: rom[0x3027], top: rom[0x3028], low: rom[0x3029], page: rom[0x302A], tables: 0x34 });
  if (at + w.code.length > 0x3000) throw new Error('the water program is too long'); let banks = old; while (banks < used + 1) banks *= 2; const o = new Uint8Array(banks * BANK); o.set(rom); o.set(w.code, at); o.set(w.tables, 0x3400);
  ['_lake', '_waves_even', '_waves_odd', '_drop_big', '_drop_mid', '_drop_small'].forEach((n, i) => { o[0x1000 + i * 3] = 0xC3; o[0x1001 + i * 3] = w.labels[n] & 255; o[0x1002 + i * 3] = w.labels[n] >> 8; });
  o[word(0x3020)] = l.from - 3; o[0x3012] = used; o[0x3013] = [0, 127, 63, 31][l.wind]; o[0x3014] = { 16: 6, 24: 14, 32: 22 }[l.lines]; o[0x3015] = l.lines / 2; o.set(data(baked), used * BANK); o.set(free(l), used * BANK + 0x400); o.set(stone(l, ground), used * BANK + 0x420);
  Rom.header(o, name || 'GLOW'); return o;
}
// for your own game: the program for this lake (NAME_water.asm) and what to add to NAME.inc
const water = baked => Water.rgbds({ from: baked.lake.from, lines: baked.lake.lines, still: baked.lake.still, land: baked.lake.land });
const include = (id, baked) => `; the lake: DEF GLOW_LAKE EQU ${baked.lake.from} before glow.asm, then INCLUDE lake.asm and ${id}_water.asm\nASSERT GLOW_LAKE == ${baked.lake.from}\nSECTION "${id} lake",ROMX\n${id}_Lake:: INCBIN "${id}.lake" ; for GlowLakeLoad\n; slivers where drops may fall: ${free(baked.lake).map((v, i) => v ? i : -1).filter(i => i >= 0).join(' ')}\n`;
return { check, mirror, begin, into, show, data, finish, water, include };
});
