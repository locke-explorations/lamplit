// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// "Only this object", from the light editor to a finished game, for both toolkits. In a browser it makes one of two matching
// flower beds glow and saves the light. It pastes the lines from the saved file into the garden example, builds that with the real
// tools, and compares it with the editor's preview. Then it forgets a step on purpose: the editor has to say which one.
// The games run in the emulator with the light part. Nothing here touches a console. Tested with RGBDS 1.0.4 and GBDK 4.5.0.
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk PLAYWRIGHT=/path/to/playwright node kit/test_only_this.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const KIT = __dirname, W = 160;
const RGBDS = process.env.RGBDS || '', GBDK = path.resolve(process.env.GBDK_HOME || path.join(KIT, '../../gbdk'));
const text = f => fs.readFileSync(path.join(KIT, f), 'utf8');
const swap = (s, from, to) => { assert.equal(s.split(from).length, 2, 'expected exactly one: ' + from); return s.replace(from, () => to); };
const different = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] != b[i] || a[i + 1] != b[i + 1] || a[i + 2] != b[i + 2]) n++; return n; };

const kits = {
  gbdk: {
    main: 'example/gbdk/main.c', table: 'example/gbdk/garden_light.h', set: ['GBDK_HOME=' + GBDK],
    // the comment lines of the saved file that are code
    lines: file => file.split('\n').filter(l => l.startsWith('// ')).map(l => l.slice(3)).filter(l => /^(VBK_REG = |(fill|set)_bkg_).*;$/.test(l)).map(l => '    ' + l),
    paste: (main, lines) => swap(main, '    light = light_set(', lines.join('\n') + '\n    light = light_set('),
  },
  rgbds: {
    main: 'example/rgbds/main.asm', table: 'example/rgbds/garden_light.inc', set: ['RGBDS=' + RGBDS],
    lines(file) {
      const notes = file.split('\n').filter(l => l.startsWith('; ') || l == ';').map(l => l.slice(2));
      const from = notes.findIndex(l => l.includes('ld   a, 1')), to = notes.findIndex((l, i) => i > from && l.includes('ldh  [$FF4F], a') && notes[i - 1].includes('xor  a'));
      assert(from > 0 && to > from, 'the saved file has no lines to paste');
      return notes.slice(from, to + 1);
    },
    paste: (main, lines) => swap(main, '    xor  a\n    ldh  [rVBK], a\n    ld   hl, garden_light', lines.join('\n') + '\n    xor  a\n    ldh  [rVBK], a\n    ld   hl, garden_light'),
  },
};

async function build(name, main, table) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'only-this-')), kit = kits[name];
  try {
    for (const part of [name, 'example']) fs.cpSync(path.join(KIT, part), path.join(dir, part), { recursive: true });
    fs.rmSync(path.join(dir, 'example', name, 'garden.gbc'));
    fs.writeFileSync(path.join(dir, kit.main), main);
    fs.writeFileSync(path.join(dir, kit.table), table);
    await run('make', kit.set, { cwd: path.join(dir, 'example', name) });
    return fs.readFileSync(path.join(dir, 'example', name, 'garden.gbc'));
  } finally { fs.rmSync(dir, { recursive: true }); }
}

/* the light of this very picture: on the screen it arrives a little later */
function play(core, rom) {
  const g = core({ light: true });
  g.load(rom, 1);
  for (let i = 0; i < 260; i++) g.frame();
  const shown = { lit: g.isLit(), picture: core.render(g.pixels(), g.labels(), g.getTable()), labels: g.labels() };
  g.free();
  return shown;
}

async function test(name, browser, core) {
  const kit = kits[name], main = text(kit.main), table = text(kit.table), game = path.join(KIT, 'example', name, 'garden.gbc');
  const put = async (page, name, bytes) => { // gives a file to the editor, and gives back what it says
    await page.evaluate(() => { document.getElementById('say').textContent = ''; });
    await page.setInputFiles('#rom', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await page.waitForFunction(() => document.getElementById('say').textContent);
    return page.textContent('#say');
  };
  const open = async rom => { // with reduced motion a game opens standing still
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })).newPage();
    page.on('pageerror', e => { throw e; });
    await page.goto('file://' + path.join(KIT, 'editor.html'));
    await page.waitForFunction(() => window.desk?.state().table);
    await page.locator('#files summary').click();
    await page.locator(`#kit input[value=${name}]`).check({ force: true });
    const say = await put(page, 'mine.gbc', rom);
    assert(say.startsWith('Frozen for reduced motion'), 'the game did not open: ' + say);
    await page.fill('#label', 'garden_light');
    return page;
  };
  const picture = page => page.evaluate(() => [...document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data]);

  // Make the flower bed at 99, 101 glow, and leave its twin alone.
  const page = await open(fs.readFileSync(game));
  const before = await picture(page), box = await page.locator('#stage').boundingBox();
  await page.mouse.click(box.x + 99.5 / 160 * box.width, box.y + 101.5 / 144 * box.height);
  await page.locator('#which input[value=one]').check({ force: true });
  await page.locator('#kind input[value=glow]').check({ force: true });
  const goal = await picture(page), changed = different(before, goal);
  assert(changed > 500, `only ${changed} dots changed in the preview`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  assert.equal(download.suggestedFilename(), path.basename(kit.table));
  const file = fs.readFileSync(await download.path(), 'utf8');
  const pasted = kit.paste(main, kit.lines(file));

  // [what goes into the build, what the editor says about it]
  const cases = {
    complete: [pasted, file, /^This build has all 2/],
    'lines forgotten': [main, file, /0 of 2.*2 have the right tile.*LIGHT_SECOND/],
    'table forgotten': [pasted, table, /2 of 2.*differ/],
  };
  await Promise.all(Object.entries(cases).map(async ([what, [source, tab, expected]]) => {
    const rom = await build(name, source, tab), shown = play(core, rom), wrong = different(goal, shown.picture);
    assert(shown.lit, what + ': the light is off');
    if (what == 'complete') {
      assert.equal(wrong, 0, `${wrong} dots differ from the preview`);
      const second = (x, y, w, h) => { let n = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) n += shown.labels[j * W + i] >> 6 & 1; return n; };
      assert(second(96, 96, 8, 16) > 0 && second(24, 48, 24, 8) == 0, 'the wrong flower bed has marks of its own');
    } else assert(wrong > 0, what + ': this should not match the preview');
    const say = await put(await open(rom), path.basename(kit.table), file);
    assert.match(say, expected, what + ': ' + say);
  }));
  return `${changed} dots changed in the preview, 0 differ in the game, both forgotten steps are named`;
}

(async () => {
  const core = await require('../emulator/core/lightcore.js')(), browser = await chromium.launch({ args: ['--no-sandbox'] });
  let wrong = 0;
  await Promise.all(Object.keys(kits).map(async name => {
    try { console.log(`ok    ${name.toUpperCase()}: ${await test(name, browser, core)}`); }
    catch (e) { wrong++; console.log(`WRONG ${name.toUpperCase()}: ${(e.stderr || e.stack || e).toString().trim()}`); }
  }));
  await browser.close();
  console.log(wrong ? wrong + ' WRONG' : 'all right');
  process.exitCode = wrong ? 1 : 0;
})();
