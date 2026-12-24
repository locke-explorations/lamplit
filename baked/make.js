#!/usr/bin/env node
// make.js: from a drawing and lamps to a cartridge that runs, and to files for your own game.
//   node make.js scene.json [folder for the results]
//   node make.js one.png two.png ... [folder]      pictures that are lit already, they share their tiles
//   --time 8     with pictures: show each for 8 refreshes (60 are a second) and start over. Without it, buttons turn the pages
//   --gbdk       also writes the files for a game in C, made with GBDK-2020
//   --gbstudio   also writes a plugin for GB Studio (it takes the half version by itself), see player/gbstudio/README.md
//   --lake 80,32 with pictures: water with real waves from line 80 on, 32 lines high (in scene.json: "lake", see lake-rom.js)
//                --lake 88,32,banks.png: what is white in that picture stands in front of the water, such as the banks of a pond
//   --half       half the processor time and half the space for colors, a little rougher
// SPDX-License-Identifier: MIT
'use strict';
const fs = require('fs'), path = require('path'), Png = require('./png.js'), Glow = require('./glow.js'), Scene = require('./scene.js'), Rom = require('./rom.js'), LakeRom = require('./lake-rom.js'), GbStudio = require('./gbstudio.js');
const args = process.argv.slice(2), option = f => { const i = args.indexOf(f); return i < 0 ? 0 : args.splice(i, /time|lake/.test(f) ? 2 : 1)[/time|lake/.test(f) ? 1 : 0]; }, time = +option('--time'), water = option('--lake'), studio = option('--gbstudio'), half = option('--half') || studio ? { every: 4 } : {}, gbdk = option('--gbdk'), fail = m => { console.error(m); process.exit(1); };
if (!args.length) fail('node make.js scene.json [folder]   or   node make.js lit1.png lit2.png ... [folder]');
const picture = f => { if (!fs.existsSync(f)) fail(`can't find ${f}`); let p; try { p = Png.read(fs.readFileSync(f)); } catch (e) { fail(e.message === 'not a PNG file' ? `${f} isn't a PNG. Save it as a PNG of 160x144 dots, or open it in maker.html, which takes any picture` : `${f} can't be read as a PNG: ${e.message}`); } if (p.width !== 160 || p.height !== 144) fail(`${f} is ${p.width}x${p.height}, it has to be 160x144`); return p; };
const say = (() => { let last = -1; return f => { const p = Math.round(f * 100); if (p !== last && process.stderr.isTTY) process.stderr.write(`\rbaking ${p}%  `); last = p; if (f === 1 && process.stderr.isTTY) process.stderr.write('\n'); }; })();
// a scene file, with a plain word on where a typing mistake is
function sceneFile(f) {
  if (!fs.existsSync(f)) fail(`can't find ${f}`);
  const text = fs.readFileSync(f, 'utf8'); let s;
  try { s = JSON.parse(text); } catch (e) { const at = /position (\d+)/.exec(e.message); fail(`${f} has a typing mistake${at ? ` near line ${text.slice(0, +at[1]).split('\n').length}` : ''}. Often it's a comma too many or a quote missing`); }
  if (!s.art) fail(`${f} needs "art", the name of your drawing`);
  // a wrong value here would not stop the maker, it would give a picture of garbage
  const num = Number.isFinite, hex = c => /^#[0-9a-f]{6}$/i.test(c) || Array.isArray(c) && c.length === 3 && c.every(num), a = s.ambient, within = (k, low, high) => { if (s[k] !== undefined && !(num(s[k]) && s[k] >= low && s[k] <= high)) fail(`"${k}" in ${f} has to be a number from ${low} to ${high}`); };
  if (a !== undefined && !hex(a) && !(Array.isArray(a) && a.length && a.every(p => p && num(p.y) && hex(p.color)))) fail(`"ambient" in ${f} has to be a color like "#50506c", or a list like [{ "y": 0, "color": "#605c90" }, { "y": 143, "color": "#50506c" }]`);
  within('haze', 0, 1); within('ground', 0, 144); if (s.levels !== undefined && !(Array.isArray(s.levels) && s.levels.length > 1 && s.levels.every(v => num(v) && v >= 0 && v <= 1))) fail(`"levels" in ${f} has to be a list of two or more numbers from 0 to 1, for example [0, 0.3, 0.82, 1]`);
  (s.lamps || []).forEach((l, i) => { if (!/^#[0-9a-f]{6}$/i.test(l.color)) fail(`lamp ${i + 1} in ${f} needs a color like "#ffa440"`); if (!l.spots || !l.spots.length) fail(`lamp ${i + 1} in ${f} needs "spots", for example [{ "x": 60, "y": 32, "r": 3 }]`);
    if (l.power !== undefined && !num(l.power)) fail(`"power" of lamp ${i + 1} in ${f} has to be a number`);
    for (const p of l.spots) { if (!p || !num(p.x) || !num(p.y) || ['r', 'power'].some(k => p[k] !== undefined && !num(p[k]))) fail(`the spots of lamp ${i + 1} in ${f} need numbers for x and y, for example { "x": 60, "y": 32, "r": 3 }`); if (p.x < 0 || p.y < 0 || p.x > 159 || p.y > 143) console.error(`lamp ${i + 1} in ${f} hangs outside of the picture, which is 160x144`); } });
  return s;
}
const started = Date.now(); let out, baked, pics, name, rom = null, lit = null, looks = null, scene = null, lake = null;
const player = p => fs.readFileSync(path.join(__dirname, `player/demo${lake ? '-lake' : p}.bin`)), wet = (l, ground) => { if (studio) fail('--gbstudio can not make a lake yet'); try { lake = LakeRom.check(l, ground, half.every, scene && scene.lamps); } catch (e) { fail(e.message); } pics = LakeRom.mirror(pics, lake, scene && scene.lamps, looks); };
if (/\.json$/i.test(args[0])) {
  scene = sceneFile(args[0]); const at = path.dirname(args[0]); name = path.basename(args[0], path.extname(args[0])); out = args[1] || path.join(at, 'out');
  scene.art = picture(path.join(at, scene.art)).rgb; scene.walls = scene.walls ? picture(path.join(at, scene.walls)).rgb.filter((_, i) => i % 3 === 0) : null; scene.levels = scene.levels || [0, 0.3, 0.82, 1];
  if (!scene.lamps || !scene.lamps.length || scene.lamps.length > 4) fail('a scene needs 1 to 4 lamps'); const L = scene.lamps.length, M = scene.levels.length;
  if (Math.pow(M, L) > 85) fail(`${L} lamps with ${M} levels are ${Math.pow(M, L)} looks, 85 are the most: use fewer levels`);
  lit = Scene.light(scene); const steps = Scene.mixes(L, M); looks = steps.map(m => m.map(i => scene.levels[i])); pics = looks.map(m => lit.picture(m));
  if (scene.lake) wet(Object.assign({}, scene.lake, { front: scene.lake.front ? picture(path.join(at, scene.lake.front)).rgb.filter((_, i) => i % 3 === 0) : null }), scene.ground === undefined ? 128 : scene.ground);
  // the tiles are made for the dark, every lamp alone, pairs, and all together
  const full = steps.map((m, i) => m.every(v => v === 0 || v === M - 1) ? i : -1).filter(i => i >= 0); baked = Glow.bake(pics, Object.assign({ mind: lit.mind }, scene.bake, half), full, say); if (lake) LakeRom.into(baked, pics, lake);
  rom = Rom.make(player(baked.every), scene, lit, looks, baked); if (lake) rom = LakeRom.finish(rom, baked, scene.name, scene.ground === undefined ? 128 : scene.ground);
} else {
  args.forEach((a, i) => { if (!/\.png$/i.test(a) && (i < args.length - 1 || !i || /\.(jpe?g|webp|gif|bmp)$/i.test(a))) picture(a); }); // only the last one can be a folder
  const files = args.filter(a => /\.png$/i.test(a)); name = path.basename(files[0], path.extname(files[0])); out = args.find(a => !/\.png$/i.test(a)) || path.join(path.dirname(files[0]), 'out');
  pics = files.map(f => Float32Array.from(picture(f).rgb, v => v / 255)); if (water) { const [from, lines, front] = String(water).split(','); wet({ from: +from, lines: +lines || 32, front: front ? picture(front).rgb.filter((_, i) => i % 3 === 0) : null }); } const some = Math.min(8, pics.length); baked = Glow.bake(pics, half, [...new Set(Array.from({ length: some }, (_, i) => Math.round(i * (pics.length - 1) / Math.max(1, some - 1))))], say); if (lake) LakeRom.into(baked, pics, lake);
  rom = Rom.show(player(baked.every), baked, Math.min(255, time), name); if (lake) rom = LakeRom.finish(rom, baked, name);
}
if (gbdk && lake) fail('--gbdk can not make a lake yet, only the RGBDS files can');
fs.mkdirSync(out, { recursive: true }); const save = (f, d) => { fs.writeFileSync(path.join(out, f), d); console.log(`  ${f}  ${d.length} bytes`); }, id = name.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)/, '_'); // a label can't start with a digit
console.log(`${out}:`);
save(`${name}.gbc`, rom);
save(`${id}.tiles`, Glow.tiles(baked)); 
const all = Buffer.concat(baked.colors.map((_, i) => Buffer.from(Glow.colors(baked, i)))); save(`${id}.looks`, all);
if (lit) save(`${id}.walker`, Rom.walker(lit, looks, scene.ground || 128));
if (lake) { save(`${id}.lake`, LakeRom.data(baked)); save(`${id}_water.asm`, Buffer.from(LakeRom.water(baked))); }
save(`${id}.inc`, Buffer.from(Rom.include(id, baked, Rom.note(pics.length, scene)) + (lake ? LakeRom.include(id, baked) : '')));
if (gbdk) { const files = Rom.gbdk(id, baked, Rom.note(pics.length, scene), path.basename(path.resolve(out))); for (const f in files) save(f, Buffer.from(files[f])); }
if (studio) {
  const files = GbStudio.files((scene && scene.name || id).replace(/[^A-Za-z0-9_]/g, '_'), baked, pics, scene, Png.write);
  for (const f in files) { fs.mkdirSync(path.join(out, 'plugins', path.dirname(f)), { recursive: true }); save(path.join('plugins', f), Buffer.from(files[f])); }
  fs.cpSync(path.join(__dirname, 'player/gbstudio/lamplit'), path.join(out, 'plugins/lamplit'), { recursive: true }); console.log('  plugins/lamplit');
}
// for looking at: wanted on top, what the console shows below
const show = scene ? [...new Set([0, ...scene.lamps.map((_, i) => (scene.levels.length - 1) * Math.pow(scene.levels.length, i)), pics.length - 1])] : [...new Set([0, pics.length >> 1, pics.length - 1])], sheet = new Uint8Array(show.length * 164 * 292 * 3), SW = show.length * 164; let err = 0;
show.forEach((k, c) => [Uint8Array.from(pics[k], v => Math.round(v * 255)), LakeRom.show(Glow, baked, k)].forEach((p, r) => { for (let y = 0; y < 144; y++) sheet.set(p.subarray(y * 480, y * 480 + 480), ((r * 148 + y) * SW + c * 164) * 3); }));
show.forEach(k => { const g = LakeRom.show(Glow, baked, k), w = pics[k]; for (let y = 0; y < 144; y += 4) for (let x = 0; x < 160; x += 4) for (let q = 0; q < 3; q++) { let d = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const n = ((y + j) * 160 + x + i) * 3 + q; d += g[n] - w[n] * 255; } err += Math.abs(d / 16); } }); err /= show.length * 4320;
save('preview.png', Png.write(SW, 292, sheet));
console.log(`${pics.length} looks, ${((6120 + all.length) / 1024).toFixed(0)} KB of cartridge space, ${((Date.now() - started) / 1000).toFixed(1)} seconds. Average color error ${err.toFixed(1)} of 255 ${err < 2.5 ? '(very close)' : err < 4 ? '(good, look at the preview)' : '(rough: try fewer different colors in one spot, or fewer lamps)'}`);
if (pics.length === 1) console.log('A single picture whose light never changes may look as good or better with png2hicolorgb: https://github.com/bbbbbr/png2hicolorgb');
