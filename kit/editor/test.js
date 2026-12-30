// SPDX-License-Identifier: MIT
// Exercise the editor with the built-in garden. Run from the project root.
//   node kit/editor/test.js
//   BROWSER=firefox node kit/editor/test.js
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const playwright = require(process.env.PLAYWRIGHT || 'playwright');
const engine = process.env.BROWSER || 'chromium';

async function area(p) {
  const keys = async (...list) => { for (const key of list) await p.keyboard.press(key); };
  const focus = async selector => assert(await p.locator(selector + ':focus-visible').count(), 'expected focus on ' + selector);
  const state = () => p.evaluate(() => {
    const s = window.desk.state();
    return { dirty: s.dirty, splits: s.splits.size, table: [...s.table], text: s.text };
  });
  const before = await state();
  const position = p.locator('#position');
  await p.locator('#freeze').press('Tab');
  await focus('#area');
  await keys('Enter', 'Space', 'Shift+ArrowRight', 'ArrowDown');
  await focus('#stage.frozen');
  assert.match(await position.textContent(), /X 88, Y 73.*9 by 2/);
  await keys('Escape');
  await focus('#area');
  assert.equal(await position.textContent(), '');
  assert(await p.locator('#cursor').isHidden());
  assert(await p.locator('#undo').isDisabled());
  assert.deepEqual(await state(), before, 'cancel changed the garden');

  // Select a 9 by 9 box in the garden, split its tile and light it.
  await keys('Space', 'Enter', 'Shift+ArrowRight', 'Shift+ArrowDown');
  assert.match(await position.textContent(), /X 88, Y 80.*9 by 9/);
  await keys('Space');
  await focus('#which input[value=all]:checked');
  assert.match(await p.locator('#onename').textContent(), /area/);
  await keys('ArrowRight');
  await focus('#which input[value=one]:checked');
  const split = await state();
  assert.equal(split.splits, 1);
  await keys('Tab', 'ArrowRight');
  await focus('#kind input[value=glow]:checked');
  const lit = await state();
  assert(lit.dirty);
  assert.notDeepEqual(lit.table, split.table);
  assert.notEqual(lit.text, split.text, 'generated table missed the change');

  // Escape from the control returns to the screen. Reach Undo without a pointer.
  await keys('Escape');
  await focus('#stage.frozen');
  await keys('Shift+Tab', 'Shift+Tab', 'Shift+Tab');
  await focus('#undo');
  await keys('Enter');
  assert.deepEqual(await state(), split, 'first Undo should remove only the light');
  await keys('Enter');
  assert.deepEqual(await state(), before, 'second Undo should restore the original table');
  assert(await p.locator('#undo').isDisabled());

  // Pressing Undo again with no changes left should keep the game frozen.
  await keys('Space', 'Enter');
  assert(await p.locator('#stage.frozen').count(), 'extra Space after Undo resumed the game');
  await focus('#undo');
  assert.deepEqual(await state(), before);
  await keys('Tab');
  await focus('#sample');
  assert(await p.locator('#undo:disabled').count(), 'Undo should disable on blur');

  // A new change enables Undo again. Escape still sends keys to the game.
  const day = p.getByRole('button', { name: 'Day', exact: true });
  await day.press('Enter');
  await keys('Escape', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab');
  await focus('#undo');
  await keys('Space');
  await focus('#undo[aria-disabled=true]');
  await keys('Escape');
  await focus('#stage.frozen');
  await keys('Space');
  await focus('#stage:not(.frozen)');
  await keys('Space');
  await focus('#stage.frozen');

  // Move focus before the pointerup timer runs. It must leave the new control alone.
  await day.evaluate(button => {
    button.addEventListener('click', () => document.getElementById('sample').focus({ preventScroll: true }), { once: true });
  });
  await day.click();
  await p.evaluate(() => new Promise(done => setTimeout(done, 0)));
  assert(await p.locator('#sample:focus').count(), 'a late pointer callback moved focus off the garden button');

  // Read the native state in the click itself, before a later blur can change it.
  const undo = p.locator('#undo');
  const atClick = await undo.evaluateHandle(button => {
    const result = {};
    button.addEventListener('click', () => { result.disabled = button.disabled; }, { once: true });
    return result;
  });
  await undo.click();
  assert.equal((await atClick.jsonValue()).disabled, true, 'pointer Undo should disable immediately');
  await atClick.dispose();
  await p.locator('#undo:disabled:not(:focus)').waitFor({ state: 'attached', timeout: 5000 });
  await keys('Tab');
  await focus('#sample');
}

async function garden(p) {
  const key = k => p.keyboard.press(k), cells = p.locator('#grid button');
  const visible = async i => assert(await cells.nth(i).evaluate(e => {
    const r = e.getBoundingClientRect(), grid = e.parentElement.getBoundingClientRect();
    return e.matches(':focus-visible') && r.left >= grid.left - 0.5 && r.right <= grid.right + 0.5 &&
      r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e;
  }), 'palette cell ' + i + ' lost focus or is clipped');
  const range = async (id, value) => assert.deepEqual(await p.evaluate(() => {
    const e = document.activeElement;
    return [e.id, +e.value, +e.parentElement.querySelector('output')?.textContent];
  }), [id, value, value], id + ' and its displayed value');

  await p.locator('#stage.frozen').waitFor();
  await area(p);
  const summary = p.locator('#all summary');
  await summary.press('Enter');
  assert.equal(await cells.count(), 128);
  // Put the longest mark on two adjacent colors just above the small layout.
  for (let i = 0; i < 2; i++) {
    await summary.press('Tab');
    // Firefox can focus the scrollable palette before its first button.
    if (await p.locator('#grid:focus-visible').count()) await key('Tab');
    if (i) await key('Tab');
    await visible(i);
    await key('Enter');
    assert(await p.locator('#kind input:checked:focus-visible').count(), 'no color controls after Enter');
    await p.locator('#kind input[value=glow]').press('Space');
    for (const [id, max] of [['glow', 15], ['block', 14]]) {
      await key('Tab'); await key('End');
      await key('ArrowLeft'); await range(id, max - 1);
      await key('ArrowRight'); await range(id, max);
    }
  }
  assert.deepEqual(await cells.evaluateAll(list => list.slice(0, 2).map(e => e.textContent)), ['G15B14', 'G15B14']);
  assert(await cells.evaluateAll(list => {
    const text = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
    return text(list[0]).right <= text(list[1]).left;
  }), 'adjacent palette marks overlap');
  // The two-column layout narrows the palette again.
  await p.setViewportSize({ width: 861, height: 740 });
  await p.locator('#kind input:checked').press('Shift+Tab');
  await visible(127);

  // On a narrow screen a long code sample needs the arrow keys for scrolling.
  await p.setViewportSize({ width: 320, height: 740 });
  const code = p.locator('#boxes pre').nth(1);
  assert(await code.evaluate(e => e.scrollWidth > e.clientWidth), 'expected a wide code sample');
  await p.locator('#boxes button').nth(1).press('Tab');
  assert(await code.evaluate(e => e.matches(':focus-visible')), 'Tab skipped the code');
  await key('ArrowRight');
  await p.waitForFunction(() => document.querySelector('#boxes pre:focus')?.scrollLeft > 0, null, {timeout: 2000});
  await key('Space');
  assert(await p.locator('#stage.frozen').count(), 'scrolling a code sample started the game');
}

async function largeText(browser, file) {
  const p = await browser.newPage({ viewport: {width: 320, height: 740}, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', offline: true });
  await p.goto(file);
  await p.locator('#stage.frozen').waitFor();
  await p.evaluate(() => { document.documentElement.style.webkitTextSizeAdjust = '200%'; for (const id of ['eveningmore', 'files']) document.getElementById(id).open = true; });
  await p.locator('#label').fill('a_long_light_name_for_the_garden');
  const pad = await p.locator('#pad button').evaluateAll(list => list.map(el => +el.dataset.k));
  assert.deepEqual(pad.sort((a, b) => a - b), [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.equal(await p.locator('#kit label').count(), 2);
  assert.equal(await p.locator('#save').count(), 1);
  // A wider system font can overflow both Select and Start at double size.
  for (const width of [320, 350, 351, 353, 360, 384, 385, 480]) {
    await p.setViewportSize({width, height: 740});
    for (const face of ['', '"DejaVu Sans", system-ui, sans-serif']) {
      await p.evaluate(font => { document.body.style.fontFamily = font; }, face);
      await checkLabels(width, face || 'default');
    }
  }
  await p.close();

  async function checkLabels(width, face) {
    assert(await p.evaluate(w => innerWidth === w && document.documentElement.scrollWidth <= w, width),
      'horizontal overflow at ' + width + 'px with ' + face);
    for (const e of await p.locator('#pad button, #kit label, #evening label, #save').all()) {
      assert(await e.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = el.getBoundingClientRect(), text = range.getBoundingClientRect();
        return parseFloat(getComputedStyle(el).fontSize) >= 32 && text.width > 0 &&
          box.width >= 44 && box.height >= 44 &&
          text.top >= box.top - 1 && text.bottom <= box.bottom + 1 &&
          text.left >= box.left - 1 && text.right <= box.right + 1 && box.left >= 0 && box.right <= innerWidth;
      }), (await e.textContent()) + ' clipped or too small at ' + width + 'px with ' + face);
    }
  }
}

(async () => {
  assert(['chromium', 'firefox'].includes(engine), 'Use BROWSER=chromium or BROWSER=firefox');
  const browser = await playwright[engine].launch({ args: engine === 'chromium' ? ['--no-sandbox'] : [] });
  try {
    const p = await browser.newPage({ viewport: { width: 421, height: 740 }, reducedMotion: 'reduce', acceptDownloads: false, offline: true });
    const faults = [];
    p.on('pageerror', e => faults.push(e.message));
    p.on('filechooser', () => faults.push('unexpected file chooser'));
    p.on('download', () => faults.push('unexpected download'));
    await p.route(/^https?:/, r => { faults.push('unexpected web request'); return r.abort(); });
    const file = pathToFileURL(path.resolve(__dirname, '../editor.html')).href;
    await p.goto(file);
    assert.equal(p.url(), file);
    await garden(p);
    if (engine === 'chromium') await largeText(browser, file);
    assert.deepEqual(faults, []);
    console.log('ok   editor area, Undo, palette and sliders in', engine, browser.version());
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
