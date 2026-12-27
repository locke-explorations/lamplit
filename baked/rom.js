// rom.js: puts a baked scene behind the demo program and gives back a whole cartridge. Runs in Node and in a browser.
// SPDX-License-Identifier: MIT
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./glow.js'), require('./scene.js')); else root.Rom = make(root.Glow, root.Scene); })(this, function (Glow, Scene) {
'use strict';
const BANK = 0x4000;
// all looks, packed: { banks: [Uint8Array(16384)], table: [[bank, address]] }, the first of them in bank `from`
function pack(baked, from) {
  const size = Glow.steps(baked.every) * 32, per = Math.floor(BANK / size), banks = [], table = [];
  baked.colors.forEach((_, i) => { const b = Math.floor(i / per), o = i % per * size; if (!banks[b]) banks[b] = new Uint8Array(BANK); banks[b].set(Glow.colors(baked, i), o); table.push([from + b, BANK + o]); });
  return { banks, table };
}
// the walker's colors: 20 places along the ground for every look, 3 colors each
function walker(lit, looks, ground, coat) {
  const o = new Uint8Array(looks.length * 120), c = coat || [[70, 46, 60], [190, 60, 56], [255, 214, 170]], y = Math.max(0, Math.min(143, ground - 8));
  looks.forEach((m, i) => { for (let x = 0; x < 20; x++) { const l = lit.at(m, x * 8 + 4, y); c.forEach((rgb, k) => { let v = 0; rgb.forEach((z, q) => { v |= Math.min(31, Math.round(Scene.shown(Scene.linear(z / 255) * Math.min(4, l[q] * 1.1 + 0.02)) * 31)) << 5 * q; }); o[(i * 20 + x) * 6 + k * 2] = v & 255; o[(i * 20 + x) * 6 + k * 2 + 1] = v >> 8; }); } });
  return o;
}
// program: demo.bin. scene as for scene.js, plus levels, ground, on (which lamps burn at the start) and name
function make(program, scene, lit, looks, baked) {
  const p = pack(baked, 2), L = scene.lamps.length, M = scene.levels.length; if (looks.length * 120 + 6120 > BANK) throw new Error('too many looks for the walker: fewer lamps or levels');
  let banks = 2; while (banks < 2 + p.banks.length) banks *= 2;
  const rom = new Uint8Array(banks * BANK); rom.set(program.subarray(0, BANK)); rom.set(Glow.tiles(baked), BANK); rom.set(walker(lit, looks, scene.ground || 128), BANK + 6120);
  p.banks.forEach((b, i) => rom.set(b, (2 + i) * BANK));
  rom[0x3000] = L; rom[0x3001] = M; rom[0x3002] = scene.ground === undefined ? 128 : scene.ground; rom[0x3003] = (scene.on || scene.lamps.map((_, i) => i === 0)).reduce((a, v, i) => a | (v ? 1 << i : 0), 0);
  scene.lamps.forEach((l, i) => { rom[0x3004 + i] = Math.max(0, Math.min(159, Math.round(l.spots[0].x))); rom[0x3008 + i] = Math.pow(M, i); }); const w = BANK + 6120; rom[0x3010] = w & 255; rom[0x3011] = w >> 8;
  p.table.forEach(([b, a], i) => { rom[0x3100 + i * 3] = b; rom[0x3101 + i * 3] = a & 255; rom[0x3102 + i * 3] = a >> 8; });
  header(rom, scene.name || 'GLOW'); return rom;
}
// pictures that are lit already, up to 255, shown one after the other: each for `every` refreshes (60 are a second), 0: only with the buttons
function show(program, baked, every, name) {
  const p = pack(baked, 2), n = baked.colors.length; if (n > 255) throw new Error('255 pictures are the most'); let banks = 2; while (banks < 2 + p.banks.length) banks *= 2;
  const rom = new Uint8Array(banks * BANK); rom.set(program.subarray(0, BANK)); rom.set(Glow.tiles(baked), BANK); p.banks.forEach((b, i) => rom.set(b, (2 + i) * BANK)); rom[0x3001] = n; rom[0x3003] = every;
  p.table.forEach(([b, a], i) => { rom[0x3100 + i * 3] = b; rom[0x3101 + i * 3] = a & 255; rom[0x3102 + i * 3] = a >> 8; }); header(rom, name || 'GLOW'); return rom;
}
function header(rom, name) {
  const t = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 11); for (let i = 0; i < 15; i++) rom[0x134 + i] = i < t.length ? t.charCodeAt(i) : 0;
  rom[0x143] = 0xC0; rom[0x144] = rom[0x145] = 0x30; rom[0x146] = 0; rom[0x147] = 0x19; rom[0x148] = Math.log2(rom.length / 0x8000); rom[0x149] = 0; rom[0x14A] = 1; rom[0x14B] = 0x33; rom[0x14C] = 0;
  let c = 0; for (let i = 0x134; i < 0x14D; i++) c = (c - rom[i] - 1) & 255; rom[0x14D] = c; rom[0x14E] = rom[0x14F] = 0; let g = 0; for (const v of rom) g = (g + v) & 65535; rom[0x14E] = g >> 8; rom[0x14F] = g & 255;
}
// the file to INCLUDE in a game written with RGBDS. id: a name for the labels, note: a line on what the looks are
function include(id, baked, note) {
  const n = baked.colors.length, size = Glow.steps(baked.every) * 32, per = Math.floor(BANK / size), part = i => `${id}_Looks${Math.floor(i / per)}`;
  let asm = `; made by Lamplit's maker. INCLUDE this once, after glow.asm.\n; ${note}\nASSERT GLOW_P == ${baked.every}\nSECTION "${id} tiles",ROMX[$4000]\n${id}_Tiles:: INCBIN "${id}.tiles"\n`;
  for (let i = 0; i < n; i += per) asm += `SECTION "${id} looks ${i / per}",ROMX\n${part(i)}: INCBIN "${id}.looks",${i * size},${Math.min(per, n - i) * size}\n`;
  asm += `DEF ${id}_COUNT EQU ${n}\nSECTION "${id} look table",ROM0\n${id}_Look:: ; 3 bytes for each look, for GlowLook\n`; for (let i = 0; i < n; i++) asm += `    db BANK(${part(i)})\n    dw ${part(i)}+${i % per * size}\n`;
  return asm;
}
// the same for GBDK-2020: files to add to a project, built from the folder above `dir`. The linker spreads them over the banks (-autobank)
function gbdk(id, baked, note, dir) {
  const n = baked.colors.length, size = Glow.steps(baked.every) * 32, per = Math.floor(BANK / size), parts = Math.ceil(n / per), out = {};
  const data = (label, file, from, count) => `;; made by Lamplit's maker\n\t.module ${label}\n\t.globl _${label}, ___bank_${label}\n___bank_${label} == 255\n\t.area _CODE_255\n_${label}::\n\t.incbin "${dir}/${file}"${count ? `,${from},${count}` : ''}\n`;
  out[`${id}_tiles.s`] = data(`${id}_tiles`, `${id}.tiles`); for (let i = 0; i < parts; i++) out[`${id}_looks${i}.s`] = data(`${id}_looks${i}`, `${id}.looks`, i * per * size, Math.min(per, n - i * per) * size);
  let t = `;; made by Lamplit's maker: bank and address of every look\n\t.module ${id}_look\n\t.globl _${id}_look` + Array.from({ length: parts }, (_, i) => `, _${id}_looks${i}, ___bank_${id}_looks${i}`).join('') + `\n\t.area _CODE\n_${id}_look::\n`;
  for (let i = 0; i < n; i++) t += `\t.db ___bank_${id}_looks${Math.floor(i / per)}\n\t.dw _${id}_looks${Math.floor(i / per)}+${i % per * size}\n`; out[`${id}_look.s`] = t;
  const U = id.toUpperCase();
  out[`${id}.h`] = `// made by Lamplit's maker. ${note}\n${baked.every === 2 ? '' : `// Set GLOW_P in glow.s to ${baked.every} for this scene.\n`}#ifndef ${U}_H\n#define ${U}_H\n#include <gb/gb.h>\n#include "glow.h"\n#define ${U}_LOOKS ${n}\nextern const uint8_t ${id}_tiles[];\nBANKREF_EXTERN(${id}_tiles)\nextern const glow_look_t ${id}_look[${U}_LOOKS];\n#endif\n`;
  return out;
}
const note = (count, scene) => `${count} look${count > 1 ? 's' : ''}` + (scene ? `, ${scene.lamps.length} lamp${scene.lamps.length > 1 ? 's' : ''} with ${scene.levels.length} levels: look = ` + scene.lamps.map((l, i) => `${l.name || 'lamp ' + (i + 1)}${i ? ' * ' + Math.pow(scene.levels.length, i) : ''}`).join(' + ') : '');
return { pack, walker, make, show, header, include, gbdk, note };
});
