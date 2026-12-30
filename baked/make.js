#!/usr/bin/env node
// make.js: from a drawing and lamps to a cartridge that runs, and to files for your own game.
//   node make.js scene.json [folder for the results]
//   node make.js one.png two.png ... [folder]      pictures that are lit already, they share their tiles
//   --time 8     with PNGs or curves: show each for 8 refreshes (60 are a second) and start over. Without it, buttons turn the pages
//   --gbdk       also writes the files for a game in C, made with GBDK-2020
//   --gbstudio   also writes a plugin for GB Studio (it takes the half version by itself), see player/gbstudio/README.md
//   --lake 80,32 with pictures: water with real waves from line 80 on, 32 lines high (in scene.json: "lake", see lake-rom.js)
//                --lake 88,32,banks.png: what is white in that picture stands in front of the water, such as the banks of a pond
//   --half       half the processor time and half the space for colors, a little rougher
//   --report-space  estimate potential tile and look savings without changing the ROM or player (alias: --table-space)
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const fs = require('fs'), path = require('path'), Png = require('./png.js'), Glow = require('./glow.js'), Scene = require('./scene.js'), Rom = require('./rom.js'), LakeRom = require('./lake-rom.js'), Tries = require('./tries.js'), GbStudio = require('./gbstudio.js');
const fail = m => { console.error(m); process.exit(1); };
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const USAGE = [
  'Usage:',
  '  node make.js scene.json [folder]',
  '  node make.js one.png two.png ... [folder]',
  '',
  'Options:',
  '  --time N                       PNGs or curves: N refreshes per look (1 to 255, 0 for manual)',
  '  --lake FROM,LINES[,FRONT.png]  PNG inputs only. Start at FROM, height 16, 24 or 32.',
  '                                 For JSON scenes, set "lake" at the top level.',
  '  --half                         half the processor time and half the space for colors',
  '  --gbdk                         also write files for a game in C with GBDK-2020',
  '  --gbstudio                     also write a plugin for GB Studio (uses --half)',
  '  --report-space                 estimate tile and look savings (alias: --table-space)',
  '                                 ROM bytes and player stay unchanged',
  '  -h, --help                     show this help',
].join('\n');
function parseTime(v) {
  if (v === undefined || !/^\d+$/.test(v) || +v > 255) fail(`--time has to be a whole number from 0 to 255${v === undefined ? '' : `, not "${v}"`}`);
  return +v;
}
function parseLake(spec) {
  if (!spec || spec.startsWith('-')) fail('--lake needs line,height (for example --lake 80,32)');
  const parts = String(spec).split(',');
  if (parts.length > 3 || !/^\d+$/.test(parts[0].trim())) fail(`--lake needs line,height (for example --lake 80,32), not "${spec}"`);
  const from = +parts[0].trim();
  let lines = 32;
  if (parts.length >= 2) {
    if (!/^\d+$/.test(parts[1].trim())) fail(`--lake height has to be a whole number (16, 24 or 32), not "${parts[1]}"`);
    lines = +parts[1].trim();
  }
  if (![16, 24, 32].includes(lines)) fail('a lake is 16, 24 or 32 lines high');
  if (from % 8 || from < 48 || from + lines > 136) fail('a lake starts on line 48, 56, 64 and so on, and ends at line 136 at the latest');
  const front = parts.length === 3 ? parts[2].trim() : '';
  if (parts.length === 3 && !front) fail('--lake needs a file name after the second comma, for example --lake 80,32,banks.png');
  return { from, lines, front: front || null };
}
const rawArgs = process.argv.slice(2), args = [];
let time = 0, water = null, studio = false, halfFlag = false, gbdk = false, reportSpace = false, endOpts = false;
for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (endOpts || !a.startsWith('-')) { args.push(a); continue; }
  if (a === '--') { endOpts = true; continue; }
  if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
  if (a === '--half') halfFlag = true;
  else if (a === '--gbdk') gbdk = true;
  else if (a === '--gbstudio') studio = true;
  else if (a === '--report-space' || a === '--table-space') reportSpace = true;
  else if (a === '--time') time = parseTime(rawArgs[++i]);
  else if (a.startsWith('--time=')) time = parseTime(a.slice(7));
  else if (a === '--lake') water = parseLake(rawArgs[++i]);
  else if (a.startsWith('--lake=')) water = parseLake(a.slice(7));
  else fail(`unknown option: ${a}. Run node make.js --help to see the options`);
}
const half = halfFlag || studio ? { every: 4 } : {};
if (!args.length) fail('node make.js scene.json [folder]   or   node make.js lit1.png lit2.png ... [folder]');
const picture = f => {
  if (!fs.existsSync(f)) fail(`can't find ${f}`);
  if (fs.statSync(f).isDirectory()) fail(`${f} is a folder, not a PNG`);
  let p; try { p = Png.read(fs.readFileSync(f)); } catch (e) { fail(e.message === 'not a PNG file' ? `${f} isn't a PNG. Save it as a PNG of 160x144 dots, or open it in maker.html, which takes any picture` : `${f} can't be read as a PNG: ${e.message}`); }
  if (p.width !== 160 || p.height !== 144) fail(`${f} is ${p.width}x${p.height}, it has to be 160x144`);
  p.alpha.forEach((a, n) => { if (a < 255) for (let q = n * 3; q < n * 3 + 3; q++) p.rgb[q] = Math.round(p.rgb[q] * a / 255); }); // see-through parts lie on black, as in maker.html
  return p;
};
const say = (() => { let last = -1; return f => { const p = Math.round(f * 100); if (p !== last && process.stderr.isTTY) process.stderr.write(`\rbaking ${p}%  `); last = p; if (f === 1 && process.stderr.isTTY) process.stderr.write('\n'); }; })();
const num = Number.isFinite, isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c), toHex = c => typeof c === 'string' ? c : '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
// Warn about likely typos without treating a scene as a closed schema.
// Allow a case change or one insertion, deletion, substitution or adjacent swap.
function nearKey(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
function warnKeys(obj, prefix, keys, f) {
  for (const key of Object.keys(obj)) {
    if (keys.includes(key)) continue;
    // Short keys like "on" are too easy to confuse with unrelated metadata.
    const match = keys.find(k => k.length >= 4 && nearKey(key.toLowerCase(), k.toLowerCase()));
    if (match) console.error(`Warning: ${f} ignores "${prefix}${key}". Did you mean "${prefix}${match}"?`);
  }
}
function validateTrack(keys, isColor, label, f) {
  if (!Array.isArray(keys) || !keys.length) fail(`${label} in ${f} has to be a non-empty list of [time, value] pairs`);
  let prev = -1;
  for (const pair of keys) {
    if (!Array.isArray(pair) || pair.length !== 2) fail(`each keyframe in ${label} of ${f} has to be [time, value]`);
    const [t, v] = pair;
    if (!Number.isSafeInteger(t) || t < 0) fail(`keyframe times in ${label} of ${f} have to be non-negative whole numbers`);
    if (t <= prev) fail(`keyframe times in ${label} of ${f} have to strictly increase`);
    prev = t;
    if (isColor) {
      if (!isHex(v)) fail(`keyframe colors in ${label} of ${f} have to be like "#ff916a"`);
    } else if (!num(v) || v < 0 || v > 1) {
      fail(`keyframe levels in ${label} of ${f} have to be numbers from 0 to 1`);
    }
  }
}
function validateSunCast(sc, label, f) {
  if (!isObj(sc)) fail(`${label} in ${f} has to be an object`);
  warnKeys(sc, 'sunCast.', ['pattern', 'camera', 'placement', 'horizon', 'centre', 'samples', 'pose', 'poseStep', 'ground'], f);
  const rows = sc.pattern;
  if (!Array.isArray(rows) || !rows.length || typeof rows[0] !== 'string' || !rows[0].length) fail(`${label}.pattern in ${f} has to be a non-empty list of equal-length "." and "#" strings`);
  const w = rows[0].length;
  for (const r of rows) if (typeof r !== 'string' || r.length !== w || /[^.#]/.test(r)) fail(`${label}.pattern in ${f} has to be a rectangular grid of "." and "#"`);
  if (!isObj(sc.camera)) fail(`${label}.camera in ${f} has to be an object`);
  warnKeys(sc.camera, 'sunCast.camera.', ['focal', 'height', 'repeat', 'poses'], f);
  for (const k of ['focal', 'height', 'repeat', 'poses']) if (!num(sc.camera[k]) || sc.camera[k] <= 0) fail(`${label}.camera.${k} in ${f} has to be a positive number`);
  if (!Number.isSafeInteger(sc.camera.poses)) fail(`${label}.camera.poses in ${f} has to be a whole number`);
  if (!isObj(sc.placement)) fail(`${label}.placement in ${f} has to be an object`);
  warnKeys(sc.placement, 'sunCast.placement.', ['span', 'depth', 'left', 'position', 'skew', 'rake', 'penumbra'], f);
  for (const k of ['span', 'depth']) if (!num(sc.placement[k]) || sc.placement[k] <= 0) fail(`${label}.placement.${k} in ${f} has to be a positive number`);
  for (const k of ['left', 'position']) if (!num(sc.placement[k])) fail(`${label}.placement.${k} in ${f} has to be a number`);
  for (const k of ['skew', 'rake']) if (sc.placement[k] !== undefined && !num(sc.placement[k])) fail(`${label}.placement.${k} in ${f} has to be a number`);
  if (sc.placement.penumbra !== undefined && (!num(sc.placement.penumbra) || sc.placement.penumbra < 0)) fail(`${label}.placement.penumbra in ${f} has to be a non-negative number`);
  const h = rows.length;
  if (sc.placement.depth / sc.camera.repeat > h / (h + 1) + Number.EPSILON) fail(`${label}.placement.depth in ${f} is too large for camera.repeat (blend crosses period)`);
  if (!Number.isInteger(sc.horizon) || sc.horizon < 0 || sc.horizon > 144) fail(`${label}.horizon in ${f} has to be a whole number from 0 to 144`);
  if (sc.centre !== undefined && !num(sc.centre)) fail(`${label}.centre in ${f} has to be a number`);
  if (sc.samples !== undefined && (!Number.isInteger(sc.samples) || sc.samples < 1 || sc.samples > 16)) fail(`${label}.samples in ${f} has to be a whole number from 1 to 16`);
  if (sc.pose !== undefined && !num(sc.pose)) fail(`${label}.pose in ${f} has to be a number`);
  if (sc.poseStep !== undefined && !num(sc.poseStep)) fail(`${label}.poseStep in ${f} has to be a number`);
  if (sc.ground !== undefined && sc.ground !== null && typeof sc.ground !== 'string') fail(`${label}.ground in ${f} has to be a file name`);
}
function validateCurves(s, f) {
  const hasPerLamp = (s.lamps || []).some(l => l.curve !== undefined);
  if (s.curves !== undefined) {
    if (!isObj(s.curves)) fail(`"curves" in ${f} has to be an object`);
    warnKeys(s.curves, 'curves.', ['frames', 'ambient', 'lamps'], f);
    if (!Number.isInteger(s.curves.frames) || s.curves.frames < 2 || s.curves.frames > 85) fail(`"curves.frames" in ${f} has to be a whole number from 2 to 85`);
    if (s.curves.ambient !== undefined) {
      if (!Array.isArray(s.curves.ambient) || !s.curves.ambient.length) fail(`"curves.ambient" in ${f} has to be a non-empty list of { y, keys }`);
      let prev = -1;
      s.curves.ambient.forEach((st, i) => {
        if (!isObj(st)) fail(`"curves.ambient[${i}]" in ${f} has to be an object`);
        if (!Number.isInteger(st.y) || st.y <= prev || st.y >= 144) fail(`"curves.ambient[${i}].y" in ${f} has to increase strictly within 0 to 143`);
        prev = st.y;
        validateTrack(st.keys, true, `"curves.ambient[${i}].keys"`, f);
      });
    }
    if (s.curves.lamps !== undefined) {
      if (hasPerLamp) fail(`use either "curves.lamps" or per-lamp "curve" in ${f}, not both`);
      const count = (s.lamps || []).length;
      if (!Array.isArray(s.curves.lamps) || s.curves.lamps.length !== count) fail(`"curves.lamps" in ${f} needs exactly one track per lamp (${count})`);
      s.curves.lamps.forEach((keys, i) => validateTrack(keys, false, `"curves.lamps[${i}]"`, f));
    }
  } else if (hasPerLamp) {
    let maxT = -1;
    for (const l of s.lamps || []) if (l.curve) for (const [t] of l.curve) if (t > maxT) maxT = t;
    const derived = maxT + 1;
    if (!Number.isInteger(derived) || derived < 2 || derived > 85) fail(`derived curve frame count (${derived}) in ${f} has to be from 2 to 85; set "curves.frames" explicitly`);
  } else {
    const moving = (s.lamps || []).findIndex(l => l.sunCast && l.sunCast.poseStep);
    if (moving >= 0) fail(`A nonzero "sunCast.poseStep" on lamp ${moving + 1} in ${f} needs "curves.frames" or a per-lamp "curve". Use 0 for a fixed pose.`);
    const missing = (s.lamps || []).findIndex(l => l.sunCast && (!l.spots || !l.spots.length));
    if (missing >= 0) fail(`Interactive sunCast lamp ${missing + 1} in ${f} needs a first spot for the switch. Add "spots": [{"x": 80, "y": 60, "bulb": false}] to the lamp or use "curves.frames" for playback.`);
    if (time > 0) fail(`--time ${time} cannot advance an interactive scene. Omit --time for lamp controls or use PNGs, "curves.frames" or a per-lamp "curve" for timed playback.`);
  }
  if ((s.curves !== undefined || hasPerLamp) && (!s.curves || s.curves.ambient === undefined) && Array.isArray(s.ambient)) {
    let prev = -1;
    for (const st of s.ambient) {
      if (isObj(st)) {
        if (!Number.isInteger(st.y) || st.y <= prev || st.y >= 144) fail(`"ambient" stop y in ${f} has to increase strictly within 0 to 143 when used with curves`);
        prev = st.y;
      }
    }
  }
}
function resolveAmbientStops(s) {
  if (s.curves && s.curves.ambient !== undefined) return s.curves.ambient;
  if (Array.isArray(s.ambient) && s.ambient.length && isObj(s.ambient[0])) return s.ambient.map(st => ({ y: st.y, keys: [[0, toHex(st.color)]] }));
  return [{ y: 0, keys: [[0, toHex(s.ambient || '#404040')]] }];
}
function buildSunCast(sc, at, label) {
  const { sunCast } = require('./sun-cast/index.js');
  const ground = sc.ground ? Uint8Array.from(picture(path.join(at, sc.ground)).rgb.filter((_, i) => i % 3 === 0)) : undefined;
  let cast;
  try { cast = sunCast(sc.pattern, sc.camera, sc.placement); } catch (e) { fail(`${label}: ${e.message}`); }
  const fieldOpts = { horizon: sc.horizon, centre: sc.centre === undefined ? 80 : sc.centre, samples: sc.samples === undefined ? 2 : sc.samples };
  if (ground !== undefined) fieldOpts.ground = ground;
  return { cast, pose: sc.pose === undefined ? 0 : sc.pose, poseStep: sc.poseStep === undefined ? 0 : sc.poseStep, fieldOpts };
}
// a scene file, with a plain word on where a typing mistake is
function sceneFile(f) {
  if (!fs.existsSync(f)) fail(`can't find ${f}`);
  if (fs.statSync(f).isDirectory()) fail(`${f} is a folder, not a scene file`);
  const text = fs.readFileSync(f, 'utf8'); let s;
  try { s = JSON.parse(text); } catch (e) { const at = /position (\d+)/.exec(e.message); fail(`${f} has a typing mistake${at ? ` near line ${text.slice(0, +at[1]).split('\n').length}` : ''}. Often it's a comma too many or a quote missing`); }
  if (!isObj(s)) fail(`${f} has to be a JSON object`);
  warnKeys(s, '', ['name', 'art', 'walls', 'ambient', 'haze', 'ground', 'levels', 'on', 'lamps', 'bake', 'lake', 'curves', 'maker'], f);
  if (typeof s.art !== 'string' || !s.art) fail(`${f} needs "art", the name of your drawing`);
  if (s.walls !== undefined && s.walls !== null && typeof s.walls !== 'string') fail(`"walls" in ${f} has to be a file name`);
  if (s.name !== undefined && typeof s.name !== 'string') fail(`"name" in ${f} has to be text`);
  // a wrong value here would not stop the maker, it would give a picture of garbage
  const hex = c => isHex(c) || Array.isArray(c) && c.length === 3 && c.every(num), a = s.ambient, within = (k, low, high) => { if (s[k] !== undefined && !(num(s[k]) && s[k] >= low && s[k] <= high)) fail(`"${k}" in ${f} has to be a number from ${low} to ${high}`); };
  if (a !== undefined && !hex(a) && !(Array.isArray(a) && a.length && a.every(p => isObj(p) && num(p.y) && hex(p.color)))) fail(`"ambient" in ${f} has to be a color like "#50506c", or a list like [{ "y": 0, "color": "#605c90" }, { "y": 143, "color": "#50506c" }]`);
  within('haze', 0, 1); within('ground', 0, 144);
  if (s.levels !== undefined && !(Array.isArray(s.levels) && s.levels.length > 1 && s.levels.every(v => num(v) && v >= 0 && v <= 1))) fail(`"levels" in ${f} has to be a list of two or more numbers from 0 to 1, for example [0, 0.3, 0.82, 1]`);
  if (s.on !== undefined && !(Array.isArray(s.on) && s.on.every(v => typeof v === 'boolean'))) fail(`"on" in ${f} has to be a list of true or false`);
  if (s.bake !== undefined) {
    if (!isObj(s.bake)) fail(`"bake" in ${f} has to be an object`);
    warnKeys(s.bake, 'bake.', Object.keys(Glow.DEFAULTS), f);
    if (s.bake.every !== undefined && ![2, 4].includes(s.bake.every)) fail(`"bake.every" in ${f} has to be 2 or 4`);
  }
  if (s.lake !== undefined) {
    if (!isObj(s.lake)) fail(`"lake" in ${f} has to be an object`);
    warnKeys(s.lake, 'lake.', ['from', 'lines', 'wind', 'own', 'front'], f);
    for (const k of ['from', 'lines', 'wind', 'own']) if (s.lake[k] !== undefined && !num(s.lake[k])) fail(`"lake.${k}" in ${f} has to be a number`);
    if (s.lake.front !== undefined && s.lake.front !== null && typeof s.lake.front !== 'string') fail(`"lake.front" in ${f} has to be a file name`);
  }
  if (s.lamps !== undefined && !Array.isArray(s.lamps)) fail(`"lamps" in ${f} has to be a list`);
  (s.lamps || []).forEach((l, i) => {
    if (!isObj(l)) fail(`lamp ${i + 1} in ${f} has to be an object`);
    warnKeys(l, `lamps[${i}].`, ['name', 'color', 'power', 'spots', 'field', 'sunCast', 'curve'], f);
    if (l.name !== undefined && typeof l.name !== 'string') fail(`"name" of lamp ${i + 1} in ${f} has to be text`);
    if (typeof l.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(l.color)) fail(`lamp ${i + 1} in ${f} needs a color like "#ffa440"`);
    if (l.sunCast !== undefined) {
      validateSunCast(l.sunCast, `"sunCast" of lamp ${i + 1}`, f);
      if (l.ground !== undefined) console.error(`Warning: lamp ${i + 1} in ${f} ignores "ground" at lamp level. Put "ground" inside "sunCast" for the mask.`);
      if (l.spots !== undefined && !Array.isArray(l.spots)) fail(`"spots" of lamp ${i + 1} in ${f} has to be a list`);
    } else if (!Array.isArray(l.spots) || !l.spots.length) fail(`lamp ${i + 1} in ${f} needs "spots", for example [{ "x": 60, "y": 32, "r": 3 }]`);
    if (l.curve !== undefined) validateTrack(l.curve, false, `"curve" of lamp ${i + 1}`, f);
    // Validate cached fields before any rendering path can use them. JSON arrays are dense.
    const nonnegative = v => num(v) && v >= 0;
    if (l.field !== undefined && (!Array.isArray(l.field) || l.field.length !== Glow.N || !l.field.every(nonnegative))) fail(`"field" of lamp ${i + 1} in ${f} needs ${Glow.N} finite non-negative numbers, one per pixel`);
    if (l.power !== undefined && !nonnegative(l.power)) fail(`"power" of lamp ${i + 1} in ${f} has to be a finite non-negative number`);
    for (const p of l.spots || []) {
      if (!isObj(p) || !num(p.x) || !num(p.y) || (p.r !== undefined && !num(p.r))) fail(`the spots of lamp ${i + 1} in ${f} need numbers for x and y, for example { "x": 60, "y": 32, "r": 3 }`);
      if (p.power !== undefined && !nonnegative(p.power)) fail(`spot "power" of lamp ${i + 1} in ${f} has to be a finite non-negative number`);
      if (p.x < 0 || p.y < 0 || p.x > 159 || p.y > 143) console.error(`lamp ${i + 1} in ${f} hangs outside of the picture, which is 160x144`);
    }
  });
  validateCurves(s, f);
  return s;
}
(async () => { // to the end: the tries run in threads, and this waits for them
const started = Date.now(); let out, baked, pics, name, rom = null, lit = null, looks = null, scene = null, lake = null, curveMode = false;
const player = p => fs.readFileSync(path.join(__dirname, `player/demo${lake ? '-lake' : p}.bin`)), wet = (l, ground) => { if (studio) fail('--gbstudio can not make a lake yet'); if (gbdk) fail('--gbdk can not make a lake yet, only the RGBDS files can'); try { lake = LakeRom.check(l, ground, half.every || (scene && scene.bake && scene.bake.every), scene && scene.lamps); } catch (e) { fail(e.message); } pics = LakeRom.mirror(pics, lake, scene && scene.lamps, looks); };
const bake = async (options, fitOn) => {
  const first = Glow.begin(pics, options, fitOn); baked = Glow.finish(first, await Tries.all(first, n => say(n / (first.tries + 2))), say);
  if (lake) { const water = LakeRom.begin(baked, pics, lake); LakeRom.into(baked, lake, water, await Tries.all(water)); }
};
if (/\.json$/i.test(args[0])) {
  if (water) fail('--lake is for PNG inputs only. In a JSON scene, set "lake": { "from": 80, "lines": 32 } at the top level.');
  scene = sceneFile(args[0]); const at = path.dirname(args[0]); name = path.basename(args[0], path.extname(args[0])); out = args[1] || path.join(at, 'out');
  scene.art = picture(path.join(at, scene.art)).rgb; scene.walls = scene.walls ? picture(path.join(at, scene.walls)).rgb.filter((_, i) => i % 3 === 0) : null;
  curveMode = scene.curves !== undefined || (scene.lamps || []).some(l => l.curve !== undefined);
  const rawLamps = scene.lamps || [];
  const casters = rawLamps.map((l, i) => l.sunCast ? buildSunCast(l.sunCast, at, `"sunCast" of lamp ${i + 1}`) : null);
  const resolvedLamps = rawLamps.map((l, i) => {
    const c = casters[i];
    if (!c) return l;
    let field;
    try { field = c.cast.field(c.pose, c.fieldOpts); } catch (e) { fail(`"sunCast" of lamp ${i + 1}: ${e.message}`); }
    return Object.assign({}, l, { spots: l.spots || [], field });
  });
  if (curveMode) {
    const { lightCurves } = require('./light-curves/index.js');
    const ambientStops = resolveAmbientStops(scene);
    const lampTracks = scene.curves && scene.curves.lamps !== undefined
      ? scene.curves.lamps
      : resolvedLamps.map((l, i) => l.curve !== undefined ? l.curve : [[0, scene.on && scene.on[i] === false ? 0 : 1]]);
    const frames = scene.curves && scene.curves.frames !== undefined
      ? scene.curves.frames
      : Math.max(...lampTracks.flatMap(tr => tr.map(([t]) => t))) + 1;
    let curvesObj;
    try { curvesObj = lightCurves({ ambient: ambientStops, lamps: lampTracks }); } catch (e) { fail(e.message); }
    const baseScene = Object.assign({}, scene, { lamps: resolvedLamps });
    const hasAnimatedSun = casters.some(c => c && c.poseStep !== 0);
    if (hasAnimatedSun) {
      const staticLamps = resolvedLamps.map(l => l.field ? l : Object.assign({}, l, { field: Scene.reach(l, scene.walls) }));
      looks = []; pics = [];
      for (let t = 0; t < frames; t++) {
        const pose = curvesObj.at(t);
        const frameLamps = staticLamps.map((l, i) => {
          const c = casters[i];
          if (!c || c.poseStep === 0) return l;
          let field;
          try { field = c.cast.field(c.pose + t * c.poseStep, c.fieldOpts); } catch (e) { fail(`"sunCast" of lamp ${i + 1}: ${e.message}`); }
          return Object.assign({}, l, { field });
        });
        looks.push(pose.levels);
        pics.push(Scene.light(Object.assign({}, baseScene, { lamps: frameLamps, ambient: pose.ambient })).picture(pose.levels));
      }
    } else {
      let renderFrame;
      try { renderFrame = curvesObj.render(baseScene); } catch (e) { fail(e.message); }
      looks = Array.from({ length: frames }, (_, t) => curvesObj.at(t).levels);
      pics = Array.from({ length: frames }, (_, t) => renderFrame(t));
    }
    scene.lamps = resolvedLamps;
    if (scene.lake) wet(Object.assign({}, scene.lake, { front: scene.lake.front ? picture(path.join(at, scene.lake.front)).rgb.filter((_, i) => i % 3 === 0) : null }), 0);
    const mind = Scene.light(baseScene).mind;
    const some = Math.min(8, pics.length);
    const key = [...new Set(Array.from({ length: some }, (_, i) => Math.round(i * (pics.length - 1) / Math.max(1, some - 1))))];
    await bake(Object.assign({ mind }, scene.bake, half), key);
    rom = Rom.show(player(baked.every), baked, Math.min(255, time), scene.name || name); if (lake) rom = LakeRom.finish(rom, baked, scene.name || name);
  } else {
    scene.levels = scene.levels || [0, 0.3, 0.82, 1];
    if (!resolvedLamps.length || resolvedLamps.length > 4) fail('a scene needs 1 to 4 lamps'); const L = resolvedLamps.length, M = scene.levels.length;
    if (Math.pow(M, L) > 85) fail(`${L} lamps with ${M} levels are ${Math.pow(M, L)} looks, 85 are the most: use fewer levels`);
    scene.lamps = resolvedLamps;
    lit = Scene.light(scene); const steps = Scene.mixes(L, M); looks = steps.map(m => m.map(i => scene.levels[i])); pics = looks.map(m => lit.picture(m));
    if (scene.lake) wet(Object.assign({}, scene.lake, { front: scene.lake.front ? picture(path.join(at, scene.lake.front)).rgb.filter((_, i) => i % 3 === 0) : null }), scene.ground === undefined ? 128 : scene.ground);
    // the tiles are made for the dark, every lamp alone, pairs, and all together
    const full = steps.map((m, i) => m.every(v => v === 0 || v === M - 1) ? i : -1).filter(i => i >= 0); await bake(Object.assign({ mind: lit.mind }, scene.bake, half), full);
    rom = Rom.make(player(baked.every), scene, lit, looks, baked); if (lake) rom = LakeRom.finish(rom, baked, scene.name, scene.ground === undefined ? 128 : scene.ground);
  }
} else {
  args.forEach((a, i) => { if (!/\.png$/i.test(a) && (i < args.length - 1 || !i || /\.(jpe?g|webp|gif|bmp)$/i.test(a))) picture(a); }); // only the last one can be a folder
  const files = args.filter(a => /\.png$/i.test(a)); if (files.length > 255) fail('255 pictures are the most'); name = path.basename(files[0], path.extname(files[0])); out = args.find(a => !/\.png$/i.test(a)) || path.join(path.dirname(files[0]), 'out');
  pics = files.map(f => Float32Array.from(picture(f).rgb, v => v / 255)); if (water) wet({ from: water.from, lines: water.lines, front: water.front ? picture(water.front).rgb.filter((_, i) => i % 3 === 0) : null }); const some = Math.min(8, pics.length); await bake(half, [...new Set(Array.from({ length: some }, (_, i) => Math.round(i * (pics.length - 1) / Math.max(1, some - 1))))]);
  rom = Rom.show(player(baked.every), baked, Math.min(255, time), name); if (lake) rom = LakeRom.finish(rom, baked, name);
}
const sceneInfo = curveMode ? null : scene;
fs.mkdirSync(out, { recursive: true }); const save = (f, d) => { fs.writeFileSync(path.join(out, f), d); console.log(`  ${f}  ${d.length} bytes`); }, id = name.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)/, '_'); // a label can't start with a digit
console.log(`${out}:`);
save(`${name}.gbc`, rom);
const tiles = Glow.tiles(baked); save(`${id}.tiles`, tiles);
const all = Buffer.concat(baked.colors.map((_, i) => Buffer.from(Glow.colors(baked, i)))); save(`${id}.looks`, all);
if (lit) save(`${id}.walker`, Rom.walker(lit, looks, scene.ground || 128));
if (lake) { save(`${id}.lake`, LakeRom.data(baked)); save(`${id}_water.asm`, Buffer.from(LakeRom.water(baked))); }
save(`${id}.inc`, Buffer.from(Rom.include(id, baked, Rom.note(pics.length, sceneInfo)) + (lake ? LakeRom.include(id, baked) : '')));
if (gbdk) { const files = Rom.gbdk(id, baked, Rom.note(pics.length, sceneInfo), path.basename(path.resolve(out))); for (const f in files) save(f, Buffer.from(files[f])); }
if (studio) {
  const studioId = (scene && scene.name || id).trim().replace(/[^A-Za-z0-9]+/g, '_').slice(0, 16).replace(/^_+|_+$/g, '') || 'Glow';
  const files = GbStudio.files(studioId, baked, pics, sceneInfo, Png.write);
  for (const f in files) { fs.mkdirSync(path.join(out, 'plugins', path.dirname(f)), { recursive: true }); save(path.join('plugins', f), Buffer.from(files[f])); }
  fs.cpSync(path.join(__dirname, 'player/gbstudio/lamplit'), path.join(out, 'plugins/lamplit'), { recursive: true }); console.log('  plugins/lamplit');
}
// for looking at: wanted on top, what the console shows below
const show = sceneInfo ? [...new Set([0, ...scene.lamps.map((_, i) => (scene.levels.length - 1) * Math.pow(scene.levels.length, i)), pics.length - 1])] : curveMode && pics.length >= 4 ? [...new Set([0, Math.round((pics.length - 1) / 3), Math.round((pics.length - 1) * 2 / 3), pics.length - 1])] : [...new Set([0, pics.length >> 1, pics.length - 1])], sheet = new Uint8Array(show.length * 164 * 292 * 3), SW = show.length * 164; let err = 0;
show.forEach((k, c) => [Uint8Array.from(pics[k], v => Math.round(v * 255)), LakeRom.show(Glow, baked, k)].forEach((p, r) => { for (let y = 0; y < 144; y++) sheet.set(p.subarray(y * 480, y * 480 + 480), ((r * 148 + y) * SW + c * 164) * 3); }));
show.forEach(k => { const g = LakeRom.show(Glow, baked, k), w = pics[k]; for (let y = 0; y < 144; y += 4) for (let x = 0; x < 160; x += 4) for (let q = 0; q < 3; q++) { let d = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const n = ((y + j) * 160 + x + i) * 3 + q; d += g[n] - w[n] * 255; } err += Math.abs(d / 16); } }); err /= show.length * 4320;
save('preview.png', Png.write(SW, 292, sheet));
console.log(`${pics.length} looks, ${tiles.length + all.length} bytes for .tiles + .looks, ${rom.length} bytes for the .gbc file, ${((Date.now() - started) / 1000).toFixed(1)} seconds. Average color error ${err.toFixed(1)} of 255 ${err < 2.5 ? '(very close)' : err < 4 ? '(good, look at the preview)' : '(rough: try fewer different colors in one spot, or fewer lamps)'}`);
if (reportSpace) {
  const TableSpace = require('./table-space/index.js');
  const space = TableSpace.summary(TableSpace.plan([{ tiles, looks: all }]));
  const pct = (space.saved * 100 / space.raw).toFixed(1);
  console.log('Potential savings for .tiles and .looks only. ROM bytes and player stay unchanged.');
  console.log(`table-space: ${space.raw} raw bytes -> ${space.stored} stored bytes (${space.saved} saved, ${pct}%). Tiles: mode ${space.tiles.mode}, ${space.tiles.raw} -> ${space.tiles.stored} (${space.tiles.saved} saved). Looks: mode ${space.looks.mode}, ${space.looks.raw} -> ${space.looks.stored} (${space.looks.saved} saved).`);
}
if (pics.length === 1) console.log('A single picture whose light never changes may look as good or better with png2hicolorgb: https://github.com/bbbbbr/png2hicolorgb');
})();
