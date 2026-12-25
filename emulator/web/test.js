// test.js: fingers on the buttons of play.html, in a real browser with a touch screen. Nothing of this is needed to use or build the page.
//   npm install playwright && npx playwright install chromium
//   node test.js [play.html]
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const path = require('path'), { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] }), c = await b.newContext({ ...devices['Pixel 7'] }); await c.route(/^https?:/, r => r.abort()); let bad = 0;
  const p = await c.newPage(), cdp = await c.newCDPSession(p), touch = (type, ...fingers) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers }), say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok   ' : 'WRONG'} ${what}`); };
  p.on('pageerror', e => say(false, 'error in the page: ' + e.message)); await p.goto('file://' + path.resolve(process.argv[2] || path.join(__dirname, '../../play.html'))); await p.waitForSelector('#pad', { state: 'visible' });
  const pressed = () => p.evaluate(() => new Promise(f => requestAnimationFrame(() => f([...document.querySelectorAll('[data-k][aria-pressed=true]')].map(e => e.dataset.k).join())))), mid = async (s, id = 1) => { const r = await p.locator(s).first().boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, id }; };
  const right = await mid('#pad [data-k="1"]'), left = await mid('#pad [data-k="2"]'), a = await mid('#pad [data-k="16"]', 2), picture = await mid('#stage');
  await touch('touchStart', right); say(await pressed() === '1', 'a finger on ▶ presses it'); await touch('touchEnd'); say(await pressed() === '', 'and lets go');
  await touch('touchStart', right); await touch('touchMove', left); say(await pressed() === '2', 'it slides over to ◀'); await touch('touchMove', picture); say(await pressed() === '', 'on the picture nothing is pressed'); await touch('touchEnd'); say(await pressed() === '', 'letting go there leaves nothing pressed');
  await touch('touchStart', right); await touch('touchStart', right, a); say(await pressed() === '1,16', 'two fingers, two buttons'); await touch('touchMove', picture, a); await touch('touchMove', a); say(await pressed() === '16', 'one goes, the other stays'); await touch('touchEnd'); say(await pressed() === '', 'both are gone');
  await touch('touchStart', right); await p.evaluate(() => dispatchEvent(new Event('blur'))); say(await pressed() === '', 'another window in front lets go'); await touch('touchEnd');
  await b.close(); console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(bad ? 1 : 0);
})();
