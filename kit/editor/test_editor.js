// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// test_editor.js: tests kit/editor.html in a real browser via Playwright.
//   PLAYWRIGHT=/path/to/playwright node kit/editor/test_editor.js [kit/editor.html]
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const pagePath = path.resolve(process.argv[2] || path.join(__dirname, '../editor.html'));

async function clickStage(page, gx, gy) {
  const box = await page.locator('#stage').boundingBox();
  await page.mouse.click(box.x + (gx + 0.5) / 160 * box.width, box.y + (gy + 0.5) / 144 * box.height);
}

// Find a screen pixel matching a predicate on the current frozen frame by scanning tile centers,
// or by inspecting #pic / desk state after clicking candidate positions.
// Even better: in the garden example (kit/example/gbdk/main.c), the lamp is 2x2 tiles at (9,7)-(10,8)
// -> pixels x=72..87, y=56..71; walls (bg palette 2 first set) border the garden.
// We probe a few pixels directly via clickStage when needed, or inspect the rendered canvas.
const tests = {
  async 'garden example loads, renders, and freezes/unfreezes'(page, assert) {
    const info = await page.evaluate(() => {
      const ctx = document.getElementById('pic').getContext('2d');
      const data = ctx.getImageData(0, 0, 160, 144).data;
      let nonZero = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] || data[i + 1] || data[i + 2]) nonZero++;
      }
      return {
        nonZero,
        whose: document.getElementById('whose').textContent,
        dirty: window.desk.state().dirty,
        freezeText: document.getElementById('freeze').textContent,
        areaHidden: document.getElementById('area').hidden,
      };
    });
    assert(info.nonZero > 1000, `canvas appears blank (${info.nonZero} lit pixels)`);
    assert(info.whose.includes('brings its own light table'), `unexpected #whose: ${info.whose}`);
    assert(info.dirty === false, 'garden starts dirty');
    assert(info.freezeText === 'Freeze the picture', `unexpected freeze label: ${info.freezeText}`);
    assert(info.areaHidden === true, '#area should be hidden while playing');

    await page.click('#freeze');
    assert(await page.textContent('#freeze') === 'Play on', 'freeze did not switch to Play on');
    assert(await page.evaluate(() => document.getElementById('stage').classList.contains('frozen')), '#stage missing frozen class');
    assert(await page.evaluate(() => !document.getElementById('area').hidden), '#area stayed hidden when frozen');

    await page.click('#freeze');
    assert(await page.textContent('#freeze') === 'Freeze the picture', 'unfreeze did not restore button label');
    assert(await page.evaluate(() => !document.getElementById('stage').classList.contains('frozen')), '#stage kept frozen class');
    assert(await page.evaluate(() => document.getElementById('area').hidden), '#area stayed visible after unfreeze');
    return `${info.nonZero} non-black pixels`;
  },

  async 'click lamp and mark glow, block, and plain'(page, assert) {
    await page.click('#freeze');
    // Scan the 2x2 lamp region (tiles 9..10, 7..8 -> x=72..87, y=56..71) to hit a glowing pixel (color 1 or 2 of bg palette 2 second set).
    let foundLamp = false;
    for (const [x, y] of [[79, 63], [80, 62], [78, 60], [81, 64], [76, 60], [82, 62]]) {
      await clickStage(page, x, y);
      const checked = await page.evaluate(() => document.querySelector('#kind input:checked')?.value);
      const sel = await page.evaluate(() => window.desk.state().selected);
      if (checked === 'glow' && sel != null && (sel & 64)) {
        foundLamp = true;
        break;
      }
    }
    assert(foundLamp, 'could not click glowing lamp pixel in garden example');
    assert(await page.evaluate(() => !document.getElementById('one').hidden), '#one panel stayed hidden');
    assert(await page.evaluate(() => !document.getElementById('glowrow').hidden), '#glowrow hidden for glowing lamp');
    assert((await page.evaluate(() => window.desk.state().how)).includes('To switch this lamp'), 'missing switch-lamp instructions');

    // Mark as block
    await page.locator('#kind input[value="block"]').check({ force: true });
    let state = await page.evaluate(() => {
      const s = window.desk.state();
      const at = (s.selected & 64) ? (s.selected & 63) : (64 + s.selected);
      return {
        mark: s.table[at],
        dirty: s.dirty,
        glowHidden: document.getElementById('glowrow').hidden,
        blockHidden: document.getElementById('blockrow').hidden,
      };
    });
    assert(state.mark > 0 && state.mark < 15, `expected block mark 1..14, got 0x${state.mark.toString(16)}`);
    assert(state.dirty === true, 'marking block did not set dirty');
    assert(state.glowHidden === true && state.blockHidden === false, 'wrong sliders for block');

    // Mark as plain
    await page.locator('#kind input[value="plain"]').check({ force: true });
    state = await page.evaluate(() => {
      const s = window.desk.state();
      const at = (s.selected & 64) ? (s.selected & 63) : (64 + s.selected);
      return {
        mark: s.table[at],
        glowHidden: document.getElementById('glowrow').hidden,
        blockHidden: document.getElementById('blockrow').hidden,
      };
    });
    assert(state.mark === 15, `expected PLAIN (0x0F), got 0x${state.mark.toString(16)}`);
    assert(state.glowHidden === true && state.blockHidden === true, 'sliders still visible for plain');

    // Mark back as glow
    await page.locator('#kind input[value="glow"]').check({ force: true });
    state = await page.evaluate(() => {
      const s = window.desk.state();
      const at = (s.selected & 64) ? (s.selected & 63) : (64 + s.selected);
      return {
        mark: s.table[at],
        glowHidden: document.getElementById('glowrow').hidden,
      };
    });
    assert((state.mark >> 4) > 0, `expected glow high nibble > 0, got 0x${state.mark.toString(16)}`);
    assert(state.glowHidden === false, '#glowrow hidden after marking glow');
    return 'glow -> block -> plain -> glow';
  },

  async 'split off ("Only this") and undo preserves dirty when splits remain'(page, assert) {
    await page.click('#freeze');
    // Find a wall pixel using bg palette 2 first set (palette 2 already has second-set marks from the lamp,
    // so splitting a wall tile leaves edits.size === 0 while splits.size > 0 — the exact undo dirty bug case!).
    let splitReady = false;
    for (let y = 12; y < 120 && !splitReady; y += 8) {
      for (let x = 4; x < 156 && !splitReady; x += 8) {
        await clickStage(page, x, y);
        const ok = await page.evaluate(() => {
          const s = window.desk.state();
          const splitVisible = !document.getElementById('split').hidden && !document.getElementById('which').hidden;
          // Prefer bg palette 2 first set (selected in 8..11) so clicked.joined === true and edits stays empty
          return splitVisible && s.selected >= 8 && s.selected <= 11;
        });
        if (ok) splitReady = true;
      }
    }
    assert(splitReady, 'could not find a splittable bg palette 2 wall tile in garden example');

    // Split off ("Only this")
    await page.locator('#which input[value="one"]').check({ force: true });
    let afterSplit = await page.evaluate(() => {
      const s = window.desk.state();
      return {
        editsSize: s.edits.size,
        splitsSize: s.splits.size,
        dirty: s.dirty,
        how: s.how,
      };
    });
    assert(afterSplit.splitsSize > 0, 'splitOff did not record splits');
    assert(afterSplit.editsSize === 0, `expected 0 edits on joined split to exercise splits-only undo, got ${afterSplit.editsSize}`);
    assert(afterSplit.dirty === true, 'splitOff did not set dirty');
    assert(afterSplit.how.includes('LIGHT_SECOND'), 'generated code missing LIGHT_SECOND for split tile');

    // Make one more edit (ambient mood) so edits.size > 0 && splits.size > 0
    await page.click('#moods button[data-m="92,52,46"]');
    const afterMood = await page.evaluate(() => ({
      editsSize: window.desk.state().edits.size,
      splitsSize: window.desk.state().splits.size,
      dirty: window.desk.state().dirty,
    }));
    assert(afterMood.editsSize > 0 && afterMood.splitsSize > 0 && afterMood.dirty, 'mood edit failed');

    // Undo once: edits returns to 0, splits is still > 0 -> dirty MUST stay true!
    await page.click('#undo');
    const afterUndo1 = await page.evaluate(() => ({
      editsSize: window.desk.state().edits.size,
      splitsSize: window.desk.state().splits.size,
      dirty: window.desk.state().dirty,
      whose: document.getElementById('whose').textContent,
      undoDisabled: document.getElementById('undo').disabled,
    }));
    assert(afterUndo1.editsSize === 0, `expected edits.size === 0 after first undo, got ${afterUndo1.editsSize}`);
    assert(afterUndo1.splitsSize > 0, 'splits disappeared after first undo');
    assert(afterUndo1.dirty === true, 'undo wrongly cleared dirty while splits.size > 0');
    assert(afterUndo1.whose.includes('aren\u2019t saved yet'), '#whose stopped warning about unsaved split');
    assert(afterUndo1.undoDisabled === false, '#undo wrongly disabled with split still in history');

    // Undo a second time: both edits and splits are 0 -> dirty becomes false and Undo disables
    await page.click('#undo');
    const afterUndo2 = await page.evaluate(() => ({
      editsSize: window.desk.state().edits.size,
      splitsSize: window.desk.state().splits.size,
      dirty: window.desk.state().dirty,
      undoDisabled: document.getElementById('undo').disabled,
    }));
    assert(afterUndo2.editsSize === 0 && afterUndo2.splitsSize === 0, 'second undo did not clear splits');
    assert(afterUndo2.dirty === false, 'dirty stayed true after undoing all edits and splits');
    assert(afterUndo2.undoDisabled === true, '#undo stayed enabled when past is empty');
    return `split ${afterSplit.splitsSize} tile(s), undo kept dirty until split undone`;
  },

  async 'late Copy cannot clear the changes restored by keyboard Undo'(page, assert) {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {writeText: text => new Promise(resolve => {
          window.__pendingText = text;
          window.__finishCopy = resolve;
        })},
      });
    });
    await page.locator('#moods button[data-m="92,52,46"]').press('Enter');
    const dusk = await page.evaluate(() => window.desk.state().text);
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    const day = await page.evaluate(() => window.desk.state().text);
    await page.locator('#copy').press('Enter');
    await page.locator('#undo').press('Enter');
    assert(await page.evaluate(() => window.desk.state().dirty), 'Undo should restore unsaved changes');
    await page.evaluate(() => window.__finishCopy());
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copied earlier table');
    assert((await page.textContent('#copyNote')).includes('earlier table'), 'missing earlier table notice');
    const after = await page.evaluate(() => {
      const {text, dirty} = window.desk.state();
      const close = new Event('beforeunload', {cancelable: true});
      window.dispatchEvent(close);
      return {sent: window.__pendingText, text, dirty, guarded: close.defaultPrevented};
    });
    assert(day !== dusk && after.sent === day && after.text === dusk, 'Copy and Undo should refer to different tables');
    assert(after.dirty && after.guarded, 'late Copy cleared the unsaved changes restored by Undo');
    return 'Copy wrote Day and Dusk still needs saving';
  },

  async 'moving the slider after Copy finishes keeps one Undo and warns before closing'(page, assert) {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {writeText: text => new Promise(resolve => {
          window.__sent = text;
          window.__finishCopy = resolve;
        })},
      });
    });
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    await page.locator('#copy').press('Enter');
    const red = page.locator('#r');
    await red.evaluate(el => el.scrollIntoView({block: 'center'}));
    const box = await red.boundingBox();
    const move = fraction => page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2);
    await move(.99);
    await page.mouse.down();
    await move(.22);
    assert(await page.evaluate(() => window.desk.state().text !== window.__sent), 'drag never changed the table');
    await move(.999);
    assert(await red.inputValue() === '255', 'drag did not return to the original red');
    await page.evaluate(() => window.__finishCopy());
    await page.waitForFunction(() => !window.desk.state().dirty);
    await move(.54);
    await page.mouse.up();
    const after = await page.evaluate(() => {
      const close = new Event('beforeunload', {cancelable: true});
      window.dispatchEvent(close);
      const {text, dirty} = window.desk.state();
      return {changed: text !== window.__sent, dirty, guarded: close.defaultPrevented};
    });
    assert(after.changed && after.dirty && after.guarded, 'further movement lost the close warning');
    await page.locator('#undo').press('Enter');
    assert(await page.evaluate(() => window.desk.state().text === window.__sent), 'one Undo did not restore Day');
    return 'continued drag protected after Copy finished';
  },

  async 'Escape during a slider drag keeps one Undo step'(page, assert) {
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    const day = await page.evaluate(() => window.desk.state().text);
    const red = page.locator('#r');
    await red.evaluate(el => el.scrollIntoView({block: 'center'}));
    const box = await red.boundingBox();
    const move = fraction => page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2);
    await move(.99);
    await page.mouse.down();
    await move(.22);
    const middle = await red.inputValue();
    await page.keyboard.press('Escape');
    assert(await page.locator('#stage:focus').count(), 'Escape did not return focus to the game');
    await move(.54);
    await page.mouse.up();
    assert(middle !== '255' && await red.inputValue() !== middle, 'drag must move on both sides of Escape');
    await page.locator('#undo').press('Enter');
    assert(await page.evaluate(() => window.desk.state().text) === day, 'Undo stopped at the point of Escape');
    return 'one Undo restores Day across a focus change';
  },

  async 'returning a slider to its starting value ends the Undo step'(page, assert) {
    const red = page.locator('#r');
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    await red.evaluate(el => el.scrollIntoView({block: 'center'}));
    const box = await red.boundingBox();
    const move = fraction => page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2);
    await move(.99);
    await page.mouse.down();
    await move(.22);
    assert(await red.inputValue() !== '255', 'first drag never moved');
    await move(.999);
    await page.mouse.up();
    assert(await red.inputValue() === '255', 'first drag did not return to Day');

    // Returning to 255 can end a pointer gesture without firing change.
    await page.locator('#moods button[data-m="92,52,46"]').press('Enter');
    const dusk = await page.evaluate(() => window.desk.state().text);
    await red.press('ArrowRight');
    assert(await red.inputValue() === '93', 'second edit never moved');
    await page.locator('#undo').press('Enter');
    assert(await page.evaluate(() => window.desk.state().text) === dusk, 'Undo skipped Dusk');
    return 'one Undo restores Dusk after the next edit';
  },

  async 'only one clipboard write at a time, including the fallback'(page, assert) {
    await page.evaluate(() => {
      window.__requests = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {writeText: text => new Promise((resolve, reject) => {
          window.__requests.push({text, resolve, reject});
        })},
      });
      document.execCommand = cmd => {
        if (cmd !== 'copy') return false;
        window.__fallback = document.querySelector('textarea').value;
        return true;
      };
    });
    const copy = page.locator('#copy');
    await page.locator('#moods button[data-m="92,52,46"]').press('Enter');
    const dusk = await page.evaluate(() => window.desk.state().text);
    await copy.press('Enter');
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    const day = await page.evaluate(() => window.desk.state().text);
    // Activate despite aria-disabled, just as a second Enter can.
    await page.evaluate(() => {
      document.getElementById('copy').click();
      document.querySelector('#boxes button').click();
    });
    assert(await page.evaluate(() => window.__requests.length === 1), 'started overlapping writes');
    await page.evaluate(() => window.__requests[0].reject(new Error('denied')));
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copied earlier table');
    assert(await page.evaluate(() => window.__fallback) === dusk, 'fallback used different text');
    assert(await page.evaluate(() => window.desk.state().dirty), 'late fallback cleared the Day edit');
    await copy.press('Enter');
    const sent = await page.evaluate(() => {
      const request = window.__requests.at(-1);
      request.resolve();
      return request.text;
    });
    assert(sent === day && day !== dusk, 'retry did not copy Day');
    assert(!await page.evaluate(() => window.desk.state().dirty), 'successful retry still asks to save');
    return 'no overlapping writes, successful retry copied Day';
  },

  async 'Copy recovers from a stalled request without a late fallback'(page, assert) {
    await page.clock.install();
    await page.evaluate(() => {
      window.__copies = [];
      window.__fallbacks = 0;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {writeText: text => new Promise((resolve, reject) => {
          window.__copies.push({text, resolve, reject});
        })},
      });
      document.execCommand = () => { window.__fallbacks++; return true; };
    });
    await page.locator('#moods button[data-m="92,52,46"]').press('Enter');
    const copy = page.locator('#copy');
    await copy.press('Enter');
    assert(await copy.getAttribute('aria-disabled') === 'true', 'pending Copy is still available');
    await page.clock.fastForward(30001);
    assert(await copy.textContent() === 'Timed out', 'clipboard permission wait did not end');
    assert((await page.textContent('#copyNote')).includes('timed out'), 'timeout was not announced');
    assert(!await page.locator('#copy[aria-disabled], #boxes button[aria-disabled]').count(), 'Copy stayed locked');
    assert(await page.evaluate(() => window.desk.state().dirty), 'timeout marked changes saved');
    await page.locator('#moods button[data-m="255,255,255"]').press('Enter');
    await copy.press('Enter');
    await page.evaluate(() => window.__copies[1].resolve());
    await page.evaluate(() => window.__copies[0].reject(new Error('late refusal')));
    assert(await page.evaluate(() => window.__fallbacks === 0), 'expired request ran a fallback');
    assert((await page.textContent('#copyNote')).includes('earlier copy'), 'missing warning about the older write');
    assert(await page.evaluate(() => window.desk.state().dirty), 'ambiguous clipboard order marked edits saved');
    // With both requests settled, the next Copy can safely clear the warning.
    await copy.press('Enter');
    await page.evaluate(() => window.__copies[2].resolve());
    assert(await copy.textContent() === 'Copied' && !await page.textContent('#copyNote'), 'stale clipboard result');
    assert(!await page.evaluate(() => window.desk.state().dirty), 'new Copy did not mark the current table saved');
    return 'timeout released controls and protected edits until an unambiguous Copy';
  },

  async 'rapid double-click on Copy button restores original label'(page, assert) {
    await page.evaluate(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async text => {
            window.__copied.push(text);
          },
        },
      });
    });
    assert(await page.textContent('#copy') === 'Copy table', 'initial #copy label was not "Copy table"');

    await page.click('#copy');
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copied', null, { timeout: 2000 });
    await page.waitForTimeout(150);
    // Click again while button text is already "Copied"
    await page.click('#copy');
    await page.waitForTimeout(50);
    assert(await page.textContent('#copy') === 'Copied', 'second rapid click did not keep "Copied" feedback');

    // Wait past the 1500ms reset window
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copy table', null, { timeout: 3000 });
    const count = await page.evaluate(() => window.__copied.length);
    assert(count === 2, `expected 2 clipboard writes, got ${count}`);

    // Also verify a snippet Copy button in #boxes restores to "Copy" on rapid double-click
    const boxCopy = page.locator('#boxes button').first();
    assert(await boxCopy.textContent() === 'Copy', 'initial box copy label was not "Copy"');
    await boxCopy.click();
    await page.waitForFunction(() => document.querySelector('#boxes button').textContent === 'Copied', null, { timeout: 2000 });
    await page.waitForTimeout(150);
    await boxCopy.click();
    await page.waitForFunction(() => document.querySelector('#boxes button').textContent === 'Copy', null, { timeout: 3000 });
    return 'restored "Copy table" and "Copy" after rapid double-clicks';
  },

  async 'copy failure keeps dirty true and preserves focus and scroll'(page, assert) {
    // Make an edit so dirty === true
    await page.click('#moods button[data-m="92,52,46"]');
    assert(await page.evaluate(() => window.desk.state().dirty) === true, 'edit did not set dirty');

    // Force clipboard API rejection AND execCommand returning false, and spy on fallback textarea
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error('denied')),
        },
      });
      window.__execResult = false;
      window.__textareaCheck = null;
      document.execCommand = cmd => {
        if (cmd === 'copy') {
          const ta = document.querySelector('textarea');
          if (ta) {
            window.__textareaCheck = {
              readonly: ta.hasAttribute('readonly'),
              position: ta.style.position,
              insetBlockStart: ta.style.insetBlockStart,
              opacity: ta.style.opacity,
            };
          }
          return window.__execResult;
        }
        return false;
      };
    });

    // Use a shorter viewport so the page actually scrolls, proving fallback copy does not jump scrollY
    await page.setViewportSize({ width: 1280, height: 500 });
    // Focus #copy and activate via keyboard so pointerup blur does not run
    await page.locator('#copy').scrollIntoViewIfNeeded();
    await page.focus('#copy');
    const scrollBefore = await page.evaluate(() => window.scrollY);
    assert(scrollBefore > 0, `expected non-zero scrollY to test scroll preservation, got ${scrollBefore}`);
    await page.keyboard.press('Enter');

    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Couldn\u2019t copy', null, { timeout: 2000 });
    const afterFail = await page.evaluate(() => ({
      dirty: window.desk.state().dirty,
      whose: document.getElementById('whose').textContent,
      activeId: document.activeElement?.id,
      scrollY: window.scrollY,
      leftoverTextareas: document.querySelectorAll('textarea').length,
      ta: window.__textareaCheck,
    }));
    assert(afterFail.dirty === true, 'failed copy cleared dirty');
    assert(afterFail.whose.includes('aren\u2019t saved yet'), 'failed copy cleared unsaved notice');
    assert(afterFail.activeId === 'copy', `focus lost after fallback copy failure: activeElement=${afterFail.activeId}`);
    assert(Math.abs(afterFail.scrollY - scrollBefore) <= 1, `scroll jumped from ${scrollBefore} to ${afterFail.scrollY}`);
    assert(afterFail.leftoverTextareas === 0, 'fallback textarea was not removed');
    assert(afterFail.ta && afterFail.ta.readonly && afterFail.ta.position === 'fixed' && afterFail.ta.opacity === '0', `fallback textarea attributes wrong: ${JSON.stringify(afterFail.ta)}`);

    // Wait for label restore after failure
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copy table', null, { timeout: 3000 });

    // Now let legacy execCommand succeed and confirm dirty becomes false while focus stays on #copy
    await page.evaluate(() => { window.__execResult = true; });
    await page.focus('#copy');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('copy').textContent === 'Copied', null, { timeout: 2000 });
    const afterOk = await page.evaluate(() => ({
      dirty: window.desk.state().dirty,
      activeId: document.activeElement?.id,
    }));
    assert(afterOk.dirty === false, 'successful fallback copy did not clear dirty');
    assert(afterOk.activeId === 'copy', `focus lost after fallback copy success: activeElement=${afterOk.activeId}`);
    return 'dirty preserved on failure, focus & scroll intact';
  },

  async 'rejects tiny, oversized, and bad-checksum files safely and handles dragleave'(page, assert) {
    const beforeTable = await page.evaluate(() => Array.from(window.desk.state().table).join(','));

    // 1. Tiny file via #rom
    await page.setInputFiles('#rom', { name: 'tiny.gbc', mimeType: 'application/octet-stream', buffer: Buffer.alloc(100, 1) });
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('tiny.gbc'), null, { timeout: 3000 });
    assert((await page.textContent('#say')).includes('isn\u2019t a finished Game Boy game'), 'tiny file wrong error');

    // 2. Oversized file (8 MiB + 1 byte) via #rom
    await page.setInputFiles('#rom', { name: 'huge.gbc', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0x800001, 0) });
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('huge.gbc'), null, { timeout: 3000 });
    assert((await page.textContent('#say')).includes('isn\u2019t a finished Game Boy game'), 'oversized file wrong error');

    // 3. Synthetic drop of huge and tiny files verifying arrayBuffer() is NEVER called before size check
    const dropChecks = await page.evaluate(async () => {
      let readCalled = 0;
      const fireDrop = (name, size) => {
        const fakeFile = {
          name,
          size,
          arrayBuffer() { readCalled++; throw new Error('arrayBuffer must not be called for out-of-range size'); },
        };
        const ev = new Event('drop', { cancelable: true });
        Object.defineProperty(ev, 'dataTransfer', { value: { files: [fakeFile] } });
        window.dispatchEvent(ev);
      };
      fireDrop('gigantic.gbc', 1024 * 1024 * 1024);
      const hugeMsg = document.getElementById('say').textContent;
      fireDrop('empty.gbc', 16);
      const tinyMsg = document.getElementById('say').textContent;
      return { readCalled, hugeMsg, tinyMsg };
    });
    assert(dropChecks.readCalled === 0, `arrayBuffer() was called ${dropChecks.readCalled} time(s) for invalid-size drop`);
    assert(dropChecks.hugeMsg.includes('gigantic.gbc') && dropChecks.hugeMsg.includes('isn\u2019t a finished Game Boy game'), `bad huge drop msg: ${dropChecks.hugeMsg}`);
    assert(dropChecks.tinyMsg.includes('empty.gbc') && dropChecks.tinyMsg.includes('isn\u2019t a finished Game Boy game'), `bad tiny drop msg: ${dropChecks.tinyMsg}`);

    // 4. Valid-size 32 KiB file with bad header checksum
    const badRom = Buffer.alloc(0x8000, 0);
    badRom[0x14d] = 0x00; // checksum of all-zero 0x134..0x14c is (0 - 25) & 255 = 231, not 0
    await page.setInputFiles('#rom', { name: 'badsum.gbc', mimeType: 'application/octet-stream', buffer: badRom });
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('badsum.gbc'), null, { timeout: 3000 });
    assert((await page.textContent('#say')).includes('isn\u2019t a finished Game Boy game'), 'bad checksum wrong error');

    // Existing loaded game must still be untouched
    const afterTable = await page.evaluate(() => Array.from(window.desk.state().table).join(','));
    assert(beforeTable === afterTable, 'rejected file corrupted the loaded game');

    // 5. dragleave flicker check: child-to-child dragleave keeps .drop, leaving window clears .drop
    const dragRes = await page.evaluate(() => {
      window.dispatchEvent(new Event('dragover', { cancelable: true }));
      const afterOver = document.body.classList.contains('drop');
      const internalLeave = new Event('dragleave');
      Object.defineProperty(internalLeave, 'relatedTarget', { value: document.getElementById('stage') });
      window.dispatchEvent(internalLeave);
      const afterInternal = document.body.classList.contains('drop');
      const outerLeave = new Event('dragleave');
      Object.defineProperty(outerLeave, 'relatedTarget', { value: null });
      window.dispatchEvent(outerLeave);
      const afterOuter = document.body.classList.contains('drop');
      return { afterOver, afterInternal, afterOuter };
    });
    assert(dragRes.afterOver === true, 'dragover did not add drop class');
    assert(dragRes.afterInternal === true, 'dragleave with relatedTarget flickered off drop class');
    assert(dragRes.afterOuter === false, 'dragleave with null relatedTarget did not clear drop class');
    return 'tiny/huge/bad-checksum rejected before OOM, dragleave stable';
  },

  async 'reserved C identifiers true and false get _scene suffix'(page, assert) {
    await page.fill('#label', 'true');
    let res = await page.evaluate(() => ({
      text: window.desk.state().text,
      how: window.desk.state().how,
      saveLabel: document.getElementById('save').textContent,
    }));
    assert(res.text.includes('const light_table_t true_scene = {'), `expected true_scene in C table, got:\n${res.text.slice(0, 300)}`);
    assert(res.how.includes('#include "true_scene.h"') && res.how.includes('light_set(&true_scene);'), 'true_scene missing from C steps');
    assert(res.saveLabel === 'Save true_scene.h', `unexpected save label: ${res.saveLabel}`);

    await page.fill('#label', 'false');
    res = await page.evaluate(() => ({
      text: window.desk.state().text,
      saveLabel: document.getElementById('save').textContent,
    }));
    assert(res.text.includes('const light_table_t false_scene = {'), 'expected false_scene in C table');
    assert(res.saveLabel === 'Save false_scene.h', `unexpected save label: ${res.saveLabel}`);

    await page.fill('#label', 'TRUE');
    const upperText = await page.evaluate(() => window.desk.state().text);
    assert(upperText.includes('const light_table_t TRUE_scene = {'), 'case-insensitive reserved check missed TRUE');

    // RGBDS assembly check too
    await page.locator('#kit input[value="rgbds"]').check({ force: true });
    const asmText = await page.evaluate(() => window.desk.state().text);
    assert(asmText.includes('TRUE_scene::'), 'RGBDS table missing TRUE_scene::');
    return 'true -> true_scene, false -> false_scene';
  },

  async 'keyboard Select area box selection works cleanly'(page, assert) {
    await page.click('#freeze');
    await page.focus('#area');
    await page.keyboard.press('Enter');

    let state = await page.evaluate(() => ({
      activeId: document.activeElement?.id,
      describedBy: document.getElementById('stage').getAttribute('aria-describedby'),
      cursorHidden: document.getElementById('cursor').hidden,
      position: document.getElementById('position').textContent,
    }));
    assert(state.activeId === 'stage', `expected focus on #stage, got ${state.activeId}`);
    assert(state.describedBy === 'areaHelp', `missing aria-describedby=areaHelp: ${state.describedBy}`);
    assert(state.cursorHidden === false, 'cursor did not appear');
    assert(state.position.includes('X 80, Y 72') && state.position.includes('Set the first corner'), `unexpected position: ${state.position}`);

    // Move by 1 px and 8 px (Shift) and cancel with Escape
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    const movedPos = await page.textContent('#position');
    assert(movedPos.includes('X 79, Y 64'), `expected X 79, Y 64, got ${movedPos}`);

    await page.keyboard.press('Escape');
    const afterEsc = await page.evaluate(() => ({
      activeId: document.activeElement?.id,
      cursorHidden: document.getElementById('cursor').hidden,
      position: document.getElementById('position').textContent,
      describedBy: document.getElementById('stage').getAttribute('aria-describedby'),
    }));
    assert(afterEsc.activeId === 'area', `Escape did not return focus to #area (got ${afterEsc.activeId})`);
    assert(afterEsc.cursorHidden === true && afterEsc.position === '' && afterEsc.describedBy === null, 'Escape did not clean up cursor');

    // Re-enter Select area, set first corner, drag box with Shift+Arrow, set second corner
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Enter'); // first corner at (72, 64)
    const anchoredPos = await page.textContent('#position');
    assert(anchoredPos.includes('Set the second corner'), `anchor not set: ${anchoredPos}`);

    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    const boxPos = await page.textContent('#position');
    assert(boxPos.includes('17 by 17 pixels'), `expected 17 by 17 pixels, got ${boxPos}`);

    await page.keyboard.press('Enter'); // confirm box
    const afterPick = await page.evaluate(() => ({
      cursorHidden: document.getElementById('cursor').hidden,
      oneHidden: document.getElementById('one').hidden,
      selected: window.desk.state().selected,
      focusedControl: !!document.activeElement?.closest('#which, #kind'),
    }));
    assert(afterPick.cursorHidden === true, 'cursor stayed visible after selection');
    assert(afterPick.oneHidden === false, '#one panel did not open');
    assert(afterPick.selected !== null, 'selection did not pick a color');
    assert(afterPick.focusedControl === true, 'focus did not move to #which or #kind radio group');
    return 'Escape cancel + 17x17 keyboard box selection OK';
  },
  async 'an evening shows its light, saves its table and gives its lines'(page, assert) {
    const kit = v => page.locator(`#kit input[value=${v}]`).evaluate(e => { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
    const set = (id, v) => page.locator('#' + id).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const row = y => page.evaluate(y => { const d = document.getElementById('pic').getContext('2d').getImageData(0, y, 160, 8).data; let sum = 0; for (let i = 0; i < d.length; i++) if (i % 4 != 3) sum += d[i]; return sum; }, y);
    const file = async () => {
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#saveevening')]);
      return { name: d.suggestedFilename(), text: require('fs').readFileSync(await d.path(), 'utf8') };
    };
    const values = text => (text.match(/^ +(?:db )?\d[\d, ]*/gm) || []).join(',').match(/\d+/g).length;
    await page.click('#freeze');
    await page.fill('#label', 'garden');
    const before = await page.evaluate(() => window.desk.state().text);
    assert(await page.isHidden('#eveningset'), 'the evening is open before it is chosen');

    // The keyboard reaches both kinds.
    await page.focus('#evening input:checked');
    await page.keyboard.press('ArrowRight');
    assert(await page.isHidden('#horizon'), 'seen from above has no horizon');
    await kit('gbdk');
    const flat = await file();
    assert(flat.name === 'garden_evening.h' && flat.text.includes('garden_evening[97]') && values(flat.text) === 97, `seen from above saved ${flat.name} with ${values(flat.text)} values`);
    assert(!(await page.evaluate(() => window.desk.state().how)).includes('evening_sky.c'), 'seen from above asks for the interrupt file');

    await page.focus('#evening input:checked');
    await page.keyboard.press('ArrowRight');
    assert(await page.isVisible('#horizon'), 'the sky has no horizon');
    await set('hour', 0);
    const day = [await row(0), await row(96)];
    await set('hour', 31);
    const night = [await row(0), await row(96)];
    assert(night[0] < day[0] / 2 && night[1] < day[1] / 2, `night isn't darker: ${day} then ${night}`);
    await set('hour', 13);
    const sky = await file();
    assert(sky.text.includes('garden_evening[1729]') && values(sky.text) === 1729, `the sky saved ${values(sky.text)} values`);
    const c = await page.evaluate(() => window.desk.state().how);
    for (const line of ['evening_sky.c', 'evening_start(garden_evening, 13)', 'evening_frame()', 'evening_hour(hour)']) assert(c.includes(line), `GBDK steps lack ${line}`);
    await kit('rgbds');
    const asm = await file();
    assert(asm.name === 'garden_evening.inc' && values(asm.text) === 1729, `RGBDS saved ${asm.name} with ${values(asm.text)} values`);
    const a = await page.evaluate(() => window.desk.state().how);
    for (const line of ['jp   EveningLine', 'call EveningStart', 'call EveningFrame', 'call EveningHour']) assert(a.includes(line), `RGBDS steps lack ${line}`);

    // An evening never changes the light table, and choosing a light of your own ends it.
    await kit('gbdk');
    assert(await page.evaluate(() => window.desk.state().text) === before, 'the evening changed the light table');
    await page.setViewportSize({ width: 320, height: 640 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide for a small screen');
    await page.click('#moods [data-m="9,12,26"]');
    assert(await page.isHidden('#eveningset'), 'the evening stayed on after choosing one light');
    return 'both kinds, both toolkits, 97 and 1729 values';
  },

  async 'import 68-byte and 132-byte .table files, Undo restores marks, and reject bad sizes'(page, assert) {
    const shortTablePath = path.resolve(__dirname, '../../emulator/web/ucity-night.table');
    const shortBytes = fs.readFileSync(shortTablePath);
    assert(shortBytes.length === 68, `expected 68-byte ucity-night.table, got ${shortBytes.length}`);

    const origTable = await page.evaluate(() => [...window.desk.state().table]);

    // Open Other files and import 68-byte short .table
    await page.setInputFiles('#tablefile', shortTablePath);
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('ucity-night.table'), null, { timeout: 3000 });
    const afterShort = await page.evaluate(() => {
      const s = window.desk.state();
      return {
        table: [...s.table],
        dirty: s.dirty,
        editsSize: s.edits.size,
        say: document.getElementById('say').textContent,
      };
    });
    assert(afterShort.say.includes('68-byte'), `expected 68-byte notice, got: ${afterShort.say}`);
    assert(afterShort.dirty === true, 'importing .table did not set dirty');
    assert(afterShort.editsSize === 0, 'import should be an independent table, not hand edits');
    assert(afterShort.table.slice(0, 64).every(v => v === 0), 'short table must use 64 zero bytes');
    for (let i = 0; i < 68; i++) {
      assert(afterShort.table[64 + i] === shortBytes[i], `short table byte ${i} mismatch: got ${afterShort.table[64 + i]}, want ${shortBytes[i]}`);
    }

    // Undo restores original marks and clears dirty
    await page.click('#undo');
    const afterUndo1 = await page.evaluate(() => ({
      table: [...window.desk.state().table],
      dirty: window.desk.state().dirty,
    }));
    assert(JSON.stringify(afterUndo1.table) === JSON.stringify(origTable), 'Undo did not restore original table after short .table import');
    assert(afterUndo1.dirty === false, 'Undo did not clear dirty');

    // Build custom 132-byte .table with active second set (ctrl = 0x03) and import via drag-and-drop
    const fullBytes = Buffer.alloc(132, 0);
    fullBytes[0] = 0x92;
    fullBytes[1] = 0x45;
    fullBytes[64] = 0x80;
    fullBytes[65] = 0x0a;
    fullBytes[128] = 40;
    fullBytes[129] = 50;
    fullBytes[130] = 60;
    fullBytes[131] = 0x03;

    await page.evaluate(async raw => {
      const file = new File([new Uint8Array(raw)], 'custom-full.table', { type: 'application/octet-stream' });
      const ev = new Event('drop', { cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { files: [file] } });
      window.dispatchEvent(ev);
    }, [...fullBytes]);
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('custom-full.table'), null, { timeout: 3000 });
    const afterFull = await page.evaluate(() => ({
      table: [...window.desk.state().table],
      say: document.getElementById('say').textContent,
      dirty: window.desk.state().dirty,
    }));
    assert(afterFull.say.includes('132-byte'), `expected 132-byte notice, got: ${afterFull.say}`);
    assert(afterFull.dirty === true, 'drop import did not set dirty');
    for (let i = 0; i < 132; i++) {
      assert(afterFull.table[i] === fullBytes[i], `full table byte ${i} mismatch: got ${afterFull.table[i]}, want ${fullBytes[i]}`);
    }

    // Reject bad .table sizes via picker and synthetic drop (without calling arrayBuffer)
    for (const size of [0, 67, 69, 131, 133]) {
      await page.setInputFiles('#tablefile', { name: `bad-${size}.table`, mimeType: 'application/octet-stream', buffer: Buffer.alloc(size, 7) });
      await page.waitForFunction(n => document.getElementById('say').textContent.includes(`bad-${n}.table`), size, { timeout: 3000 });
      const msg = await page.textContent('#say');
      assert(msg.includes('68 or 132 bytes'), `unexpected error for size ${size}: ${msg}`);
    }
    const dropCheck = await page.evaluate(() => {
      let readCalled = 0;
      const fake = { name: 'huge.table', size: 1024 * 1024, arrayBuffer() { readCalled++; throw new Error('should not read'); } };
      const ev = new Event('drop', { cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { files: [fake] } });
      window.dispatchEvent(ev);
      return { readCalled, msg: document.getElementById('say').textContent };
    });
    assert(dropCheck.readCalled === 0, 'arrayBuffer() was called for invalid-size .table drop');
    assert(dropCheck.msg.includes('huge.table') && dropCheck.msg.includes('68 or 132 bytes'), `bad huge .table drop msg: ${dropCheck.msg}`);

    // Loaded custom table must remain untouched after rejected files
    const stillFull = await page.evaluate(() => [...window.desk.state().table]);
    assert(JSON.stringify(stillFull) === JSON.stringify(afterFull.table), 'rejected .table corrupted active table');

    // Undo restores original table again
    await page.click('#undo');
    const afterUndo2 = await page.evaluate(() => [...window.desk.state().table]);
    assert(JSON.stringify(afterUndo2) === JSON.stringify(origTable), 'second Undo did not restore original table');
    return '68B + 132B drop import, Undo, and bad-size rejections OK';
  },

  async 'Split mode compares plain left vs lit right with keyboard and drag handle'(page, assert) {
    await page.click('#freeze');

    // Capture full lit and plain canvases
    const readPic = () => page.evaluate(() => {
      const d = document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data;
      return Array.from(d);
    });
    const lit = await readPic();
    await page.locator('#view input[value="plain"]').check({ force: true });
    const plain = await readPic();

    // Ensure lit and plain actually differ in the garden
    let diffPixels = 0;
    for (let i = 0; i < lit.length; i += 4) {
      if (lit[i] !== plain[i] || lit[i + 1] !== plain[i + 1] || lit[i + 2] !== plain[i + 2]) diffPixels++;
    }
    assert(diffPixels > 1000, `expected lit vs plain to differ significantly, got ${diffPixels} px`);

    const checkSplitPixels = (buf, cut) => {
      let badLeft = 0, badRight = 0;
      for (let y = 0; y < 144; y++) {
        for (let x = 0; x < 160; x++) {
          const i = (y * 160 + x) * 4;
          const ref = x < cut ? plain : lit;
          if (buf[i] !== ref[i] || buf[i + 1] !== ref[i + 1] || buf[i + 2] !== ref[i + 2] || buf[i + 3] !== ref[i + 3]) {
            if (x < cut) badLeft++; else badRight++;
          }
        }
      }
      return { badLeft, badRight };
    };

    // Switch to Split mode (default 80)
    await page.locator('#view input[value="split"]').check({ force: true });
    const handle = page.locator('#splitHandle');
    assert(await handle.isVisible(), '#splitHandle should be visible in split mode');
    assert(await handle.getAttribute('role') === 'slider', 'missing role=slider on #splitHandle');
    assert(await handle.getAttribute('aria-label') === 'Compare plain and lit', 'wrong aria-label on #splitHandle');
    assert(await handle.getAttribute('aria-valuenow') === '80', 'default split should be 80');

    let res = checkSplitPixels(await readPic(), 80);
    assert(res.badLeft === 0 && res.badRight === 0, `split@80 mismatch: left=${res.badLeft} right=${res.badRight}`);

    // Keyboard controls on handle
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    assert(await handle.getAttribute('aria-valuenow') === '79', 'ArrowLeft did not decrement split to 79');
    res = checkSplitPixels(await readPic(), 79);
    assert(res.badLeft === 0 && res.badRight === 0, `split@79 mismatch: left=${res.badLeft} right=${res.badRight}`);

    await page.keyboard.press('Shift+ArrowLeft');
    assert(await handle.getAttribute('aria-valuenow') === '71', 'Shift+ArrowLeft did not move split by 8 to 71');

    await page.keyboard.press('ArrowRight');
    assert(await handle.getAttribute('aria-valuenow') === '72', 'ArrowRight did not increment split to 72');

    await page.keyboard.press('End');
    assert(await handle.getAttribute('aria-valuenow') === '160', 'End did not move split to 160');
    res = checkSplitPixels(await readPic(), 160);
    assert(res.badLeft === 0 && res.badRight === 0, `split@160 should be all plain: left=${res.badLeft} right=${res.badRight}`);

    await page.keyboard.press('Home');
    assert(await handle.getAttribute('aria-valuenow') === '0', 'Home did not move split to 0');
    res = checkSplitPixels(await readPic(), 0);
    assert(res.badLeft === 0 && res.badRight === 0, `split@0 should be all lit: left=${res.badLeft} right=${res.badRight}`);

    // Move back to 48 and check pixels
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
    assert(await handle.getAttribute('aria-valuenow') === '48', 'Shift+ArrowRight x6 did not reach 48');
    res = checkSplitPixels(await readPic(), 48);
    assert(res.badLeft === 0 && res.badRight === 0, `split@48 mismatch: left=${res.badLeft} right=${res.badRight}`);

    // Escape returns focus to stage
    await page.keyboard.press('Escape');
    assert(await page.evaluate(() => document.activeElement?.id) === 'stage', 'Escape on split handle did not focus #stage');

    // Dragging the handle updates split without selecting a color
    const stageBox = await page.locator('#stage').boundingBox();
    const hBox = await handle.boundingBox();
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + stageBox.width * 0.75, hBox.y + hBox.height / 2, { steps: 4 });
    await page.mouse.up();
    const draggedX = Number(await handle.getAttribute('aria-valuenow'));
    assert(draggedX >= 116 && draggedX <= 124, `expected dragged split near 120, got ${draggedX}`);
    assert(await page.evaluate(() => document.getElementById('one').hidden), 'dragging split handle wrongly selected a color');
    res = checkSplitPixels(await readPic(), draggedX);
    assert(res.badLeft === 0 && res.badRight === 0, `split@${draggedX} drag mismatch: left=${res.badLeft} right=${res.badRight}`);

    // Clicking on canvas away from handle while frozen still selects a color cleanly
    await clickStage(page, 20, 20);
    assert(await page.evaluate(() => !document.getElementById('one').hidden), 'clicking canvas in split mode did not select a color');

    // Editing a mood while in Split mode preserves Split mode
    await page.click('#moods button[data-m="92,52,46"]');
    assert(await page.evaluate(() => window.desk.state().view) === 'split', 'editing a mood left split mode');

    // Switching back to With the light hides #splitHandle
    await page.locator('#view input[value="lit"]').check({ force: true });
    assert(await handle.isHidden(), '#splitHandle stayed visible in lit mode');
    return `plain/lit exact across 0/48/79/80/${draggedX}/160 + drag & click OK`;
  },

  async 'Pin moment and Back to moment restore state while keeping active light table'(page, assert) {
    // Wait for button to be enabled and back disabled
    const init = await page.evaluate(() => ({
      pinDisabled: document.getElementById('pin').disabled,
      backDisabled: document.getElementById('back').disabled,
      pinned: window.desk.state().pinned,
    }));
    assert(!init.pinDisabled, '#pin should be enabled once a game is open');
    assert(init.backDisabled && !init.pinned, '#back should be disabled before pinning');

    // Freeze and pin the starting moment
    await page.click('#freeze');
    const snapshot = () => page.evaluate(() => {
      const s = window.desk.state();
      return {table: [...s.table], game: [...s.gbTable], text: s.text, dirty: s.dirty,
        pic: Array.from(document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data)};
    });
    const initial = await snapshot();
    await page.click('#pin');
    assert(await page.evaluate(() => !document.getElementById('back').disabled && window.desk.state().pinned), '#back did not enable after pinning');

    // Apply Dusk ambient (92,52,46) — different from garden's original table!
    await page.click('#moods button[data-m="92,52,46"]');
    const duskState = await page.evaluate(() => ({
      table: [...window.desk.state().table],
      pic: Array.from(document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data),
    }));
    assert(duskState.table[128] === 92 && duskState.table[129] === 52 && duskState.table[130] === 46, 'Dusk mood did not apply');

    // Advance the game with input so the scene changes
    await page.evaluate(() => {
      window.desk.keys(1 | 16);
      window.desk.step(40);
      window.desk.keys(0);
    });
    const movedPic = await page.evaluate(() => Array.from(document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data));
    let movedDiff = 0;
    for (let i = 0; i < duskState.pic.length; i += 4) {
      if (duskState.pic[i] !== movedPic[i] || duskState.pic[i + 1] !== movedPic[i + 1] || duskState.pic[i + 2] !== movedPic[i + 2]) movedDiff++;
    }
    assert(movedDiff > 0, 'stepping garden with RIGHT+A did not change pixels');

    // Restore pinned moment — state reverts AND Dusk table stays 100% intact
    await page.click('#back');
    const restored = await page.evaluate(() => ({
      table: [...window.desk.state().table],
      gbTable: [...window.desk.state().gbTable],
      dirty: window.desk.state().dirty,
      pic: Array.from(document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data),
    }));
    assert(restored.dirty === true, 'Back to moment cleared dirty');
    assert(JSON.stringify(restored.table) === JSON.stringify(duskState.table), 'Back to moment changed active light table');
    assert(JSON.stringify(restored.gbTable) === JSON.stringify(initial.game), 'editor marks leaked into the game table after Back');
    let restoreDiff = 0;
    for (let i = 0; i < duskState.pic.length; i += 4) {
      if (duskState.pic[i] !== restored.pic[i] || duskState.pic[i + 1] !== restored.pic[i + 1] || duskState.pic[i + 2] !== restored.pic[i + 2]) restoreDiff++;
    }
    assert(restoreDiff === 0, `restored frame differed from pinned Dusk frame on ${restoreDiff} pixels`);

    // Pin the restored picture with Dusk still active. The game must still be able to switch its lamps.
    await page.click('#pin');
    const stepped = await page.evaluate(() => {
      window.desk.step(15);
      window.desk.keys(16);
      window.desk.step(10);
      window.desk.keys(0);
      const s = window.desk.state();
      return {table: [...s.table], game: [...s.gbTable]};
    });
    assert(stepped.table[128] === 92 && stepped.game[128] === initial.game[128], 'Dusk overwrote the game ambient');
    assert(stepped.game[9] !== initial.game[9] && stepped.table[9] === stepped.game[9], 'Garden lamp switch was masked');
    await page.click('#back');
    await page.click('#undo');
    const undone = await snapshot();
    assert(JSON.stringify(undone) === JSON.stringify(initial), 're-pin and Undo did not restore game, table, source, pixels and dirty state');

    // Re-opening a ROM clears pinned moment and disables #back
    await page.click('#sample');
    await page.click('#examples [data-scene=garden]');
    const afterReopen = await page.evaluate(() => ({
      backDisabled: document.getElementById('back').disabled,
      pinned: window.desk.state().pinned,
    }));
    assert(afterReopen.backDisabled && !afterReopen.pinned, 're-opening ROM did not clear pinned moment');
    return `restored moment (${movedDiff} px changed -> 0 diff) with Dusk table intact`;
  },

  async 'a new file selection retires the pending open decision without losing edits'(page, assert) {
    const rom = fs.readFileSync(path.resolve(__dirname, '../example/rgbds/garden.gbc'));
    await page.click('#freeze');
    await page.locator('#moods button[data-m="92,52,46"]').press('Enter');
    const dusk = await page.evaluate(() => window.desk.state().text);
    const pending = async name => {
      await page.setInputFiles('#rom', {name, mimeType: 'application/octet-stream', buffer: rom});
      await page.waitForFunction(name => !document.getElementById('unsaved').hidden &&
        document.getElementById('unsavedname').textContent === name, name);
      assert(await page.evaluate(() => document.getElementById('unsaved').contains(document.activeElement)),
        'keyboard focus missed the unsaved decision');
    };
    await pending('first.gbc');
    await page.setInputFiles('#rom', {name: 'invalid.lamplit', mimeType: 'application/json', buffer: Buffer.from('{')});
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('invalid.lamplit'));
    assert(await page.isHidden('#unsaved'), 'invalid selection left an old open decision visible');
    assert(await page.evaluate(text => window.desk.state().dirty && window.desk.state().text === text, dusk),
      'invalid selection discarded Dusk');

    await pending('second.gbc');
    const table = Buffer.alloc(68);
    table.set([13, 25, 37, 1], 64);
    await page.setInputFiles('#tablefile', {name: 'new.table', mimeType: 'application/octet-stream', buffer: table});
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('new.table'));
    assert(await page.isHidden('#unsaved'), 'a successful table import left an old open decision visible');
    assert(await page.evaluate(() => window.desk.state().table[128] === 13), 'the new table did not load');
    await page.click('#undo');
    assert(await page.evaluate(text => window.desk.state().dirty && window.desk.state().text === text, dusk),
      'Undo failed to restore Dusk');
    return 'invalid file and valid table both supersede a pending game';
  },

  async 'untouched games keep native switches and fixed overrides can be omitted'(page, assert) {
    const download = async () => {
      const [f] = await Promise.all([page.waitForEvent('download'), page.click('#savebundle')]);
      return JSON.parse(fs.readFileSync(await f.path(), 'utf8'));
    };
    const initial = await download();
    assert(!('table' in initial), 'a raw game acquired a permanent editor table');
    await page.click('#moods button[data-m="92,52,46"]');
    assert((await page.textContent('#bundleNote')).includes('overrides'), 'missing fixed table warning');
    const fixed = await download();
    assert(fixed.tableSize === 132 && fixed.rom === initial.rom, 'Dusk export lost table or game');
    await page.check('#gameLight');
    const gameOnly = await download();
    assert(!('table' in gameOnly) && gameOnly.rom === initial.rom, 'Keep game lighting did not omit override');
    assert(await page.evaluate(() => window.desk.state().dirty), 'game-only export cleared the open edits');
    await page.uncheck('#gameLight');
    await page.click('#undo');
    assert(!('table' in await download()), 'Undo left a fixed table');
    return 'raw, Dusk, opt-out and Undo preserve the intended override policy';
  },

  async 'v1 Garden handoffs preserve 68/132-byte tables and ROM-only bundles across Undo'(page, assert) {
    const rom = fs.readFileSync(path.resolve(__dirname, '../example/rgbds/garden.gbc'));
    const sha = data => crypto.createHash('sha256').update(data).digest('hex');
    const base = {
      format: 'lamplit-bundle', version: 1, name: '2026-garden', title: 'GARDEN', cgb: rom[0x143],
      romSize: rom.length, romSha256: sha(rom), rom: rom.toString('base64'),
    };
    const state = () => page.evaluate(() => {
      const s = window.desk.state();
      return {table: [...s.table], dirty: s.dirty, text: s.text};
    });
    const open = async buffer => {
      // Freeze first so a successful open is observable even when reloading the same file.
      await page.click('#freeze');
      await page.setInputFiles('#rom', {name: '2026-garden.lamplit', mimeType: 'application/json', buffer});
      await page.waitForSelector('#stage:not(.frozen)', {timeout: 10000});
      assert(await page.isHidden('#unsaved'), 'clean handoff raised the unsaved prompt');
    };
    const download = async selector => {
      const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
      return fs.readFileSync(await file.path());
    };

    for (const size of [68, 132, 0]) {
      const expected = {...base};
      const raw = Buffer.alloc(size);
      if (size) {
        // Keep dormant second-set marks in the long file. A short file implicitly supplies zeroes.
        if (size === 132) raw.fill(0x82, 0, 64);
        raw[size - 68 + 9] = 0x60;
        raw.set([17, 25, 41, 1], size - 4);
        Object.assign(expected, {tableSize: size, tableSha256: sha(raw), table: raw.toString('base64')});
      }
      const checkBundle = bytes => {
        const actual = JSON.parse(bytes.toString('utf8'));
        for (const key of Object.keys(expected)) assert(actual[key] === expected[key], size + 'B handoff changed ' + key);
        if (!size) for (const key of ['table', 'tableSha256', 'tableSize']) {
          assert(!(key in actual), 'ROM-only handoff gained ' + key);
        }
      };

      await open(Buffer.from(JSON.stringify(expected)));
      const initial = await state();
      assert(!initial.dirty, size + 'B import started dirty');
      if (size) {
        const expanded = Buffer.concat([Buffer.alloc(132 - size), raw]);
        assert(Buffer.from(initial.table).equals(expanded), size + 'B in-memory table mismatch');
        assert((await download('#savetable')).equals(raw), size + 'B binary download changed');
      }
      const saved = await download('#savebundle');
      checkBundle(saved);
      await open(saved);
      assert(JSON.stringify(await state()) === JSON.stringify(initial), size + 'B re-import changed clean state');

      await page.click('#moods button[data-m="92,52,46"]');
      const dusk = await state();
      assert(dusk.dirty && dusk.table.slice(128, 131).join() === '92,52,46', size + 'B Dusk did not apply');
      await page.click('#undo');
      assert(JSON.stringify(await state()) === JSON.stringify(initial), size + 'B Undo failed to restore clean state');
      checkBundle(await download('#savebundle'));
    }
    return 'Garden v1 name, original bytes, ROM-only, re-import and Dusk Undo OK';
  },

  async 'export .lamplit bundle, re-import it, and reject tampered checksums'(page, assert) {
    // Customize label and mood before exporting bundle
    await page.fill('#label', 'garden_v2');
    await page.click('#moods button[data-m="92,52,46"]');
    const expectedTable = await page.evaluate(() => [...window.desk.state().table]);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#savebundle'),
    ]);
    assert(download.suggestedFilename() === 'garden_v2.lamplit', `unexpected filename: ${download.suggestedFilename()}`);
    const bundlePath = await download.path();
    const bundleRaw = fs.readFileSync(bundlePath, 'utf8');
    const bundle = JSON.parse(bundleRaw);

    // Verify exact v1 schema & SHA-256 digests
    assert(bundle.format === 'lamplit-bundle', `bad format: ${bundle.format}`);
    assert(bundle.version === 1, `bad version: ${bundle.version}`);
    assert(bundle.name === 'garden_v2', `bad name: ${bundle.name}`);
    assert(typeof bundle.title === 'string' && bundle.title.length > 0, 'missing ROM title');
    assert(bundle.cgb === 0x80 || bundle.cgb === 0xc0, `unexpected CGB flag: ${bundle.cgb}`);
    const romBuf = Buffer.from(bundle.rom, 'base64');
    const tblBuf = Buffer.from(bundle.table, 'base64');
    assert(romBuf.length === bundle.romSize && romBuf.length >= 0x8000, `bad romSize: ${bundle.romSize}`);
    assert(tblBuf.length === 132 && bundle.tableSize === 132, `bad tableSize: ${bundle.tableSize}`);
    const romSha = crypto.createHash('sha256').update(romBuf).digest('hex');
    const tblSha = crypto.createHash('sha256').update(tblBuf).digest('hex');
    assert(bundle.romSha256 === romSha, 'romSha256 mismatch');
    assert(bundle.tableSha256 === tblSha, 'tableSha256 mismatch');
    assert(JSON.stringify([...tblBuf]) === JSON.stringify(expectedTable), 'exported table bytes differ from active table');

    // Tampered ROM checksum must be rejected without disturbing open game
    const badRomBundle = { ...bundle, rom: Buffer.from(romBuf).toString('base64') };
    const tamperedRom = Buffer.from(romBuf);
    tamperedRom[0x150] ^= 0xff;
    badRomBundle.rom = tamperedRom.toString('base64');
    await page.setInputFiles('#rom', { name: 'bad-rom.lamplit', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(badRomBundle)) });
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('bad-rom.lamplit'), null, { timeout: 3000 });
    assert((await page.textContent('#say')).includes('ROM checksum mismatch'), `wrong tampered ROM error: ${await page.textContent('#say')}`);

    // Tampered table checksum must be rejected without disturbing open game
    const tamperedTbl = Buffer.from(tblBuf);
    tamperedTbl[128] ^= 0xff;
    const badTblBundle = { ...bundle, table: tamperedTbl.toString('base64') };
    await page.setInputFiles('#tablefile', { name: 'bad-tbl.lamplit', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(badTblBundle)) });
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('bad-tbl.lamplit'), null, { timeout: 3000 });
    assert((await page.textContent('#say')).includes('table checksum mismatch'), `wrong tampered table error: ${await page.textContent('#say')}`);

    // Malformed JSON / wrong format / wrong version rejected cleanly
    for (const [name, content, want] of [
      ['broken.lamplit', '{not json', 'JSON'],
      ['wrongfmt.lamplit', JSON.stringify({ format: 'other', version: 1 }), 'unsupported'],
      ['wrongver.lamplit', JSON.stringify({ format: 'lamplit-bundle', version: 99 }), 'unsupported'],
    ]) {
      await page.setInputFiles('#rom', { name, mimeType: 'application/json', buffer: Buffer.from(content) });
      await page.waitForFunction(n => document.getElementById('say').textContent.includes(n), name, { timeout: 3000 });
      assert((await page.textContent('#say')).includes(want), `unexpected error for ${name}: ${await page.textContent('#say')}`);
    }

    // Re-import the valid exported bundle cleanly (accepting unsaved prompt dropmarks)
    await page.setInputFiles('#rom', { name: 'garden_v2.lamplit', mimeType: 'application/json', buffer: Buffer.from(bundleRaw) });
    await page.waitForSelector('#unsaved:not([hidden])', { timeout: 3000 });
    await page.click('#dropmarks');
    await page.waitForFunction(() => document.getElementById('label').value === 'garden_v2' && !window.desk.state().dirty, null, { timeout: 5000 });
    const reimported = await page.evaluate(() => ({
      label: document.getElementById('label').value,
      dirty: window.desk.state().dirty,
      romSize: window.desk.state().romSize,
      table: [...window.desk.state().table],
    }));
    assert(reimported.label === 'garden_v2', `label not restored: ${reimported.label}`);
    assert(reimported.dirty === false, 're-imported bundle should start clean (dirty=false)');
    assert(reimported.romSize === bundle.romSize, `romSize mismatch: ${reimported.romSize}`);
    assert(JSON.stringify(reimported.table) === JSON.stringify(expectedTable), 're-imported table did not match exported bundle');

    // Also test a bundle without optional table field
    const { table, tableSize, tableSha256, ...rest } = bundle;
    const romOnlyBundle = { ...rest, name: 'rom_only' };
    await page.setInputFiles('#tablefile', { name: 'rom-only.lamplit', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(romOnlyBundle)) });
    await page.waitForFunction(() => document.getElementById('label').value === 'rom_only', null, { timeout: 5000 });
    assert((await page.evaluate(() => window.desk.state().romSize)) === bundle.romSize, 'rom-only bundle failed to load');
    return 'export v1 + SHA-256 + tamper/malformed reject + round-trip re-import OK';
  },

  async 'the page starts simple: rare parts closed, and they open'(page, assert) {
    for (const id of ['more', 'all', 'mix', 'eveningmore', 'files']) {
      assert(await page.evaluate(id => !document.getElementById(id).open, id), id + ' starts open');
      await page.click(`#${id} > summary`);
      assert(await page.evaluate(id => document.getElementById(id).open, id), id + ' does not open');
    }
    for (const id of ['pin', 'grid', 'r', 'evening', 'copy']) assert(await page.isVisible('#' + id), id + ' is not visible in its opened part');
    const blue = () => page.evaluate(() => [...document.querySelectorAll('.main')].map(e => e.id).join());
    assert(await blue() == 'openGame', 'the first thing to do is ' + await blue());
    await page.setInputFiles('#rom', path.join(__dirname, '../example/rgbds/garden.gbc'));
    await page.waitForFunction(() => document.querySelector('.main').id == 'auto');
    await page.click('#auto');
    assert(await blue() == 'zip', 'after lighting it the next thing is ' + await blue());
    return 'one blue button at a time: open, light, download';
  },

  async 'Light it for me: a lamp, walls and text in the garden, one Undo'(page, assert) {
    await page.click('#freeze');
    const before = await page.evaluate(() => [...window.desk.state().table]);
    await page.click('#auto');
    const at = (set, row, color) => page.evaluate(i => window.desk.state().table[i], (set ? 0 : 64) + row * 4 + color);
    assert(await at(1, 2, 1) >> 4 > 0, 'the lamp gives no light');
    assert(await at(0, 2, 2) === 10 && await at(0, 2, 1) === 10, 'the walls let light through');
    const tree = await at(0, 3, 2);
    assert(tree > 0 && tree < 10, 'the trees should block a little');
    assert(await at(1, 7, 1) === 15, 'the text is not plain');
    for (const c of [1, 2, 3]) assert(await at(0, 6, c) === 0 && await at(0, 0, c) === 0, 'the pond or the grass got a mark');
    assert((await page.textContent('#guess')).includes('first guess'), 'it does not say that this is a guess');
    const rows = await page.locator('#found li').allTextContents();
    assert(rows.join() === 'Gives light,Blocks light,Always plain', 'the list says ' + rows);
    await page.locator('#found li').first().locator('button').first().click();
    assert(await page.isVisible('#one') && await page.isChecked('#kind [value=glow]'), 'a color in the list does not open its marks');
    await page.locator('#kind input[value=none]').check({ force: true });
    await page.click('#undo'); await page.click('#undo');
    assert(JSON.stringify(await page.evaluate(() => [...window.desk.state().table])) === JSON.stringify(before), 'Undo left something behind');
    assert(await page.isHidden('#found') && !(await page.evaluate(() => window.desk.state().dirty)), 'the list stayed after Undo');
    return 'lamp, walls, trees and text found';
  },

  async 'a light that moves: preview, holding still, steps for both toolkits, Undo'(page, assert) {
    await page.click('#freeze');
    await clickStage(page, 79, 62);
    assert(await page.isVisible('#movesrow'), 'no movement for the lamp');
    const shown = () => page.evaluate(() => ({ now: window.desk.state().shownTable.slice(0, 64).join(), pic: [...document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data].reduce((a, b) => a + b, 0) }));
    await page.locator('#moves input[value="4"]').check({ force: true });
    const seen = new Set(), pictures = new Set();
    for (let i = 0; i < 12; i++) { const s = await shown(); seen.add(s.now); pictures.add(s.pic); await page.waitForTimeout(180); }
    assert(seen.size > 4 && pictures.size > 3, `a frozen firefly hardly moves: ${seen.size} tables, ${pictures.size} pictures`);
    await page.click('#motion');
    const a = await shown(); await page.waitForTimeout(400);
    assert(a.pic === (await shown()).pic, 'Hold it still does not');
    const how = () => page.evaluate(() => window.desk.state().how);
    const c = await how();
    for (const line of ['#include "effects.h"', 'light_clock++;', 'light_wave(LIGHT_FIREFLY, light_clock, my_light.second[2][1])', 'main.c light.c effects.c']) assert(c.includes(line), 'GBDK steps lack ' + line);
    await page.locator('#kit input[value=rgbds]').check({ force: true });
    const asm = await how();
    for (const line of ['INCLUDE "effects.inc"', 'ld   a, [my_light + 2*4 + 1]', 'ld   b, LIGHT_FIREFLY', 'call LightWave', 'rgbasm -o effects.o effects.asm']) assert(asm.includes(line), 'RGBDS steps lack ' + line);
    assert(await page.evaluate(() => window.desk.state().dirty), 'a movement counts as saved');
    await page.click('#undo');
    assert(!(await how()).includes('effects') && !(await page.evaluate(() => window.desk.state().dirty)), 'Undo left the movement');
    return `${seen.size} brightnesses in two seconds`;
  },

  async 'Download everything: a sound .zip with the kit code this light needs'(page, assert) {
    const { execFileSync } = require('child_process');
    const got = {};
    for (const kit of ['gbdk', 'rgbds']) for (const extra of [false, true]) {
      await page.evaluate(() => { if (!document.getElementById('undo').disabled) document.getElementById('undo').click(); });
      await page.locator(`#kit input[value=${kit}]`).check({ force: true });
      await page.fill('#label', 'garden_light');
      if (extra) {
        if (!(await page.evaluate(() => document.getElementById('stage').classList.contains('frozen')))) await page.click('#freeze');
        await clickStage(page, 79, 62);
        await page.locator('#moves input[value="1"]').check({ force: true });
        await page.locator('#evening input[value=flat]').check({ force: true });
      }
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#zip')]);
      assert(d.suggestedFilename() === 'garden_light.zip', d.suggestedFilename());
      const file = await d.path();
      const read = JSON.parse(execFileSync('python3', ['-I', '-c', 'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode() for n in z.namelist()}))', file], { encoding: 'utf8' }));
      const names = Object.keys(read).map(n => n.replace('garden_light/', '')).sort(), e = kit == 'gbdk' ? '.h' : '.inc';
      const want = ['LICENSE.txt', 'START-HERE.txt', 'garden_light' + e, ...kit == 'gbdk' ? ['light.c', 'light.h'] : ['light.asm', 'light.inc'],
        ...extra ? ['garden_light_evening' + e, ...kit == 'gbdk' ? ['effects.c', 'effects.h', 'evening.c', 'evening.h'] : ['effects.asm', 'effects.inc', 'evening.asm']] : []].sort();
      assert(names.join() === want.join(), `${kit}${extra ? ' with extras' : ''} holds ${names}`);
      for (const n of names) if (/^(light|effects|evening)\./.test(n)) assert(read['garden_light/' + n] === fs.readFileSync(path.join(__dirname, '..', kit, n), 'utf8'), n + ' differs from the kit');
      const start = read['garden_light/START-HERE.txt'];
      assert(start.includes(kit == 'gbdk' ? 'light_set(&garden_light);' : 'call LightSet') && start.includes('garden_light' + e), 'START-HERE lacks a step');
      if (extra) assert(/light_wave\(LIGHT_FIRE|ld   b, LIGHT_FIRE/.test(start), 'START-HERE lacks the moving light');
      if (kit == 'gbdk') assert(start.includes(`    /path/to/gbdk/bin/lcc -Wm-yC -o game.gbc main.c light.c${extra ? ' effects.c evening.c' : ''}\n`), 'START-HERE: lcc needs its whole path, or it looks for sdcc in /opt/gbdk');
      assert(!(await page.evaluate(() => window.desk.state().dirty)), 'still warns after the download');
      got[kit + extra] = names.length;
      if (extra) await page.locator('#evening input[value=off]').check({ force: true });
    }
    return JSON.stringify(got);
  },

  async 'examples by address, and what a page from disk says'(page, assert) {
    await page.click('#sample'); await page.click('#examples [data-scene=campfire]');
    await page.waitForFunction(() => document.getElementById('say').textContent.includes('scenes/campfire/campfire.gbc'));
    assert(await page.isHidden('#examples'), 'the list stays open');
    const { server, base, asked } = await serve();
    try {
      await page.context().unroute(/^https?:/);
      await page.goto(base + '/kit/editor.html#scene=campfire');
      await page.waitForFunction(() => document.getElementById('label') && window.desk?.state().romSize === 32768 && location.hash === '#scene=campfire');
      await page.waitForTimeout(300);
      assert(asked.includes('/kit/scenes/campfire/campfire.gbc'), 'it did not ask for the scene');
      await page.evaluate(() => { location.hash = '#scene=nothing-here'; });
      await page.waitForFunction(() => document.getElementById('say').textContent.includes('nothing here'));
      const n = asked.length;
      for (const bad of ['../../secret', '//example.com/x', 'A%2f..', 'x.y']) await page.evaluate(h => { location.hash = '#scene=' + h; }, bad);
      await page.waitForTimeout(200);
      assert(asked.length === n, 'it asked for ' + asked.slice(n));
      assert(!asked.some(u => u.includes('/dev/')), 'it looked for lamplit.js dev without being asked');
    } finally { server.close(); }
    return 'campfire opens, bad names are never asked for';
  },

  async 'a click in the picture shows its controls, on a laptop window and further down the page'(page, assert) {
    await page.setViewportSize({ width: 940, height: 764 });
    await page.click('#auto');
    const inView = () => page.evaluate(() => { const b = document.getElementById('one').getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; });
    for (const down of [0, 500]) {
      await page.evaluate(y => scrollTo(0, y), down);
      const box = await page.locator('#stage').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * .6);
      assert(await inView(), `the controls are out of view after a click, ${down} pixels down`);
      if (!down) { await page.click('#found button'); assert(await inView(), 'the controls are out of view after a click in the list'); }
    }
    return 'at 940 by 764';
  },

  async 'lamplit.js dev: a new build opens with your marks, and the light goes into the project'(page, assert) {
    const { server, base, asked, dev } = await serve();
    try {
      await page.context().unroute(/^https?:/);
      await page.goto(base + '/kit/editor.html#dev');
      await page.waitForFunction(() => document.getElementById('project') && !document.getElementById('project').hidden && window.desk.state().romSize);
      assert(await page.isChecked('#kit input[value=rgbds]') && await page.inputValue('#label') === 'garden_light', 'the project\u2019s toolkit or name is not used');
      await page.click('#moods button[data-m="92,52,46"]');
      await page.click('#project');
      await page.waitForFunction(() => document.getElementById('saved').textContent.startsWith('Saved into your project'));
      assert(dev.saved.length === 1 && dev.saved[0].token === 'secret' && dev.saved[0].kit === 'rgbds' && dev.saved[0].body.includes('db 92, 52, 46'), 'the table did not arrive');
      assert(!(await page.evaluate(() => window.desk.state().dirty)), 'still unsaved');
      await page.click('#moods button[data-m="255,255,255"]');
      dev.fail();
      await page.waitForFunction(() => document.getElementById('buildtext').textContent.includes('oops'), null, { timeout: 8000 });
      assert(await page.isVisible('#build'), 'a failed build is not shown');
      dev.rom = fs.readFileSync(path.join(__dirname, '../example/gbdk/garden.gbc')); dev.change();
      await page.waitForFunction(() => document.getElementById('say').textContent.includes('new build'), null, { timeout: 8000 });
      const s = await page.evaluate(() => ({ table: [...window.desk.state().table], dirty: window.desk.state().dirty }));
      assert(s.table.slice(128, 131).join() === '255,255,255' && s.dirty, 'the unsaved change got lost with the new build');
      assert(await page.isHidden('#unsaved'), 'a rebuild asks a question');
      assert(await page.isHidden('#build'), 'the old build error stayed');
      // A game alone in a folder: only the page knows the toolkit
      dev.kit = null;
      await page.goto('about:blank'); await page.goto(base + '/kit/editor.html#dev');
      await page.waitForFunction(() => document.getElementById('project') && !document.getElementById('project').hidden && window.desk.state().romSize);
      for (const kit of ['gbdk', 'rgbds']) {
        const n = dev.saved.length;
        await page.check(`#kit input[value=${kit}]`); await page.click('#project');
        for (let i = 0; i < 80 && dev.saved.length === n; i++) await page.waitForTimeout(50);
        assert(dev.saved[n]?.kit === kit && dev.saved[n].body.includes(kit === 'gbdk' ? 'const' : 'db '), `the chosen toolkit ${kit} does not arrive`);
      }
    } finally { dev.end(); server.close(); }
    return 'reload keeps edits, the token is sent';
  },
};

