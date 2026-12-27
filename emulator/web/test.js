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
  // Keyboard navigation uses the small scene embedded in the player, with no network.
  const desktop = await b.newContext({viewport: {width: 1280, height: 800}})
  await desktop.route(/^https?:/, r => r.abort())
  const keys = await desktop.newPage()
  keys.on('pageerror', e => say(false, 'keyboard test: ' + e.message))
  await keys.goto(p.url().split('#')[0] + '#lakeside-night')
  await keys.waitForSelector('#games button[aria-pressed=true]')
  const focusId = () => keys.evaluate(() => document.activeElement.id)
  const control = async id => { await keys.focus('#' + id); await keys.keyboard.press('Enter'); say(await focusId() === id, id + ' keeps keyboard focus') }
  const old = await keys.evaluateHandle(() => window.player.lit)
  await control(await keys.locator('#games button[aria-pressed=true]').getAttribute('id'))
  await keys.waitForFunction(prev => window.player.lit !== prev, old)
  await old.dispose()
  const make = keys.locator('footer a[href="maker.html"]')
  await make.evaluate(link => link.addEventListener('click', ev => {
    ev.preventDefault()
    link.dataset.followed = 'yes'
  }, {once:true}))
  await make.focus()
  await keys.keyboard.press('Enter')
  say(await make.getAttribute('data-followed') === 'yes', 'Enter activates a link')
  await keys.evaluate(() => {
    window.keyEvents = []
    window.addEventListener('keydown', e => window.keyEvents.push([e.code,e.defaultPrevented]))
  })
  await keys.keyboard.press('Shift+Tab')
  say(await keys.evaluate(() => window.keyEvents.some(([code,used]) => code.startsWith('Shift') && !used)), 'Shift navigation stays out of the game')
  await control('pause')
  say(await keys.textContent('#pause') === 'Go on', 'keyboard can pause')
  await keys.keyboard.press('Space')
  say(await keys.textContent('#pause') === 'Pause', 'Space resumes without finding the button again')
  await control('v-plain')
  say(await keys.getAttribute('#lit', 'aria-label') === 'The game without the light', 'unlit view is named')
  await control('v-both')
  await keys.focus('#cut')
  for (const [key, want] of [['Home',0],['ArrowLeft',0],['ArrowRight',4],['ArrowUp',8],['End',100],['ArrowDown',96]]) {
    await keys.keyboard.press(key)
    say(await keys.getAttribute('#cut', 'aria-valuenow') === String(want), key + ' moves the divider to ' + want)
  }
  await keys.keyboard.press('Escape')
  say(await focusId() === 'stage', 'Escape releases the slider')
  const trace = () => keys.evaluate(() => {
    window.masks = []
    const game = window.player.lit, set = game.setKeys.bind(game)
    game.setKeys = k => { window.masks.push(k); set(k) }
  })
  const frames = async () => {
    // The startup fast-forward runs without setKeys. Wait for real input frames.
    const n = await keys.evaluate(() => window.masks.length + 4)
    await keys.waitForFunction(count => window.masks.length >= count, n, {timeout:45000})
  }
  await trace()
  await frames()
  await keys.keyboard.down('Shift')
  await frames()
  await keys.keyboard.press('Tab')
  await keys.keyboard.up('Shift')
  await frames()
  say(await keys.evaluate(() => masks.length >= 8 && !masks.some(k => k & 64)), 'reverse navigation from the stage never sends Select')
  await keys.focus('#stage')
  await keys.keyboard.press('Shift')
  await frames()
  say(await keys.evaluate(() => masks.filter(k => k & 64).length === 1), 'tapping Shift sends Select for one frame')
  await keys.click('#again')
  await trace()
  await frames()
  await keys.keyboard.down('x')
  await frames()
  await keys.keyboard.up('x')
  await frames()
  say(await focusId() !== 'again' && await keys.evaluate(() => masks.some(k => k & 16) && masks.at(-1) === 0), 'X reaches the game and releases after a pointer restart')
  await desktop.close()
  await b.close(); console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(bad ? 1 : 0);
})();
