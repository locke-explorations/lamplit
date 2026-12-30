// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Plays the five scenes in the emulator, with and without the light part. With a toolchain it also builds them:
// RGBDS must give the same bytes as the finished .gbc files, and the C versions must look the same.
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/scenes/test_scenes.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const run = require('node:util').promisify(require('node:child_process').execFile);
const HERE = __dirname, KIT = path.dirname(HERE), scenes = JSON.parse(fs.readFileSync(path.join(HERE, 'scenes.json'), 'utf8'));
const { RGBDS, GBDK_HOME } = process.env, FRAMES = 600, BAR = 136 * 160 * 4;

let core;
function play(rom, light, keys) { // the pictures at a few moments
  const gb = core({ light }); gb.load(rom, 1);
  const shots = [];
  for (let f = 1; f <= FRAMES; f++) {
    gb.setKeys(keys(f)); gb.frame();
    if (f == 30 || f % 100 == 0) shots.push({ f, lit: gb.lit(), plain: gb.plain(), isLit: light && gb.isLit(), table: light && gb.getTable() });
  }
  gb.free();
  return shots;
}
const different = (a, b, to = a.length) => { let n = 0; for (let i = 0; i < to; i += 4) n += a[i] != b[i] || a[i + 1] != b[i + 1] || a[i + 2] != b[i + 2]; return n; };
const still = () => 0, tapA = f => f % 60 < 4 ? 16 : 0, right = () => 1, left = () => 2;
// A opens the jar in fireflies, so there it is pressed at the end of a walk that catches some
const walk = f => [1, 4, 2, 8][(f / 70 | 0) % 4], walkThenA = f => walk(f) | (f > 400 ? tapA(f) : 0);

function check(id, rom) {
  const lit = play(rom, true, still), dark = play(rom, false, still);
  lit.forEach((s, i) => {
    assert(s.isLit, `${id}: the light is off at ${s.f}`);
    assert(different(s.lit, s.plain, BAR) > 15000, `${id}: the light changes too little at ${s.f}`);
    assert(s.lit.subarray(BAR).every((v, k) => Math.abs(v - s.plain[BAR + k]) < 6), `${id}: the text isn't plain at ${s.f}`); // the console rounds a little
    // the same game without the light part, never more than a few moving sprites apart
    assert(different(s.plain, dark[i].lit) < 700, `${id}: another picture without the light part at ${s.f}: ${different(s.plain, dark[i].lit)}`);
    assert(new Set(new Uint32Array(dark[i].lit.slice().buffer)).size > 12, `${id}: too few colors at ${s.f}`);
  });
  assert(lit.some((s, i) => i && different(s.lit, lit[i - 1].lit) > 1000), id + ': the light stands still');
  const jar = id == 'fireflies', a = jar ? walkThenA : tapA;
  for (const [name, keys] of [['A', a], ['right', right], ['left', left]]) {
    const there = play(rom, true, keys), here = play(rom, false, keys), base = jar && name == 'A';
    const with_ = base ? play(rom, true, walk) : lit, without = base ? play(rom, false, walk) : dark;
    assert(there.some((s, i) => different(s.plain, with_[i].plain) > 20 || different(s.lit, with_[i].lit) > 2000), `${id}: ${name} does nothing`);
    assert(here.some((s, i) => different(s.lit, without[i].lit) > 12), `${id}: ${name} does nothing without the light part`);
  }
  if (id == 'fireworks') { // a child presses A as fast as it goes: shells still have to burst
    const calm = play(rom, true, f => f % 6 < 3 ? 16 : 0), sky = s => { let n = 0; for (let i = 0; i < 60 * 160 * 4; i += 4) n += s.lit[i] + s.lit[i + 1] + s.lit[i + 2] > s.plain[i] + s.plain[i + 1] + s.plain[i + 2]; return n; };
    assert(calm.filter(s => sky(s) > 1500).length >= 3, 'fireworks: no burst while A is pressed quickly');
  }
  return lit;
}

function one({ id, rgbds, gbdk }) {
  const rom = new Uint8Array(fs.readFileSync(path.join(HERE, id, id + '.gbc')));
  const shots = check(id, rom), said = ['plays'];
  if (rgbds) { assert(Buffer.from(rom).equals(Buffer.from(rgbds)), id + ': RGBDS builds other bytes'); said.push('RGBDS builds the same bytes'); }
  if (gbdk) {
    const c = check(id, gbdk), most = Math.max(...c.map((s, i) => different(s.plain, shots[i].plain)));
    assert(most < 900, `${id}: the C version looks different: ${most} dots`); said.push(`C plays, at most ${most} of 23,040 dots apart`);
  }
  return `ok  ${id}: ${said.join(', ')}`;
}

const worker = data => new Promise((yes, no) => new Worker(__filename, { workerData: data }).on('message', yes).on('error', no));

(async () => {
  if (!isMainThread) {
    core = await require('../../emulator/core/lightcore.js')();
    return parentPort.postMessage(one(workerData));
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'scenes-')), built = {};
  try {
    for (const { id, files } of scenes) for (const f of files) assert(fs.existsSync(path.join(HERE, id, f)), `scenes.json names ${id}/${f}`);
    if (RGBDS !== undefined || GBDK_HOME) {
      for (const d of ['gbdk', 'rgbds', 'scenes', 'example']) fs.cpSync(path.join(KIT, d), path.join(temp, 'kit', d), { recursive: true });
      // C games are built with GBDK only on the PATH, as somebody would who has never heard of GBDK_HOME
      const found = { ...process.env, PATH: `${path.join(path.resolve(GBDK_HOME || '.'), 'bin')}:${process.env.PATH}` }; delete found.GBDK_HOME;
      const make = async (id, kit, setting) => {
        const dir = path.join(temp, 'kit/scenes', id, kit);
        if (kit == 'gbdk') { // GBDK_HOME goes first when somebody gives it
          const { stdout } = await run('make', ['-n', '-B', 'GBDK_HOME=/some/gbdk'], { cwd: dir, env: found });
          assert(stdout.includes('/some/gbdk/bin/lcc -Wm-yC'), `${id}: GBDK_HOME is ignored`);
        }
        const { stderr } = await run('make', kit == 'gbdk' ? ['-s', '-B'] : ['-s', setting], { cwd: dir, env: kit == 'gbdk' ? found : process.env });
        assert(!/warning/i.test(stderr), `${id} ${kit}: ${stderr}`);
        built[id + kit] = new Uint8Array(fs.readFileSync(path.join(dir, id + '.gbc')));
      };
      const jobs = [];
      for (const { id } of scenes) {
        if (RGBDS !== undefined) jobs.push(make(id, 'rgbds', 'RGBDS=' + RGBDS));
        if (GBDK_HOME) jobs.push(make(id, 'gbdk'));
      }
      if (GBDK_HOME) jobs.push(run('make', ['-s', '-B'], { cwd: path.join(temp, 'kit/example/gbdk'), env: found }));
      await Promise.all(jobs);
    }
    if (RGBDS === undefined) console.log('--  RGBDS: not given, so nothing was built with it');
    if (!GBDK_HOME) console.log('--  GBDK_HOME: not given, so nothing was built with it');
    for (const line of await Promise.all(scenes.map(({ id }) => worker({ id, rgbds: built[id + 'rgbds'], gbdk: built[id + 'gbdk'] })))) console.log(line);
  } finally { fs.rmSync(temp, { recursive: true }); }
})().catch(e => {
  if (!isMainThread) throw e;
  console.error(e.message || e); if (e.stderr) console.error(e.stderr); process.exitCode = 1; });
