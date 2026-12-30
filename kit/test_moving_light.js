// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// A light that moves, from the light editor to a finished game, for both toolkits. In a browser it lets the garden's lamp
// burn like a fire and the moth glow like a firefly, and downloads everything. It pastes the lines from START-HERE.txt into the
// garden example, builds that with the real tools, and follows the light in the emulator: the same waves as in the preview.
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk PLAYWRIGHT=/path/to/playwright node kit/test_moving_light.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const KIT = __dirname, RGBDS = process.env.RGBDS || '', GBDK = path.resolve(process.env.GBDK_HOME || path.join(KIT, '../../gbdk'));
const swap = (s, from, to) => { assert.equal(s.split(from).length, 2, 'expected exactly one: ' + from); return s.replace(from, () => to); };
const WAVES = fs.readFileSync(path.join(KIT, 'gbdk/effects.c'), 'utf8').split('waves[5][64] = {')[1].split('};')[0].replace(/\/\/.*/g, '').match(/-?\d+/g).map(Number);
const LAMP = 2 * 4 + 1, MOTH = 64 + 8 * 4 + 2 * 4 + 1; // places in the table, from $40 on
const FIRE = 0, FIREFLY = 3;

async function test(kit, browser, core) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true })).newPage();
  await page.goto('file://' + path.join(KIT, 'editor.html'));
  await page.waitForFunction(() => window.desk?.state().table);
  await page.locator(`#kit input[value=${kit}]`).check({ force: true });
  await page.fill('#label', 'garden_light');
  await page.click('#all summary');
  const move = async (label, wave) => { await page.click(`#grid [data-l="${label}"]`); await page.locator(`#moves input[value="${wave + 1}"]`).check({ force: true }); };
  await move(64 + 2 * 4 + 1, FIRE); await move(32 + 2 * 4 + 1, FIREFLY);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#zip')]);
  const files = JSON.parse(execFileSync('python3', ['-I', '-c', 'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({n.split("/")[1]:z.read(n).decode() for n in z.namelist()}))', await download.path()], { encoding: 'utf8' }));
  const step = title => { // the indented lines under a numbered title
    const part = files['START-HERE.txt'].split(/^\d+\. /m).find(p => p.startsWith(title)); assert(part, 'no step ' + title);
    return part.split('\n').filter(l => /^ {4}/.test(l)).map(l => l.slice(4)).join('\n');
  };
  const top = step('At the top of your file'), often = step('Once per picture');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moving-'));
  try {
    for (const part of [kit, 'example']) fs.cpSync(path.join(KIT, part), path.join(dir, part), { recursive: true });
    const at = path.join(dir, 'example', kit), sh = (f, ...a) => execFileSync(f, a, { cwd: at, stdio: 'pipe' });
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(at, name), text);
    if (kit == 'gbdk') {
      let s = fs.readFileSync(path.join(at, 'main.c'), 'utf8');
      s = swap(swap(s, '#include "light.h"', ''), '#include "garden_light.h"', top);
      s = swap(s, '        vsync();\n', '        vsync();\n' + often + '\n');
      fs.writeFileSync(path.join(at, 'main.c'), s);
      sh(path.join(GBDK, 'bin/lcc'), '-Wm-yC', '-o', 'moving.gbc', 'main.c', 'light.c', 'effects.c');
    } else {
      let s = fs.readFileSync(path.join(at, 'main.asm'), 'utf8');
      s = s.replace(/^INCLUDE "light\.inc".*\n/m, '').replace(/^INCLUDE "garden_light\.inc".*$/m, () => top);
      s = swap(s, '    call hSpriteCopy\n    call Fade\n', often + '\n    call hSpriteCopy\n    call Fade\n');
      fs.writeFileSync(path.join(at, 'main.asm'), s);
      for (const f of ['main', 'light', 'effects']) sh(RGBDS + 'rgbasm', '-Wall', '-Werror', '-I', '.', '-I', '../art', '-o', f + '.o', f + '.asm');
      sh(RGBDS + 'rgblink', '-o', 'moving.gbc', 'main.o', 'light.o', 'effects.o'); sh(RGBDS + 'rgbfix', '-v', '-C', '-p', '0xFF', 'moving.gbc');
    }
    const g = core({ light: true }); g.load(new Uint8Array(fs.readFileSync(path.join(at, 'moving.gbc'))), 1);
    for (let i = 0; i < 260; i++) g.frame();
    const bytes = [...await page.evaluate(() => [...window.desk.state().table])], lamp = [], moth = [];
    for (let i = 0; i < 300; i++) { g.frame(); const t = g.getTable(); lamp.push(t[LAMP]); moth.push(t[MOTH]); }
    const mark = (wave, clock, m) => { const v = m & 15 | Math.max(0, Math.min(15, (m >> 4) + WAVES[wave * 64 + ((clock & 255) >> 2)])) << 4; return v == 15 ? 14 : v; };
    // the game's clock started a while ago: find where, once, and then every picture has to fit
    const starts = [...Array(256).keys()].filter(c => lamp.every((v, i) => v == mark(FIRE, c + i, bytes[LAMP])) && moth.every((v, i) => v == mark(FIREFLY, c + i + 90, bytes[MOTH])));
    assert.equal(starts.length, 1, 'the light in the game does not follow the waves');
    assert(new Set(lamp).size > 3 && moth.some(v => v < 16), 'the lights hardly move');
    return '300 pictures, both lights as in the preview';
  } finally { fs.rmSync(dir, { recursive: true }); }
}

(async () => {
  const core = await require('../emulator/core/lightcore.js')(), browser = await chromium.launch({ args: ['--no-sandbox'] });
  let wrong = 0;
  await Promise.all(['gbdk', 'rgbds'].map(async kit => {
    try { console.log(`ok    ${kit.toUpperCase()}: ${await test(kit, browser, core)}`); }
    catch (e) { wrong++; console.log(`WRONG ${kit.toUpperCase()}: ${(e.stderr?.length ? e.stderr : e.stack || e).toString().trim()}`); }
  }));
  await browser.close();
  console.log(wrong ? wrong + ' WRONG' : 'all right');
  process.exitCode = wrong ? 1 : 0;
})();
