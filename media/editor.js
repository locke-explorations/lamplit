// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Films the light editor: node media/editor.js. Writes editor.webp and editor-still.webp beside this file.
// It opens the campfire as a game without light, presses the buttons a person would press and takes a picture of every step.
// Needs Playwright with Chromium, and ffmpeg with libwebp.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const UP = path.dirname(__dirname), FPS = 12, WIDTH = 940, HEIGHT = 764;

// The campfire asks for the light part before it turns its light on. Here it always hears no, so it stays the ordinary game
function withoutLight(rom) {
  const ask = Buffer.from([0xF0, 0x78, 0xFE, 0x4C]), at = rom.indexOf(ask); // ldh a, [$FF78] / cp $4C
  if (at < 0 || rom.indexOf(ask, at + 1) >= 0) throw Error('the campfire asks in another way now');
  const out = Buffer.from(rom); out[at + 3] = 0; return out;
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-film-')), browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    page.on('pageerror', e => { throw e; });
    await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000); // the film's own time: each picture is one twelfth of a second, however long it takes to make
    await page.goto('file://' + path.join(UP, 'kit/editor.html'));
    await page.waitForFunction(() => window.desk?.state().romSize);
    await page.setInputFiles('#rom', { name: 'campfire.gbc', mimeType: 'application/octet-stream', buffer: withoutLight(fs.readFileSync(path.join(UP, 'kit/scenes/campfire/campfire.gbc'))) });
    await page.waitForFunction(() => document.getElementById('whose').textContent.startsWith('This game has no light yet'));
    // screenshots leave the mouse pointer out, so the film draws one
    await page.evaluate(() => {
      const p = document.createElement('div'); p.id = 'filmPointer';
      p.innerHTML = '<svg width="26" height="32" viewBox="0 0 13 16"><path d="M1 1v12l3-3 2 5 2-1-2-5h4z" fill="#fff" stroke="#000" stroke-width="1" stroke-linejoin="round"/></svg>';
      p.style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none'; document.body.append(p);
    });
    let n = 0, x = 560, y = 520, still = 0;
    const picture = async () => {
      await page.clock.runFor(Math.round((n + 1) * 1000 / FPS) - Math.round(n * 1000 / FPS));
      await page.screenshot({ path: path.join(temp, String(n++).padStart(4, '0') + '.png') });
    };
    const point = () => page.evaluate(([x, y]) => { document.getElementById('filmPointer').style.transform = `translate(${x}px,${y}px)`; }, [x, y]);
    const wait = async seconds => { for (let i = 0; i < seconds * FPS; i++) await picture(); };
    const go = async (tx, ty, seconds = .7) => {
      const fx = x, fy = y, steps = Math.round(seconds * FPS);
      for (let i = 1; i <= steps; i++) { const t = i / steps, s = t * t * (3 - 2 * t); x = fx + (tx - fx) * s; y = fy + (ty - fy) * s; await page.mouse.move(x, y); await point(); await picture(); }
    };
    const middle = async what => { const b = await page.locator(what).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const dot = async (dx, dy) => { const b = await page.locator('#pic').boundingBox(); return [b.x + (dx + .5) * b.width / 160, b.y + (dy + .5) * b.height / 144]; };
    const press = async (tx, ty) => { await go(tx, ty); await page.mouse.down(); await page.mouse.up(); };
    await point();

    await wait(1);
    await press(...await middle('#auto')); await wait(1.8);
    await press(...await middle('#freeze')); await wait(.3);
    await press(...await dot(119, 32)); await wait(.5);
    await press(...await middle('#kind label:has-text("Gives light")')); await wait(1.3);
    await press(...await dot(84, 113)); await wait(.6);
    await press(...await middle('#moves label:nth-child(2)')); await wait(2.2);
    await press(...await middle('#view label:has-text("Split")')); await wait(.4);
    const handle = await middle('#splitHandle'); await go(...handle); await page.mouse.down();
    await go(...await dot(14, 60), .9); await go(...await dot(146, 60), 1.5); await go(...await dot(80, 60), .9);
    await page.mouse.up(); still = n - 1; await wait(1.6);

    const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
    ff('-framerate', String(FPS), '-i', path.join(temp, '%04d.png'), '-c:v', 'libwebp_anim', '-quality', '70', '-compression_level', '6', '-loop', '0', path.join(__dirname, 'editor.webp'));
    ff('-i', path.join(temp, String(still).padStart(4, '0') + '.png'), '-c:v', 'libwebp', '-quality', '85', path.join(__dirname, 'editor-still.webp'));
    console.log(`${n} pictures, ${(n / FPS).toFixed(1)} seconds, ${fs.statSync(path.join(__dirname, 'editor.webp')).size} bytes`);
    if (process.env.KEEP) fs.cpSync(temp, process.env.KEEP, { recursive: true });
  } finally { await browser.close(); fs.rmSync(temp, { recursive: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