/* a small web server: the kit folder, a stand-in scene, and what lamplit.js dev answers */
function serve() {
  const http = require('http'), asked = [], garden = path.join(__dirname, '../example/rgbds/garden.gbc'), listeners = [];
  const dev = { kit: 'rgbds', saved: [], rom: fs.readFileSync(garden), fail: () => listeners.forEach(r => r.write('event: build-failed\ndata: {"text":"main.asm(3): oops"}\n\n')), change: () => listeners.forEach(r => r.write('event: changed\ndata: {}\n\n')), end: () => listeners.forEach(r => r.end()) };
  const server = http.createServer((q, r) => {
    asked.push(q.url);
    const send = (body, type = 'application/octet-stream') => { r.writeHead(200, { 'Content-Type': type }); r.end(body); };
    if (q.url === '/kit/editor.html') send(fs.readFileSync(pagePath), 'text/html');
    else if (q.url === '/kit/scenes/campfire/campfire.gbc') send(fs.readFileSync(garden));
    else if (q.url === '/kit/dev/info') send(JSON.stringify({ name: 'garden', game: 'garden.gbc', kit: dev.kit, light: 'garden_light', token: 'secret' }), 'application/json');
    else if (q.url === '/kit/dev/game.gbc') send(dev.rom);
    else if (q.url === '/kit/dev/events') { r.writeHead(200, { 'Content-Type': 'text/event-stream' }); r.write(':\n\n'); listeners.push(r); }
    else if (q.url.startsWith('/kit/dev/table?') && q.method === 'POST') { let body = ''; q.on('data', d => { body += d; }); q.on('end', () => { dev.saved.push({ kit: q.url.split('kit=')[1], token: q.headers['x-lamplit-token'], body }); send('ok'); }); }
    else { r.writeHead(404); r.end(); }
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ server, asked, dev, base: 'http://127.0.0.1:' + server.address().port })));
}
tests['the page starts simple: rare parts closed, and they open'].closed = true;
tests['a click in the picture shows its controls, on a laptop window and further down the page'].closed = true;

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  let failed = 0;

  for (const [name, fn] of Object.entries(tests)) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
    await context.route(/^https?:/, r => r.abort());
    const page = await context.newPage();
    const faults = [];
    page.on('pageerror', err => faults.push('pageerror: ' + err.message));
    let note = '';
    try {
      await page.goto('file://' + pagePath);
      await page.waitForFunction(() => {
        if (!window.desk) return false;
        try { return !!window.desk.state().table; } catch { return false; }
      }, null, { timeout: 15000 });
      // The rarely used parts start closed. Their own test looks at that, the others work inside them.
      if (!fn.closed) await page.evaluate(() => document.querySelectorAll('main details:not(#all)').forEach(d => { d.open = true; }));
      // Wait for at least one rendered frame
      await page.waitForFunction(() => {
        const d = document.getElementById('pic').getContext('2d').getImageData(0, 0, 160, 144).data;
        for (let i = 0; i < d.length; i += 4) if (d[i] || d[i + 1] || d[i + 2]) return true;
        return false;
      }, null, { timeout: 15000 });
      note = await fn(page, (ok, msg) => { if (!ok) faults.push(msg); });
    } catch (err) {
      faults.push(err.message.split('\n')[0]);
    }
    if (faults.length) failed++;
    console.log(`${faults.length ? 'WRONG' : 'ok   '} ${name}: ${faults.length ? faults.join('; ') : note}`);
    await context.close();
  }

  await browser.close();
  console.log(failed ? `${failed} WRONG` : 'all right');
  process.exit(failed ? 1 : 0);
})();
