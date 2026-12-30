// test.js: fingers on the buttons of play.html, in a real browser with a touch screen. Nothing of this is needed to use or build the page.
//   npm install playwright && npx playwright install chromium
//   node test.js [play.html]
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const fs = require('fs'), crypto = require('crypto'), path = require('path'), { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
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
  // A native select can clip several Lakeside names to the same prefix.
  await p.waitForFunction(() => !!window.player?.lit)
  await p.evaluate(() => { document.documentElement.style.webkitTextSizeAdjust = '200%' })
  for (const width of [320, 390]) {
    await p.setViewportSize({width, height: 800})
    const fits = await p.evaluate(() => {
      const title = document.getElementById('sceneName'), picker = document.getElementById('pick')
      const range = document.createRange()
      range.selectNodeContents(title)
      const box = title.getBoundingClientRect(), text = range.getBoundingClientRect()
      return parseFloat(getComputedStyle(title).fontSize) >= 32 && text.width > 0 &&
        title.textContent === picker.selectedOptions[0].textContent &&
        text.left >= 0 && text.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight &&
        text.top >= box.top - 1 && text.bottom <= box.bottom + 1 && title.scrollWidth <= title.clientWidth
    })
    say(fits, 'the complete scene name fits at ' + width + 'px with larger text')
    const labelsFit = await p.evaluate(() => {
      const divider = document.getElementById('cut').getBoundingClientRect()
      const middle = divider.left + divider.width / 2
      const text = id => {
        const range = document.createRange()
        range.selectNodeContents(document.getElementById(id))
        return range.getBoundingClientRect()
      }
      const left = text('tagA'), right = text('tagB')
      return left.width > 0 && left.right < middle && right.width > 0 && right.left > middle
    })
    say(labelsFit, 'each comparison label fits its side at ' + width + 'px with larger text')
  }
  const baseUrl = p.url().split('#')[0]
  await c.close()
  // Keyboard navigation uses the small scene embedded in the player, with no network.
  const desktop = await b.newContext({viewport: {width: 1280, height: 800}})
  await desktop.route(/^https?:/, r => r.abort())
  const keys = await desktop.newPage()
  keys.on('pageerror', e => say(false, 'keyboard test: ' + e.message))
  await keys.goto(baseUrl + '#lakeside-night')
  await keys.waitForSelector('#games button[aria-pressed=true]')
  const focusId = () => keys.evaluate(() => document.activeElement.id)
  const control = async id => { await keys.focus('#' + id); await keys.keyboard.press('Enter'); say(await focusId() === id, id + ' keeps keyboard focus') }
  // At browser zoom or a narrower window, the same controls move or change form.
  const resize = async width => {
    await keys.setViewportSize({width, height: 800})
    await keys.waitForFunction(narrow => !!document.querySelector('main #yours') === narrow, width <= 700)
  }
  const currentScene = await keys.locator('#games button[aria-pressed=true]').getAttribute('id')
  await keys.focus('#' + currentScene)
  await resize(640)
  say(await focusId() === 'pick', 'the scene menu takes focus from a scene button')
  await keys.focus('#pick')
  await resize(1280)
  say(await focusId() === currentScene, 'the active scene takes focus from the menu')
  say(await keys.isHidden('#sceneName'), 'the wide layout keeps the scene buttons without a duplicate title')
  const otherScene = await keys.locator('#games button[aria-pressed=false]').first().getAttribute('id')
  await keys.focus('#' + otherScene)
  await keys.keyboard.down('ArrowDown')
  await resize(700)
  await keys.keyboard.down('ArrowDown')
  await keys.keyboard.up('ArrowDown')
  say(await keys.inputValue('#pick') === currentScene.slice(2), 'a held arrow does not start another scene')
  await resize(701)
  say(await focusId() === otherScene, 'resizing keeps the keyboard position on an unselected scene')
  await resize(700)
  await keys.keyboard.press('Control')
  await resize(701)
  say(await focusId() === otherScene, 'a zoom modifier alone keeps the original scene button')
  // A held activation key on the picker must not click the button that replaces it.
  for (const key of ['Enter', 'Space']) {
    await keys.focus('#' + currentScene)
    await resize(700)
    const clicks = await keys.evaluateHandle(() => {
      const games = document.getElementById('games'), hits = []
      const record = e => { if (e.target.matches('button')) hits.push(e.target.id) }
      games.addEventListener('click', record)
      return () => { games.removeEventListener('click', record); return hits.length }
    })
    await keys.keyboard.down(key)
    await resize(701)
    await keys.keyboard.down(key)
    await keys.keyboard.up(key)
    const count = await keys.evaluate(read => read(), clicks)
    await clicks.dispose()
    say(await focusId() === currentScene && count === 0, 'held ' + key + ' from the menu does not restart the scene')
  }
  for (const selector of ['#yours a', '#file', '#pause']) {
    const button = keys.locator(selector)
    await button.focus()
    for (const width of [700, 1280]) {
      await resize(width)
      const focused = await button.evaluate(el => {
        const box = (el.closest('label') || el).getBoundingClientRect()
        return el === document.activeElement && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
      })
      say(focused, selector + ' keeps focus in view at ' + width + 'px')
    }
  }
  const old = await keys.evaluateHandle(() => window.player.lit)
  await control(await keys.locator('#games button[aria-pressed=true]').getAttribute('id'))
  await keys.waitForFunction(prev => window.player.lit !== prev, old)
  await old.dispose()
  const editor = keys.locator('footer a[href="kit/editor.html"]')
  say(await editor.isVisible(), 'the player links directly to the light editor')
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
  // Picker guard: selecting 'own' or '' must neither throw nor switch scenes.
  const litBeforePick = await keys.evaluateHandle(() => window.player.lit)
  await keys.evaluate(() => {
    const pick = document.getElementById('pick')
    pick.value = 'own'
    pick.dispatchEvent(new Event('change'))
    const blank = document.createElement('option')
    blank.value = ''
    pick.prepend(blank)
    pick.value = ''
    pick.dispatchEvent(new Event('change'))
    blank.remove()
  })
  say(await keys.evaluate(prev => window.player.lit === prev, litBeforePick), 'scene picker ignores own and empty values')
  await litBeforePick.dispose()
  // Wrong-size and oversized files are rejected cleanly without reading oversized buffers.
  await keys.setInputFiles('#file', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.alloc(100) })
  say(await keys.textContent('#say') === 'notes.txt is not a Game Boy game or a light table.', 'wrong-size file shows plain rejection message')
  const oversized = await keys.evaluate(async () => {
    let read = false
    await window.player.take([{
      name: 'huge.bin',
      size: 500 * 1024 * 1024,
      arrayBuffer() { read = true; throw new Error('must not read oversized file') },
    }])
    return { read, said: document.getElementById('say').textContent }
  })
  say(!oversized.read && oversized.said === 'huge.bin is not a Game Boy game or a light table.', 'oversized file is rejected before reading its bytes')
  // Loading a .table on a live-light scene while paused and while playing updates the canvas right away.
  await keys.click('#pause')
  say(await keys.textContent('#pause') === 'Go on', 'live scene pauses before loading a light table')
  const pixelHex = () => keys.evaluate(() => {
    const d = document.getElementById('lit').getContext('2d').getImageData(0, 0, 160, 144).data
    let h = 2166136261
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
    return h >>> 0
  })
  const beforeTable = await pixelHex()
  const warmTable = Buffer.alloc(68)
  warmTable[64] = 255; warmTable[65] = 64; warmTable[66] = 32; warmTable[67] = 1
  await keys.setInputFiles('#file', { name: 'warm.table', mimeType: 'application/octet-stream', buffer: warmTable })
  await keys.waitForFunction(() => document.getElementById('say').textContent === 'Light table loaded.')
  const afterWarm = await pixelHex()
  const matchesRelight = await keys.evaluate(() => {
    const got = document.getElementById('lit').getContext('2d').getImageData(0, 0, 160, 144).data
    const want = window.player.lit.relight()
    return got.length === want.length && got.every((v, i) => v === want[i])
  })
  say(afterWarm !== beforeTable && matchesRelight, 'loading a .table while paused relights and redraws the canvas')
  await keys.selectOption('#colors', 'chromatic')
  const afterChromatic = await pixelHex()
  say(afterChromatic !== afterWarm && afterChromatic !== beforeTable, 'changing colors while paused keeps the newly loaded light table')
  await keys.selectOption('#colors', 'raw')
  await keys.click('#pause')
  const darkTable = Buffer.alloc(68)
  darkTable[67] = 1
  await keys.evaluate(() => { document.getElementById('message').textContent = '' })
  await keys.setInputFiles('#file', { name: 'dark.table', mimeType: 'application/octet-stream', buffer: darkTable })
  await keys.waitForFunction(() => document.getElementById('say').textContent === 'Light table loaded.')
  await keys.waitForFunction(prev => {
    const d = document.getElementById('lit').getContext('2d').getImageData(0, 0, 160, 144).data
    let h = 2166136261
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
    return (h >>> 0) !== prev
  }, afterWarm)
  say(await keys.textContent('#say') === 'Light table loaded.', 'loading a .table while playing updates the canvas')
  // Loading a .table on a baked (ordinary cartridge) scene explains honestly and does not call setTable.
  await keys.locator('#games button', { hasText: 'Lanterns by a pond' }).click()
  await keys.waitForFunction(() => document.body.classList.contains('baked') && window.player.lit === window.player.plain)
  await keys.evaluate(() => {
    window.bakedSetTableCalls = 0
    const orig = window.player.lit.setTable.bind(window.player.lit)
    window.player.lit.setTable = t => { window.bakedSetTableCalls++; return orig(t) }
  })
  await keys.setInputFiles('#file', { name: 'warm.table', mimeType: 'application/octet-stream', buffer: warmTable })
  await keys.waitForFunction(() => document.getElementById('say').textContent.includes('ordinary cartridge'))
  const bakedResult = await keys.evaluate(() => ({
    calls: window.bakedSetTableCalls,
    said: document.getElementById('say').textContent,
  }))
  say(bakedResult.calls === 0 && !bakedResult.said.includes('Light table loaded.') && bakedResult.said.includes('ordinary cartridge'), 'loading a .table on a baked scene explains it is an ordinary cartridge')
  const bakedHint = await keys.evaluate(() => {
    // Restart resets the frame counter. Keep all 240 steps in this task.
    document.getElementById('again').click()
    for (let i = 0; i < 240; i++) window.player.step()
    return document.getElementById('message').textContent
  })
  say(!/\.table\b/i.test(bakedHint), 'an ordinary cartridge does not ask for a table at frame 240')
  // A file chooser can mark the current game but its label is not a toggle button.
  const name = 'garden_'.repeat(12)
  await keys.setInputFiles('#file', {name: name + '.gbc', mimeType: 'application/octet-stream',
    buffer: require('fs').readFileSync(path.join(__dirname, '../../scenes/test-garden/glow.gbc'))})
  await keys.waitForFunction(name => document.getElementById('about').textContent === name, name)
  await resize(320)
  say(await keys.evaluate(() => {
    const about = document.getElementById('about')
    return about.scrollWidth <= about.clientWidth && document.getElementById('file').getAttribute('aria-current') === 'true' &&
      !document.getElementById('own').hasAttribute('aria-pressed')
  }), 'the open game is marked current and its full name fits')
  await keys.selectOption('#pick', {label: 'Garden at night'})
  await keys.waitForFunction(() => document.getElementById('sceneName').textContent === 'Garden at night')
  say(await keys.getAttribute('#file', 'aria-current') !== 'true', 'choosing a scene clears the file selection marker')
  await desktop.close()
  // Freeze animation callbacks so both choices happen before Lakeside's first draw.
  const startup = await b.newContext({reducedMotion: 'no-preference'})
  await startup.route(/^https?:/, route => route.abort())
  const boot = await startup.newPage()
  boot.on('pageerror', e => say(false, 'startup test: ' + e.message))
  await boot.clock.install({time: 1000})
  await boot.clock.pauseAt(61000)
  await boot.goto(baseUrl + '#garden')
  await boot.waitForFunction(() => !!window.player?.lit)
  const colors = () => boot.evaluate(() => ['lit', 'plain'].map(id => {
    const pixels = document.getElementById(id).getContext('2d').getImageData(0, 0, 160, 144).data
    return pixels.some(v => v) ? new Set(new Uint32Array(pixels.buffer)).size : 0
  }))
  await boot.clock.runFor(1000)
  say((await colors()).every(n => n > 1), 'Garden paints both views before the switch')
  const garden = await boot.evaluateHandle(() => window.player.lit)
  await boot.evaluate(() => { location.hash = 'lakeside-night' })
  await boot.waitForFunction(prev => window.player.lit !== prev, garden)
  await garden.dispose()
  await boot.evaluate(() => {
    const gb = window.player.lit, frame = gb.frame.bind(gb)
    window.bootFrames = 0
    gb.frame = () => { window.bootFrames++; return frame() }
  })
  const pause = boot.locator('#pause')
  await pause.press('Enter')
  await boot.clock.runFor(250)
  say((await colors()).every(n => n === 0), 'a new scene clears both old pictures before its first frame')
  say(await boot.evaluate(() => !window.bootFrames && document.getElementById('startup')?.textContent === 'Startup paused'), 'manual startup pause explains the empty screen and holds the emulator')
  await pause.press('Space')
  await boot.emulateMedia({reducedMotion: 'reduce'})
  await boot.waitForFunction(() => document.getElementById('pause').textContent === 'Play')
  await boot.clock.runFor(250)
  const stopped = await boot.evaluate(() => window.bootFrames)
  say(stopped > 0 && (await colors()).every(n => n > 1), 'enabling reduced motion before the first draw finishes a still picture')
  await boot.emulateMedia({reducedMotion: 'no-preference'})
  await boot.clock.runFor(250)
  say(await pause.textContent() === 'Play' && await boot.evaluate(n => window.bootFrames === n, stopped), 'clearing the preference waits for Play')
  // Hold the decoded bytes for Garden. Restart should keep Lakeside even when those bytes arrive.
  await boot.evaluate(() => {
    const read = Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer = async function () {
      Response.prototype.arrayBuffer = read
      const bytes = await read.call(this)
      await new Promise(resolve => { window.finishDecode = resolve })
      return bytes
    }
    location.hash = 'garden'
  })
  await boot.waitForFunction(() => !!window.finishDecode)
  await boot.locator('#again').press('Enter')
  const restarted = await boot.evaluateHandle(() => player.lit)
  await boot.evaluate(() => window.finishDecode())
  say(await boot.evaluate(gb => player.lit === gb && location.hash === '#lakeside-night', restarted), 'Restart wins over a scene still decoding')
  await restarted.dispose()

  // Serve the local page without its play/ folder. Garden stands in for the downloaded scenes.
  const site = 'https://player.invalid/'
  await boot.route(site + 'play.html', r => r.fulfill({path: require('url').fileURLToPath(baseUrl)}))
  let release, attempts = 0
  const hold = new Promise(resolve => { release = resolve })
  await boot.route(site + 'play/lakeside-walk.js*', async r => {
    const n = ++attempts
    if (n === 1) {
      await boot.evaluate(() => { window.waitingForWalk = true })
      await hold
    }
    await r.fulfill({contentType: 'application/javascript', body: `
      scene('lakeside-walk', {get rom() { window.used = ${n}; return GAMES.find(g => g.id === 'garden').rom }})
      window.received = ${n}
    `})
  })
  // The first request fails, the next has unreadable data and the third succeeds.
  let firefly = 0
  await boot.route(site + 'play/firefly.js*', r => {
    if (++firefly === 1) return r.abort()
    const rom = firefly === 2 ? '"AAAA"' : "GAMES.find(g => g.id === 'garden').rom"
    return r.fulfill({contentType:'application/javascript', body:`scene('firefly', {rom:${rom}})`})
  })
  await boot.setViewportSize({width: 390, height: 850})
  await boot.goto(site + 'play.html#firefly')
  const active = id => boot.waitForFunction(id =>
    document.getElementById('g-' + GAMES.findIndex(g => g.id === id)).ariaPressed === 'true', id)
  const pick = boot.locator('#pick')
  await boot.waitForFunction(() => document.getElementById('message').textContent.includes('didn’t arrive'))
  say(await boot.isHidden('#sceneName') && await pick.inputValue() === '', 'a failed first scene leaves the prompt without an empty heading')
  await pick.selectOption({label:'Garden at night'})
  await active('garden')
  const priorGame = await boot.evaluateHandle(() => player.lit)
  await pick.focus()
  await pick.selectOption({label:'Be the firefly'})
  await boot.waitForFunction(() => document.getElementById('message').textContent.includes('couldn’t be read'))
  say(await boot.evaluate(gb => {
    const menu = document.getElementById('pick')
    return player.lit === gb && menu === document.activeElement && menu.selectedOptions[0].textContent === 'Garden at night' &&
      document.getElementById('sceneName').textContent === 'Garden at night'
  }, priorGame), 'a failed switch keeps the game, picker and heading together')
  await priorGame.dispose()
  await pick.selectOption({label:'Be the firefly'})
  await active('firefly')
  say(firefly === 3 && await boot.textContent('#sceneName') === 'Be the firefly', 'retry replaces the unreadable scene data')

  await pick.press('Home')
  await boot.waitForFunction(() => window.waitingForWalk)
  await boot.clock.fastForward(30000)
  const retry = boot.getByRole('button', {name: 'Retry The lakeside walk'})
  const offered = await retry.count() === 1
  say(offered && attempts === 1, 'a slow scene offers Retry without starting another download')
  if (offered) {
    await retry.press('Enter')
    await active('lakeside-walk')
    say(await boot.textContent('#sceneName') === 'The lakeside walk', 'the compact title follows the loaded scene')
    say(await pick.evaluate(el => document.activeElement === el), 'keyboard Retry restores focus to the picker')
  }
  const current = await boot.evaluateHandle(() => player.lit)
  release()
  await boot.waitForFunction(() => window.received === 1)
  if (offered) {
    say(await boot.evaluate(gb => player.lit === gb && window.used === 2, current), 'a late first reply leaves the retry running')
    await pick.press('g')
    await active('garden')
    await boot.evaluate(() => { window.used = 0 })
    await pick.press('Home')
    await active('lakeside-walk')
    say(attempts === 2 && await boot.evaluate(() => window.used === 2), 'reopening the scene uses the cached retry')
  }
  await current.dispose()
  await startup.close()
  // Audio silencing on pause, scene switch, and Sound off, plus graceful Web Audio failure handling.
  const audioCtx = await b.newContext({ viewport: { width: 1280, height: 800 } })
  await audioCtx.route(/^https?:/, r => r.abort())
  await audioCtx.addInitScript(() => {
    window.__audio = { contexts: [], sources: [], resumeCalls: 0, suspendCalls: 0 }
    window.AudioContext = class MockAudioContext {
      constructor(opts) {
        this.opts = opts
        this.state = 'suspended'
        this.currentTime = 0
        this.destination = {}
        window.__audio.contexts.push(this)
      }
      resume() { window.__audio.resumeCalls++; this.state = 'running'; return Promise.resolve() }
      suspend() { window.__audio.suspendCalls++; this.state = 'suspended'; return Promise.resolve() }
      createBuffer(ch, len, rate) {
        const data = Array.from({ length: ch }, () => new Float32Array(len))
        return { numberOfChannels: ch, length: len, sampleRate: rate, getChannelData: i => data[i] }
      }
      createBufferSource() {
        const node = {
          started: false, stopped: false, onended: null,
          connect() {},
          start() { this.started = true },
          stop() { this.stopped = true; this.onended?.() },
        }
        window.__audio.sources.push(node)
        return node
      }
    }
    delete window.webkitAudioContext
  })
  const soundPage = await audioCtx.newPage()
  soundPage.on('pageerror', e => say(false, 'audio test: ' + e.message))
  await soundPage.goto(baseUrl + '#lakeside-day')
  await soundPage.waitForSelector('#games button[aria-pressed=true]')
  await soundPage.click('#sound')
  await soundPage.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'true')
  await soundPage.waitForFunction(() => window.__audio.sources.some(s => s.started && !s.stopped))
  await soundPage.click('#pause')
  say(await soundPage.evaluate(() => window.__audio.sources.length > 0 && window.__audio.sources.every(s => s.stopped)), 'pausing stops active audio sources')
  await soundPage.click('#pause')
  await soundPage.waitForFunction(() => window.__audio.sources.some(s => s.started && !s.stopped))
  const oldSceneLit = await soundPage.evaluateHandle(() => window.player.lit)
  await soundPage.evaluate(() => { window.__beforeSwitch = window.__audio.sources.filter(s => s.started && !s.stopped) })
  await soundPage.locator('#games button', { hasText: 'Garden at night' }).click()
  await soundPage.waitForFunction(prev => window.player.lit !== prev, oldSceneLit)
  await oldSceneLit.dispose()
  say(await soundPage.evaluate(() => window.__beforeSwitch.length > 0 && window.__beforeSwitch.every(s => s.stopped)), 'switching scenes stops previous scene audio sources')
  await soundPage.waitForFunction(() => window.__audio.sources.some(s => s.started && !s.stopped))
  await soundPage.evaluate(() => { window.__beforeMute = window.__audio.sources.filter(s => s.started && !s.stopped) })
  await soundPage.click('#sound')
  await soundPage.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'false')
  const muteCheck = await soundPage.evaluate(async () => {
    const countAtMute = window.__audio.sources.length
    for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r))
    return {
      stoppedAll: window.__beforeMute.length > 0 && window.__beforeMute.every(s => s.stopped),
      suspended: window.__audio.contexts[0]?.state === 'suspended',
      noNewSources: window.__audio.sources.length === countAtMute,
    }
  })
  say(muteCheck.stoppedAll && muteCheck.suspended && muteCheck.noNewSources, 'turning Sound off stops active sources, suspends AudioContext, and schedules no new audio')
  await audioCtx.close()
  // Web Audio constructor throw & rejected resume() must fail gracefully without flipping aria-pressed.
  const blockedCtx = await b.newContext({ viewport: { width: 1280, height: 800 } })
  await blockedCtx.route(/^https?:/, r => r.abort())
  await blockedCtx.addInitScript(() => {
    window.AudioContext = function () { throw new Error('AudioContext blocked') }
    delete window.webkitAudioContext
  })
  const blockedPage = await blockedCtx.newPage()
  blockedPage.on('pageerror', e => say(false, 'blocked audio test: ' + e.message))
  await blockedPage.goto(baseUrl + '#lakeside-day')
  await blockedPage.waitForSelector('#games button[aria-pressed=true]')
  await blockedPage.click('#sound')
  await blockedPage.waitForFunction(() => document.getElementById('say').textContent.includes('Sound'))
  say(await blockedPage.getAttribute('#sound', 'aria-pressed') === 'false', 'AudioContext throw keeps Sound unpressed without page error')
  await blockedPage.evaluate(() => {
    document.getElementById('message').textContent = ''
    window.AudioContext = class {
      constructor() { this.state = 'suspended' }
      resume() { return Promise.reject(new Error('autoplay blocked')) }
    }
  })
  await blockedPage.click('#sound')
  await blockedPage.waitForFunction(() => document.getElementById('say').textContent.includes('Sound'))
  say(await blockedPage.getAttribute('#sound', 'aria-pressed') === 'false', 'rejected AudioContext.resume keeps Sound unpressed without page error')
  await blockedCtx.close()
  // .lamplit v1 bundles: ROM + 68B table, drag-and-drop with 132B table, ROM-only, strict rejections, and playHint clearing.
  const bundleCtx = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' })
  await bundleCtx.route(/^https?:/, r => r.abort())
  const bp = await bundleCtx.newPage()
  bp.on('pageerror', e => say(false, 'bundle test: ' + e.message))
  await bp.goto(baseUrl + '#lakeside-day')
  await bp.waitForSelector('#games button[aria-pressed=true]')
  say((await bp.getAttribute('#file', 'accept')).split(',').includes('.lamplit'), 'file picker accepts .lamplit bundles')
  const sha = buf => crypto.createHash('sha256').update(buf).digest('hex')
  const glowRom = fs.readFileSync(path.join(__dirname, '../../scenes/test-garden/glow.gbc'))
  const ucityTable = fs.readFileSync(path.join(__dirname, 'ucity-night.table'))
  const makeBundle = (rom, tbl, overrides = {}) => {
    const obj = {
      format: 'lamplit-bundle',
      version: 1,
      name: 'glow-night',
      title: 'GLOW',
      cgb: rom[0x143],
      romSize: rom.length,
      romSha256: sha(rom),
      rom: rom.toString('base64'),
    }
    if (tbl) {
      obj.tableSize = tbl.length
      obj.tableSha256 = sha(tbl)
      obj.table = tbl.toString('base64')
    }
    return Object.assign(obj, overrides)
  }
  const bundleBuf = obj => Buffer.from(JSON.stringify(obj), 'utf8')
  const canvasHash = id => bp.evaluate(id => {
    const d = document.getElementById(id).getContext('2d').getImageData(0, 0, 160, 144).data
    let h = 2166136261
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
    return h >>> 0
  }, id)
  // 1. Open ROM + 68B external .table via file input.
  const beforeBundle = await bp.evaluateHandle(() => window.player.lit)
  await bp.setInputFiles('#file', { name: 'glow-night.lamplit', mimeType: 'application/json', buffer: bundleBuf(makeBundle(glowRom, ucityTable)) })
  await bp.waitForFunction(prev => window.player.lit !== prev, beforeBundle)
  await beforeBundle.dispose()
  say(await bp.textContent('#message') === 'Loaded glow-night bundle with light table.' && await bp.textContent('#about') === 'glow-night', 'bundle with table shows crisp status and name')
  const expandedWant = [...Buffer.alloc(64), ...ucityTable]
  await bp.waitForFunction(() => window.player.lit && window.player.lit.isLit(), null, { timeout: 15000 })
  const tableCheck = await bp.evaluate(want => {
    const t = [...window.player.lit.getTable()]
    return !document.body.classList.contains('baked') && window.player.lit.isLit() &&
      t.length === 132 && t.every((v, i) => v === want[i])
  }, expandedWant)
  say(tableCheck, 'bundle expands 68B table to 132B and lights the emulator immediately')
  await bp.waitForFunction(() => {
    const a = document.getElementById('lit').getContext('2d').getImageData(0, 0, 160, 144).data
    const b = document.getElementById('plain').getContext('2d').getImageData(0, 0, 160, 144).data
    let any = false, diff = false
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] || b[i + 3]) any = true
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff = true
    }
    return any && diff
  }, null, { timeout: 15000 })
  await bp.focus('#cut')
  await bp.keyboard.press('Home')
  const ariaAt0 = await bp.getAttribute('#lit', 'aria-label')
  await bp.keyboard.press('End')
  const ariaAt100 = await bp.getAttribute('#lit', 'aria-label')
  say(ariaAt0 === 'Game view with lighting support' && ariaAt100 === 'The game without the light', 'bundle keeps split divider comparing plain vs lit cleanly')
  // 2. Open ROM + 132B table via drag-and-drop.
  const fullTable = Buffer.alloc(132)
  fullTable.set(ucityTable, 64)
  fullTable[0] = 0x52
  const beforeDrop = await bp.evaluateHandle(() => window.player.lit)
  const dropJson = JSON.stringify(makeBundle(glowRom, fullTable, { name: 'glow-drop' }))
  await bp.evaluate(json => {
    const dt = new DataTransfer()
    dt.items.add(new File([json], 'glow-drop.lamplit', { type: 'application/json' }))
    dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  }, dropJson)
  await bp.waitForFunction(prev => window.player.lit !== prev, beforeDrop)
  await beforeDrop.dispose()
  say(await bp.textContent('#message') === 'Loaded glow-drop bundle with light table.' &&
    await bp.evaluate(want => [...window.player.lit.getTable()].every((v, i) => v === want[i]), [...fullTable]),
    'dropping a .lamplit bundle loads ROM and exact 132B table')
  const invalidTable = await bp.evaluate(async () => {
    const p = window.player, current = p.lit, before = current.getTable().slice()
    const bad = new Uint8Array(68)
    bad[67] = 4
    await p.take([new File([bad], 'bad.table')])
    return p.lit === current && current.getTable().every((v, i) => v === before[i]) &&
      /control byte/i.test(document.getElementById('message').textContent)
  })
  say(invalidTable, 'an invalid standalone control byte leaves the game and its fixed table intact')
  // 3. Open ROM-only bundle via file input.
  const beforeOnly = await bp.evaluateHandle(() => window.player.lit)
  await bp.setInputFiles('#file', { name: 'glow-only.lamplit', mimeType: 'application/json', buffer: bundleBuf(makeBundle(glowRom, null, { name: 'glow-only' })) })
  await bp.waitForFunction(prev => window.player.lit !== prev, beforeOnly)
  await beforeOnly.dispose()
  const onlyLitBefore = await canvasHash('lit')
  await bp.waitForFunction(prev => {
    const d = document.getElementById('lit').getContext('2d').getImageData(0, 0, 160, 144).data
    let h = 2166136261
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
    return (h >>> 0) !== prev
  }, onlyLitBefore, { timeout: 15000 })
  say(await bp.textContent('#message') === 'Loaded glow-only bundle.', 'ROM-only .lamplit bundle loads and runs cleanly')
  // 4. Rejections keep the active scene safe and report clear errors in #message.
  const kept = await bp.evaluateHandle(() => window.player.lit)
  const expectRejected = async (label, fileName, buf, needle) => {
    await bp.evaluate(() => { document.getElementById('message').textContent = '' })
    await bp.setInputFiles('#file', { name: fileName, mimeType: 'application/json', buffer: buf })
    await bp.waitForFunction(expected => document.getElementById('message').textContent.includes(expected), needle)
    const got = await bp.evaluate(prev => ({ msg: document.getElementById('message').textContent, same: window.player.lit === prev }), kept)
    say(got.same && got.msg.includes(needle), label)
  }
  await expectRejected('rejects tampered romSha256', 'bad-rom-sha.lamplit', bundleBuf(makeBundle(glowRom, ucityTable, { romSha256: '0'.repeat(64) })), 'ROM SHA-256 checksum mismatch')
  await expectRejected('rejects tampered tableSha256', 'bad-tbl-sha.lamplit', bundleBuf(makeBundle(glowRom, ucityTable, { tableSha256: 'f'.repeat(64) })), 'light table SHA-256 checksum mismatch')
  await expectRejected('rejects uppercase romSha256', 'upper-sha.lamplit', bundleBuf(makeBundle(glowRom, null, { romSha256: sha(glowRom).toUpperCase() })), '64 lowercase hex')
  await expectRejected('rejects wrong format', 'bad-fmt.lamplit', bundleBuf(makeBundle(glowRom, null, { format: 'other-bundle' })), 'unsupported format or version')
  await expectRejected('rejects wrong version', 'bad-ver.lamplit', bundleBuf(makeBundle(glowRom, null, { version: 2 })), 'unsupported format or version')
  await expectRejected('rejects malformed JSON', 'bad.lamplit', Buffer.from('{not json', 'utf8'), 'couldn’t parse JSON')
  await expectRejected('rejects bad base64', 'bad-b64.lamplit', bundleBuf(makeBundle(glowRom, null, { rom: 'not!base64' })), 'canonical base64')
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const canonRomB64 = glowRom.toString('base64')
  const idx = canonRomB64.endsWith('=') ? canonRomB64.length - 2 : -1
  const nonCanonRomB64 = idx >= 0
    ? canonRomB64.slice(0, idx) + alphabet[(alphabet.indexOf(canonRomB64[idx]) ^ 1)] + canonRomB64.slice(idx + 1)
    : ''
  say(nonCanonRomB64.length === canonRomB64.length && nonCanonRomB64 !== canonRomB64, 'test ROM produces padded base64 for canonical check')
  await expectRejected('rejects non-canonical padded base64', 'noncanon.lamplit', bundleBuf(makeBundle(glowRom, null, { rom: nonCanonRomB64 })), 'canonical base64')
  await expectRejected('rejects mismatched romSize', 'bad-size.lamplit', bundleBuf(makeBundle(glowRom, null, { romSize: glowRom.length + 1 })), 'ROM size does not match')
  const partialTable = makeBundle(glowRom, ucityTable)
  delete partialTable.tableSha256
  await expectRejected('rejects incomplete table metadata', 'partial-tbl.lamplit', bundleBuf(partialTable), 'incomplete light table metadata')
  const noTitle = makeBundle(glowRom, null)
  delete noTitle.title
  await expectRejected('rejects missing title', 'no-title.lamplit', bundleBuf(noTitle), 'title must be a string')
  const reserved = Buffer.from(ucityTable)
  reserved[67] = 4
  await expectRejected('rejects reserved control bits', 'reserved.lamplit', bundleBuf(makeBundle(glowRom, reserved)), 'invalid light table control byte')
  const badLogoRom = Buffer.from(glowRom)
  badLogoRom[0x104] ^= 0xff
  await expectRejected('rejects ROM with bad Nintendo logo', 'bad-logo.lamplit', bundleBuf(makeBundle(badLogoRom, null)), 'valid Game Boy header')
  const badSumRom = Buffer.from(glowRom)
  badSumRom[0x14d] ^= 0xff
  await expectRejected('rejects ROM with bad header checksum', 'bad-sum.lamplit', bundleBuf(makeBundle(badSumRom, null)), 'valid Game Boy header')
  await expectRejected('rejects CGB flag mismatch', 'bad-cgb.lamplit', bundleBuf(makeBundle(glowRom, null, { cgb: glowRom[0x143] ^ 0x40 })), 'CGB flag does not match')
  const hugeBundle = await bp.evaluate(async prev => {
    let read = false
    await window.player.take([{
      name: 'huge.lamplit',
      size: 16 * 1024 * 1024 + 1,
      text() { read = true; throw new Error('must not read oversized bundle') },
      arrayBuffer() { read = true; throw new Error('must not read oversized bundle') },
    }])
    return { read, msg: document.getElementById('message').textContent, same: window.player.lit === prev }
  }, kept)
  say(!hugeBundle.read && hugeBundle.same && hugeBundle.msg.includes('too large'), 'oversized .lamplit bundle is rejected before reading its bytes')
  const multiReject = await bp.evaluate(async prev => {
    await window.player.take([
      new File(['{}'], 'a.lamplit', { type: 'application/json' }),
      new File([new Uint8Array(68)], 'b.table', { type: 'application/octet-stream' }),
    ])
    return { msg: document.getElementById('message').textContent, same: window.player.lit === prev }
  }, kept)
  say(multiReject.same && multiReject.msg === 'Open one .lamplit bundle at a time.', 'opening a .lamplit bundle alongside another file is rejected cleanly')
  // Fail closed when crypto.subtle is unavailable.
  const noCrypto = await bp.evaluate(async ({ json, prev }) => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
    const saved = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} })
    try {
      await window.player.take([new File([json], 'nocrypto.lamplit', { type: 'application/json' })])
    } finally {
      if (desc) Object.defineProperty(globalThis, 'crypto', desc)
      else globalThis.crypto = saved
    }
    return { msg: document.getElementById('message').textContent, same: window.player.lit === prev }
  }, { json: JSON.stringify(makeBundle(glowRom, null)), prev: kept })
  say(noCrypto.same && noCrypto.msg.includes('cannot verify SHA-256'), 'missing crypto.subtle fails closed without replacing active scene')
  await kept.dispose()
  // A late file read must not replace a restarted game or a more recent table.
  const ordered = await bp.evaluate(async ({json, table}) => {
    function delayedBundle() {
      let release
      const read = window.player.take([{
        name: 'earlier.lamplit', size: json.length,
        text: () => new Promise(resolve => { release = () => resolve(json) }),
      }])
      return async () => { release(); await read }
    }
    const finishFirst = delayedBundle()
    document.getElementById('again').click()
    const restarted = window.player.lit
    await finishFirst()
    const restartOK = window.player.lit === restarted
    const finishSecond = delayedBundle(), previous = window.player.lit
    await window.player.take([new File([new Uint8Array(table)], 'latest.table')])
    await finishSecond()
    return {restartOK, tableOK: window.player.lit === previous && previous.getTable().every((v, i) => v === table[i])}
  }, {json: JSON.stringify(makeBundle(glowRom, ucityTable)), table: [...fullTable]})
  say(ordered.restartOK, 'Restart wins over an earlier bundle read')
  say(ordered.tableOK, 'a new table wins over an earlier bundle read')

  // An explicit off table is valid. A later load error must outlast the frame-240 hint.
  const preserved = await bp.evaluate(async json => {
    const p = window.player, message = document.getElementById('message')
    await p.take([new File([json], 'off.lamplit')])
    if (document.getElementById('about').textContent !== 'glow-off') return false
    document.getElementById('again').click()
    const current = p.lit
    for (let i = 0; i < 239; i++) p.step()
    // Empty files are rejected before any asynchronous read or animation frame.
    await p.take([new File([], 'empty.lamplit')])
    const error = message.textContent
    p.step()
    return error.includes('empty.lamplit') && message.textContent === error && p.lit === current && !current.isLit()
  }, JSON.stringify(makeBundle(glowRom, Buffer.alloc(68), { name: 'glow-off' })))
  const unfinished = await bp.evaluate(async () => {
    const p = player, current = p.lit
    await p.take([new File([new Uint8Array(32768)], 'unfixed.gbc')])
    return document.getElementById('message').textContent.startsWith('unfixed.gbc isn\u2019t a finished Game Boy game.') && p.lit === current
  })
  say(unfinished, 'a file of the right size that is no game says so, and the scene goes on')
  say(preserved, 'frame 240 keeps the newer file error when the loaded table turns lighting off')

  // Use a padded Garden cartridge with a matching 4 MiB header and checksums.
  const large = Buffer.alloc(4 * 1024 * 1024)
  glowRom.copy(large)
  large[0x147] = 0x19 // MBC5
  large[0x148] = 7
  large.fill(0, 0x14d, 0x150)
  for (let i = 0x134; i < 0x14d; i++) large[0x14d] -= large[i] + 1
  large.writeUInt16BE(large.reduce((sum, v) => sum + v, 0) & 65535, 0x14e)
  await bp.setInputFiles('#file', {name: 'large-garden.lamplit', mimeType: 'application/json',
    buffer: bundleBuf(makeBundle(large, fullTable, {name: 'large-garden'}))})
  await bp.waitForFunction(() => document.getElementById('message').textContent.includes('large-garden'))
  say(await bp.textContent('#about') === 'large-garden', '4 MiB ROM opens with canonical base64')
  // 5. Reduced-motion playHint clears on Play even when #pending has text.
  await bp.emulateMedia({ reducedMotion: 'reduce' })
  await bp.setInputFiles('#file', { name: 'glow-rm.lamplit', mimeType: 'application/json', buffer: bundleBuf(makeBundle(glowRom, null, { name: 'glow-rm' })) })
  await bp.waitForFunction(() => document.getElementById('message').textContent === 'Press Play to start your game.')
  await bp.evaluate(() => { document.getElementById('pending').textContent = 'Pending status' })
  await bp.click('#pause')
  say(await bp.textContent('#message') === '', 'Play clears playHint from #message even when #pending is non-empty')
  await bundleCtx.close()
  await b.close(); console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(bad ? 1 : 0);
})();
