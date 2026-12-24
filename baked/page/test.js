// test.js: clicks through maker.html in a real browser. Nothing of this is needed to use or build the page.
//   npm install playwright && npx playwright install chromium
//   node test.js [maker.html] [folder where the cartridges go]
// SPDX-License-Identifier: MIT
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
let playwright; try { playwright = require(process.env.PLAYWRIGHT || 'playwright'); } catch { console.error('test.js needs Playwright: npm install playwright && npx playwright install chromium'); process.exit(1); }
const page0 = path.resolve(process.argv[2] || path.join(__dirname, '../../maker.html')), out = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'maker-')), kind = process.env.BROWSER || 'chromium';
fs.mkdirSync(out, { recursive: true });

// the scene as plain numbers, to compare before and after
const scene = p => p.evaluate(() => { const { state: s } = maker, sum = a => a ? a.reduce((h, v) => (h * 31 + v + 7) % 1000003, 1) : 0, land = s.dry && s.dry.some(v => v) ? sum(s.dry) : 0; return JSON.stringify([sum(s.art), sum(s.drawn), land, s.dark, s.haze, s.edge, s.ground, s.lake, s.deep, s.own, s.sky, s.lamps.map(l => [l.color, l.power, l.on, l.spots])]); });
const say = p => p.textContent('#say'), tap = async (p, x, y) => { const b = await p.locator('#stage').boundingBox(); await p.mouse.click(b.x + (x + 0.5) / 160 * b.width, b.y + (y + 0.5) / 144 * b.height); };
const drag = async (p, from, to, steps = 6) => { const b = await p.locator('#stage').boundingBox(), at = ([x, y]) => [b.x + (x + 0.5) / 160 * b.width, b.y + (y + 0.5) / 144 * b.height]; await p.mouse.move(...at(from)); await p.mouse.down(); await p.mouse.move(...at(to), { steps }); await p.mouse.up(); };
const slide = (p, id, values) => p.evaluate(([id, values]) => { const e = document.getElementById(id); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); for (const v of values) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, values]);
const make = async p => { await p.click('#make'); await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 240000 }); };
const save = async (p, id) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 240000 }), p.click(id)]), f = path.join(out, `${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); return f; };
const rom = p => p.evaluate(() => [...maker.made.rom]).then(r => Buffer.from(r)), sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12);
// a .zip as Finder or Windows would pack it again: squeezed, in a folder, with files nobody asked for
function repack(file) {
  const d = fs.readFileSync(file), files = []; let at = 0;
  while (d.readUInt32LE(at) === 0x04034B50) { const size = d.readUInt32LE(at + 18), n = d.readUInt16LE(at + 26), from = at + 30 + n; files.push([d.toString('utf8', at + 30, from), d.subarray(from, from + size)]); at = from + size; }
  const parts = [], ends = []; let where = 0, count = 0;
  for (const [name, data] of [['__MACOSX/glow/._scene.json', Buffer.from('not a scene')], ...files.map(([n, x]) => ['glow/' + n, x])]) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(30), e = Buffer.alloc(46); count++;
    h.writeUInt32LE(0x04034B50, 0); h.writeUInt16LE(8, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(n.length, 26); // sizes only at the end, as Finder does it
    e.writeUInt32LE(0x02014B50, 0); e.writeUInt16LE(8, 8); e.writeUInt16LE(8, 10); e.writeUInt32LE(zlib.crc32 ? zlib.crc32(data) : 0, 16); e.writeUInt32LE(z.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(n.length, 28); e.writeUInt32LE(where, 42);
    parts.push(h, n, z); ends.push(e, n); where += 30 + n.length + z.length;
  }
  const list = Buffer.concat(ends), z = Buffer.alloc(22); z.writeUInt32LE(0x06054B50, 0); z.writeUInt16LE(count, 8); z.writeUInt16LE(count, 10); z.writeUInt32LE(list.length, 12); z.writeUInt32LE(where, 16);
  const f = file.replace(/\.zip$/, '-again.zip'); fs.writeFileSync(f, Buffer.concat([...parts, list, z])); return f;
}

const tests = {
  async 'every step can be undone'(p, is) {
    const steps = {
      'hang a lamp': () => tap(p, 20, 60), 'drag a lamp': () => drag(p, [60, 32], [90, 50]), 'arrow keys': async () => { await p.locator('.spot').first().focus(); await p.keyboard.press('ArrowLeft'); }, 'remove a lamp': () => p.click('[data-w=drop]'), 'light a lamp': () => p.click('[data-w=on]'),
      strength: () => slide(p, 'lamps', []).then(() => p.evaluate(() => { const e = document.querySelector('[data-w=power]'); for (const v of [30, 40, 50]) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } })), night: () => slide(p, 'dark', [10, 20, 30]), 'night color': () => slide(p, 'air', ['#112233', '#223344']), mist: () => slide(p, 'haze', [70, 80]), 'dark spots': () => slide(p, 'edge', [30, 60]), path: () => slide(p, 'ground', [90, 100]),
      'draw a wall': async () => { await p.click('#paint'); await drag(p, [20, 20], [60, 90]); await p.click('#paint'); }, 'pick a color': async () => { await p.click('#same'); await tap(p, 5, 5); await p.click('#same'); }, 'rub out': async () => { await p.click('#wipe'); await drag(p, [10, 100], [150, 100]); await p.click('#wipe'); }, 'no walls': () => p.click('#clear'),
      lake: () => slide(p, 'lake', [80, 88]), 'other example': async () => { await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); },
    };
    const first = await scene(p); let done = 0;
    for (const name in steps) { await steps[name](); is(await scene(p) !== first, `"${name}" changes nothing`); await p.click('#undo'); is(await scene(p) === first, `"${name}" doesn't come back with one Undo`); is(await p.isDisabled('#undo'), `"${name}" leaves a second step`); done++; }
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); const pond = await scene(p);
    const wet = { 'draw a bank': async () => { await p.click('#bank'); await drag(p, [40, 90], [100, 100]); await p.click('#bank'); }, 'draw water': async () => { await p.click('#flood'); await drag(p, [5, 85], [150, 85]); await p.click('#flood'); }, 'all water': () => p.click('#open'), 'its size': () => slide(p, 'deep', [16, 24]), 'its color': () => slide(p, 'own', [40, 60]), 'tap the water': async () => { await p.click('#pond'); await tap(p, 80, 95); await p.click('#pond'); } };
    for (const name in wet) { await wet[name](); is(await scene(p) !== pond, `"${name}" changes nothing`); await p.click('#undo'); is(await scene(p) === pond, `"${name}" doesn't come back with one Undo`); done++; }
    await tap(p, 20, 20); await drag(p, [20, 20], [40, 30]); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); is(await scene(p) === pond, 'Ctrl+Z twice'); return `${done} kinds of steps`;
  },
  async 'closing the page asks first, but only with something to lose'(p, is) {
    let asked = 0; p.on('dialog', d => { asked++; d.dismiss(); }); const close = async () => { await p.close({ runBeforeUnload: true }).catch(() => {}); await new Promise(r => setTimeout(r, 400)); };
    await tap(p, 20, 60); await close(); is(asked === 1, 'no question after a change'); await make(p); await save(p, '#files'); await close(); is(asked === 1, 'asks although the .zip was saved'); is(p.isClosed(), 'still open'); return 'yes';
  },
  async 'a change while the cartridge is made'(p, is) {
    await p.click('#make'); await p.waitForTimeout(700); is(await p.isDisabled('#make'), 'the button works twice'); await tap(p, 20, 60); await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 5000 });
    is(!await p.evaluate(() => maker.made), 'the old cartridge counts as the new one'); is(/changed/.test(await say(p)), 'nobody is told'); is(await p.isEnabled('#make'), 'the button stays off'); await p.click('#undo'); return 'stops and says so';
  },
  async 'lanterns: cartridge, undo after it, .zip and back'(p, is) {
    await make(p); const a = sha(await rom(p)), was = await scene(p); fs.writeFileSync(path.join(out, 'lanterns.gbc'), await rom(p)); await p.click('#t-console'); await p.click('#t-play'); await p.click('[data-w=on]'); is(!await p.evaluate(() => maker.made), 'kept a cartridge that is out of date'); await p.click('#undo'); is(sha(await rom(p)) === a, 'Undo gives the cartridge back'); await p.click('#t-play');
    const file = await save(p, '#files'); for (const f of [file, repack(file)]) { await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); await p.setInputFiles('#art', f); await p.waitForFunction(() => !(maker.state.lake > 40), null, { timeout: 5000 }).catch(() => {}); is(await scene(p) === was, `${path.basename(f)} opens as another scene`); }
    await make(p); is(sha(await rom(p)) === a, 'the opened scene gives another cartridge'); return a;
  },
  async 'pond: cartridge, .zip and back'(p, is) {
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); await make(p); const a = sha(await rom(p)); fs.writeFileSync(path.join(out, 'pond.gbc'), await rom(p)); const file = await save(p, '#files'); await p.click('#example'); await p.waitForFunction(() => !(maker.state.lake > 40)); await p.setInputFiles('#art', file); await p.waitForFunction(() => maker.state.lake > 40); await make(p); is(sha(await rom(p)) === a, 'the opened scene gives another cartridge'); return a;
  },
  async 'the plugin holds the scene it was made from'(p, is) {
    await make(p); const was = await scene(p), later = save(p, '#plugin'); await p.waitForTimeout(700); await p.click('#t-scene'); await tap(p, 20, 60); await slide(p, 'dark', [90]); is(await p.isDisabled('#make'), 'two can be made at once'); const file = await later;
    await p.setInputFiles('#art', file); await p.waitForFunction(() => maker.state.dark !== 90, null, { timeout: 5000 }); is(await scene(p) === was, 'the .zip holds a later scene'); return 'yes';
  },
  async 'files that are no scene'(p, is) {
    const was = await scene(p), f = (n, d) => { const g = path.join(out, n); fs.writeFileSync(g, d); return g; }; for (const [n, d] of [['empty.zip', ''], ['text.zip', 'hello, this is no zip at all'.repeat(9)], ['empty.png', ''], ['text.png', 'hello']]) { await p.setInputFiles('#art', f(n, d)); await p.waitForFunction(() => /isn't a scene|can't be opened/.test(document.getElementById('say').textContent), null, { timeout: 5000 }); is(await scene(p) === was, `${n} changes the scene`); await p.click('#t-scene'); } return 'each gets a plain word';
  },
  async 'fits a phone'(p, is) {
    const r = []; for (const w of [320, 360, 390, 430, 820]) { await p.setViewportSize({ width: w, height: 800 }); const m = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth, tall: document.querySelector('.left .row').offsetHeight })); is(m.wide <= w, `wider than ${w}`); r.push(`${w}: ${m.tall}`); } return 'height of the buttons, ' + r.join(', ');
  },
};
(async () => {
  const b = await playwright[kind].launch({ args: kind === 'chromium' ? ['--no-sandbox'] : [] }); let bad = 0;
  const one = async name => {
    const c = await b.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } }), faults = []; await c.route(/^https?:/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => faults.push('error in the page: ' + e.message));
    let note = ''; try { await p.goto('file://' + page0); await p.waitForFunction(() => self.maker?.state); note = await tests[name](p, (ok, what) => { if (!ok) faults.push(what); }); } catch (e) { faults.push(e.message.split('\n')[0]); }
    if (faults.length) bad++; console.log(`${faults.length ? 'WRONG' : 'ok   '} ${name}: ${faults.length ? faults.join('; ') : note}`); await c.close();
  };
  const names = Object.keys(tests).filter(n => !process.env.ONLY || n.includes(process.env.ONLY)), run = async () => { while (names.length) await one(names.shift()); };
  await Promise.all(Array.from({ length: 3 }, run)); await b.close(); console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(bad ? 1 : 0);
})();
