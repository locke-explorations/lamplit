// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The first page in a browser: the campfire moves, every example plays, keys and touch reach the game, links lead somewhere.
//   PLAYWRIGHT=/path/to/playwright node tools/test_front_page.js
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const ROOT = path.resolve(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const wait = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((q, r) => {
  const file = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); r.end(fs.readFileSync(file));
});
const picture = (page, where) => page.evaluate(w => { const c = document.querySelector(w + ' canvas'); return c ? [...c.getContext('2d').getImageData(0, 0, 160, 144).data] : null; }, where);
const apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) n += a[i] != b[i] || a[i + 1] != b[i + 1] || a[i + 2] != b[i + 2]; return n; };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/index.html`, browser = await chromium.launch({ args: ['--no-sandbox'] });
  const faults = [];
  const open = async (options, before) => {
    const page = await (await browser.newContext(options)).newPage(); if (before) await page.addInitScript(before);
    page.on('pageerror', e => faults.push(e.message)); page.on('requestfailed', q => faults.push('failed: ' + q.url()));
    page.on('response', a => { if (a.status() >= 400) faults.push(a.status() + ' ' + a.url()); });
    await page.goto(url);
    return page;
  };
  try {
    const page = await open({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' });
    await page.waitForSelector('#hero canvas');
    const a = await picture(page, '#hero'); assert(new Set(new Uint32Array(new Uint8Array(a).buffer)).size > 20, 'the page opens with an empty screen'); await wait(500); const b = await picture(page, '#hero');
    assert(apart(a, b) > 500, 'the campfire stands still');
    await page.locator('#cut').fill('160'); await wait(100); const plain = await picture(page, '#hero');
    await page.locator('#cut').fill('0'); await wait(100); const lit = await picture(page, '#hero');
    assert(apart(plain, lit) > 15000, 'the line changes nothing');
    // the limit stands beside the promise: under the headline and in what a shared link shows
    for (const said of [await page.textContent('#top .say'), await page.getAttribute('meta[property="og:description"]', 'content')]) assert.match(said, /console needs a changed chip/);
    const words = () => page.$$eval('.half', l => l.map(e => Math.round(e.getBoundingClientRect().width / document.getElementById('hero').getBoundingClientRect().width * 100)).join());
    assert.equal(await words(), '0,100'); assert.equal(await page.getAttribute('#cut', 'aria-valuetext'), '100% of the picture is lit');
    await page.focus('#cut'); await page.keyboard.press('End'); assert.equal(await words(), '100,0'); assert.equal(await page.getAttribute('#cut', 'aria-valuetext'), '0% of the picture is lit');
    await page.keyboard.press('Home');
    await page.click('#still'); await wait(100); const c = await picture(page, '#hero'); await wait(300);
    assert.equal(apart(c, await picture(page, '#hero')), 0, 'Pause does not pause');
    console.log('ok  the campfire moves, compares and pauses');

    // a clock that is set back: the page goes on from there
    const back = await open({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' }, () => {
      window.requestAnimationFrame = f => { window.next = f; return 1; }; window.drawn = 0;
      const put = CanvasRenderingContext2D.prototype.putImageData;
      CanvasRenderingContext2D.prototype.putImageData = function (...a) { window.drawn++; return put.apply(this, a); };
    });
    await back.waitForFunction(() => { if (window.next) next(performance.now()); return document.querySelector('#hero canvas'); }, null, { polling: 100 });
    assert.deepEqual(await back.evaluate(() => [1e6, 1e6 + 17, 5, 22, 39].map(t => { const n = drawn; next(t); return drawn - n; })), [1, 1, 0, 1, 1], 'the clock was set back');
    await back.context().close();

    const tiles = page.locator('.tiles button.screen'), count = await tiles.count();
    assert.equal(count, 6);
    for (let i = 0; i < count; i++) {
      await tiles.nth(i).click(); await page.waitForSelector(`.tiles li:nth-child(${i + 1}) canvas`);
      assert.equal(await page.locator('canvas').count(), 1, 'more than one console runs');
    }
    assert.equal(await page.locator('.half:visible').count(), 0, 'the words stay on a picture that is all lit');
    await tiles.nth(5).focus(); await wait(300); const day = await picture(page, '.tiles');
    await page.keyboard.press('z', { delay: 120 }); await wait(900);
    assert(apart(day, await picture(page, '.tiles')) > 8000, 'the B button does not reach the garden');
    await page.keyboard.press('Escape'); await wait(100);
    assert.equal(await page.locator('canvas').count(), 0, 'Escape does not stop the game');
    await page.locator('#cut').fill('80'); await page.waitForSelector('#hero canvas'); assert.equal(await page.locator('.half:visible').count(), 2, 'the line does not bring the campfire back');
    console.log('ok  all six examples play, with the keyboard');

    for (const href of await page.$$eval('a[href]', l => l.map(e => e.getAttribute('href')))) {
      const here = href.replace(/^https:\/\/github\.com\/locke-explorations\/lamplit\/(blob|tree)\/main\//, '');
      if (/^https?:/.test(here)) continue;
      const [file, hash] = here.split('#');
      if (file) assert(fs.existsSync(path.join(ROOT, file)), 'no such file: ' + href);
      if (!file && hash) assert(await page.$('#' + hash), 'no such place: ' + href);
    }
    console.log('ok  the links lead somewhere');

    for (const width of [375, 320]) {
      const small = await open({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      await small.waitForFunction(() => !document.getElementById('still').hidden);
      assert.equal(await small.locator('canvas').count(), 0, 'it moves although reduced motion is on');
      await small.locator('.tiles button.screen').first().tap(); await small.waitForSelector('.tiles canvas');
      assert(await small.isVisible('#pad'), 'no buttons for fingers');
      const keys = await small.$$eval('#pad button', all => all.map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right]; }));
      assert(keys.every(([left, right], i) => left >= (i ? keys[i - 1][1] : 0) && right <= width), `the buttons for fingers overlap or stick out at ${width}`);
      assert.equal(await small.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'the page scrolls sideways at ' + width);
      await small.context().close();
    }
    console.log('ok  phones and reduced motion');
    assert.deepEqual(faults, []);
  } finally { await browser.close(); server.close(); }
  console.log('all right');
})().catch(e => { console.error(e); process.exitCode = 1; });
