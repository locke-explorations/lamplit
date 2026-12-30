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
const make = async p => {
  await p.click('#make');
  await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 240000 });
  // An error or cancellation hides the progress bar too. Report it before trying Save.
  if (!await p.evaluate(() => maker.made && !document.getElementById('done').hidden))
    throw new Error('Make produced no downloadable cartridge. ' + await say(p));
};
// Concurrent cases can both receive glow.zip in the same millisecond.
let downloadNumber = 0;
const save = async (p, id) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 240000 }), p.click(id)]), f = path.join(out, `${Date.now()}-${++downloadNumber}-${d.suggestedFilename()}`); await d.saveAs(f); return f; };
const rom = p => p.evaluate(() => [...maker.made.rom]).then(r => Buffer.from(r)), sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12);
// what is in a .zip from the page, which packs nothing
function unzip(file) {
  const d = fs.readFileSync(file), files = []; let at = 0;
  while (d.readUInt32LE(at) === 0x04034B50) { const size = d.readUInt32LE(at + 18), n = d.readUInt16LE(at + 26), from = at + 30 + n; files.push([d.toString('utf8', at + 30, from), d.subarray(from, from + size)]); at = from + size; }
  return files;
}
function pack(list) { // sizes only at the end, as Finder does it
  const parts = [], ends = []; let where = 0, count = 0;
  for (const [name, data] of list) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(30), e = Buffer.alloc(46); count++;
    h.writeUInt32LE(0x04034B50, 0); h.writeUInt16LE(8, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(n.length, 26);
    e.writeUInt32LE(0x02014B50, 0); e.writeUInt16LE(8, 8); e.writeUInt16LE(8, 10); e.writeUInt32LE(zlib.crc32 ? zlib.crc32(data) : 0, 16); e.writeUInt32LE(z.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(n.length, 28); e.writeUInt32LE(where, 42);
    parts.push(h, n, z); ends.push(e, n); where += 30 + n.length + z.length;
  }
  const index = Buffer.concat(ends), z = Buffer.alloc(22); z.writeUInt32LE(0x06054B50, 0); z.writeUInt16LE(count, 8); z.writeUInt16LE(count, 10); z.writeUInt32LE(index.length, 12); z.writeUInt32LE(where, 16);
  return Buffer.concat([...parts, index, z]);
}
// a .zip as Finder or Windows would pack it again: squeezed, in a folder, with files nobody asked for
function repack(file) {
  const f = file.replace(/\.zip$/, '-again.zip'); fs.writeFileSync(f, pack([['__MACOSX/glow/._scene.json', Buffer.from('not a scene')], ...unzip(file).map(([n, x]) => ['glow/' + n, x])])); return f;
}

// runBeforeUnload may return before either the prompt or the final close.
async function checkClose(p, expected) {
  let timer, onClose, onDialog, dialogs = 0;
  const outcome = new Promise((resolve, reject) => {
    onClose = () => resolve('closed');
    onDialog = d => { dialogs++; d.dismiss().then(() => resolve(d.type()), reject); };
    p.on('dialog', onDialog);
    p.once('close', onClose);
  });
  try {
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out waiting for ' + expected)), 15000); });
    const [actual] = await Promise.race([Promise.all([outcome, p.close({ runBeforeUnload: true })]), deadline]);
    const closed = expected === 'closed';
    if (actual !== expected || dialogs !== (closed ? 0 : 1) || p.isClosed() !== closed)
      throw new Error(`Expected ${expected}, got ${actual}, dialogs=${dialogs}, closed=${p.isClosed()}`);
  } finally {
    clearTimeout(timer);
    p.off('dialog', onDialog);
    p.off('close', onClose);
  }
}

// Opening a saved scene replaces the state. Wait for this import, even if only
// the art changes, and report a rejected ZIP without waiting for a timeout.
async function reopen(p, file, matches) {
  const previous = await p.evaluateHandle(() => maker.state);
  try {
    await p.setInputFiles('#art', file);
    await p.waitForFunction(old => maker.state !== old || /isn't a scene/.test(document.getElementById('say').textContent),
      previous, { timeout: 20000 });
    if (await previous.evaluate(old => maker.state === old) || !await matches())
      throw new Error('did not restore the saved scene. ' + await say(p));
  } catch (error) {
    throw new Error(`${path.basename(file)}: ${error.message}`, { cause: error });
  } finally {
    await previous.dispose();
  }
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
    for (const name in steps) {
      await steps[name]();
      if (await scene(p) === first) throw new Error('"' + name + '" changes nothing');
      await p.click('#undo');
      const restored = await scene(p) === first, empty = await p.isDisabled('#undo');
      // The next step depends on a clean scene. Stop at the first broken precondition.
      if (!restored || !empty) throw new Error('"' + name + '" Undo failed. Scene restored=' + restored + ', history empty=' + empty);
      done++;
    }
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); const pond = await scene(p);
    const wet = { 'draw a bank': async () => { await p.click('#bank'); await drag(p, [40, 90], [100, 100]); await p.click('#bank'); }, 'draw water': async () => { await p.click('#flood'); await drag(p, [5, 85], [150, 85]); await p.click('#flood'); }, 'all water': () => p.click('#open'), 'its size': () => slide(p, 'deep', [16, 24]), 'its color': () => slide(p, 'own', [40, 60]), 'tap the water': async () => { await p.click('#pond'); await tap(p, 80, 95); await p.click('#pond'); } };
    // Compare each Undo with the state it started from, even if an earlier one failed.
    let before = pond;
    for (const name in wet) {
      await wet[name](); is(await scene(p) !== before, `"${name}" changes nothing`);
      await p.click('#undo'); const after = await scene(p);
      is(after === before, `"${name}" doesn't come back with one Undo`); before = after; done++;
    }
    await tap(p, 20, 20); await drag(p, [20, 20], [40, 30]); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');
    const final = await scene(p); is(final === before, 'Ctrl+Z twice'); is(final === pond, 'pond sequence did not restore the original scene');
    return `${done} kinds of steps`;
  },
  async 'closing the page asks first, but only with something to lose'(p) {
    await tap(p, 20, 60); await checkClose(p, 'beforeunload');
    await make(p); await save(p, '#files'); await checkClose(p, 'closed');
    return 'yes';
  },
  async 'a change while the cartridge is made'(p, is) {
    await p.click('#make');
    await p.waitForFunction(() => !document.getElementById('bar').hidden);
    is(await p.isDisabled('#make'), 'the button works twice');
    await tap(p, 20, 60);
    await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 5000 });
    is(!await p.evaluate(() => maker.made), 'the old cartridge counts as the new one'); is(/changed/.test(await say(p)), 'nobody is told'); is(await p.isEnabled('#make'), 'the button stays off'); await p.click('#undo'); return 'stops and says so';
  },
  async 'Undo before a build without a worker'(p, is) {
    const first = await scene(p);
    await p.locator('.spot').first().press('ArrowRight');
    is(await scene(p) !== first, 'the lamp did not move');
    await p.evaluate(() => {
      // Hold the fallback delay until Undo, however long the key takes.
      const { Worker, setTimeout } = self;
      self.Worker = undefined;
      self.setTimeout = resume => { self.Worker = Worker; self.setTimeout = setTimeout; self.resumeBuild = resume; };
      document.getElementById('make').click();
    });
    await p.waitForFunction(() => self.resumeBuild && !document.getElementById('bar').hidden, null, { timeout: 5000 });
    await p.keyboard.press('Control+z');
    await p.evaluate(() => self.resumeBuild());
    await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 5000 });
    is(await scene(p) === first, 'Undo lost the earlier scene');
    is(await p.evaluate(() => !maker.made && !maker.gb && document.getElementById('done').hidden), 'the old cartridge can be saved or played');
    is(await p.isEnabled('#make') && /changed/.test(await say(p)), 'no way to try again or no explanation');
    return 'only the restored scene remains';
  },
  async 'workers that share the tries make the cartridge of one worker'(p, is) {
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40);
    await p.evaluate(() => {
      const { Worker } = self; self.hired = 0; self.most = 3; Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
      self.Worker = function (url) { if (hired >= most) throw new Error('no more workers'); hired++; return new Worker(url); };
    });
    await make(p); const team = sha(await rom(p)), hired = await p.evaluate(() => self.hired); is(hired === 3, `${hired} workers instead of 3`);
    await p.evaluate(() => { self.hired = 0; self.most = 1; });
    await make(p); is(await p.evaluate(() => self.hired) === 1, 'the second cartridge had more than one worker'); is(sha(await rom(p)) === team, 'one worker makes another cartridge'); return team;
  },
  async 'lanterns: cartridge, undo after it, .zip and back'(p, is) {
    await make(p); const a = sha(await rom(p)), was = await scene(p); fs.writeFileSync(path.join(out, 'lanterns.gbc'), await rom(p)); await p.click('#t-console'); await p.click('#t-play'); await p.click('[data-w=on]'); is(!await p.evaluate(() => maker.made), 'kept a cartridge that is out of date'); await p.click('#undo'); is(sha(await rom(p)) === a, 'Undo gives the cartridge back'); await p.click('#t-play');
    const file = await save(p, '#files');
    for (const f of [file, repack(file)]) {
      await p.click('#example2');
      await p.waitForFunction(() => maker.state.lake > 40);
      await reopen(p, f, async () => await scene(p) === was);
    }
    await make(p); is(sha(await rom(p)) === a, 'the opened scene gives another cartridge'); return a;
  },
  async 'pond: cartridge, .zip and back'(p, is) {
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40);
    await make(p);
    const a = sha(await rom(p));
    fs.writeFileSync(path.join(out, 'pond.gbc'), await rom(p));
    const file = await save(p, '#files');
    await p.click('#example'); await p.waitForFunction(() => !(maker.state.lake > 40));
    // Export combines the banks and walls. Check the pond and its rebuilt cartridge.
    await reopen(p, file, () => p.evaluate(() => maker.state.lake > 40));
    await make(p); is(sha(await rom(p)) === a, 'the opened scene gives another cartridge'); return a;
  },
  async 'the plugin holds the scene it was made from'(p, is) {
    await make(p);
    const was = await scene(p);
    const edit = async () => {
      await p.waitForFunction(() => !document.getElementById('bar').hidden);
      await p.click('#t-scene'); await tap(p, 20, 60); await slide(p, 'dark', [90]);
      is(await p.isDisabled('#make'), 'two can be made at once');
      is(await p.evaluate(() => maker.state.dark === 90 && maker.state.lamps.length === 4),
        'the scene did not change while the plugin was being made');
    };
    const [file] = await Promise.all([save(p, '#plugin'), edit()]);
    await reopen(p, file, async () => await scene(p) === was);
    return 'yes';
  },
  async 'files that are no scene'(p, is) {
    const was = await scene(p), f = (n, d) => { const g = path.join(out, n); fs.writeFileSync(g, d); return g; }; for (const [n, d] of [['empty.zip', ''], ['text.zip', 'hello, this is no zip at all'.repeat(9)], ['empty.png', ''], ['text.png', 'hello']]) { await p.setInputFiles('#art', f(n, d)); await p.waitForFunction(() => /isn't a scene|can't be opened/.test(document.getElementById('say').textContent), null, { timeout: 5000 }); is(await scene(p) === was, `${n} changes the scene`); await p.click('#t-scene'); } return 'each gets a plain word';
  },
  async 'scene files from strangers'(p, is) { // every value of a good scene, replaced by things that don't belong there
    const at0 = f => fs.readFileSync(path.join(__dirname, '../pond', f)), json = { maker: { dark: 44, sky: [{ y: 0, color: '#6070a0' }] }, haze: 0.05, ground: 128, on: [true], lake: { from: 80, lines: 32, own: 0.5 }, lamps: [{ name: 'amber', color: '#ffa440', power: 0.75, spots: [{ x: 60, y: 32, r: 3, power: 1, bulb: true, through: false }] }] };
    const good = [['scene.json', Buffer.from(JSON.stringify(json))], ...['art.png', 'walls.png', 'front.png'].map(f => [f, at0(f)])];
    const open = async (name, files) => { await p.evaluate(() => { document.getElementById('say').textContent = ''; }); await p.setInputFiles('#art', { name, mimeType: 'application/zip', buffer: Buffer.isBuffer(files) ? files : pack(files) }); await p.waitForFunction(() => document.getElementById('say').textContent, null, { timeout: 20000 }); await p.evaluate(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)))); return !/isn't a scene/.test(await say(p)); };
    const swap = text => good.map(([n, d]) => [n, n === 'scene.json' ? Buffer.from(text) : d]), tags = await p.evaluate(() => document.querySelectorAll('*').length), code = '"><img src=x onerror="self.HIT=1"><script>self.HIT=1</script>';
    is(await open('good.zip', good) && await p.evaluate(() => { const { state: s } = maker, [l] = s.lamps; return JSON.stringify([s.dark, s.haze, s.ground, s.lake, s.deep, s.own, s.lamps.length, l.name, l.color, l.power, l.on, l.spots[0].x]) }) === JSON.stringify([44, 25, 128, 80, 32, 50, 1, 'amber', '#ffa440', 38, true, 60]), 'the good one is refused or changed');
    const paths = [], walk = (v, at) => { paths.push(at); if (v && typeof v === 'object') for (const k in v) walk(v[k], [...at, k]); }; walk(json, []); let tried = 0, refused = 0;
    for (const at of paths) for (const evil of [code, '#ffa440' + code, 'a\nINCBIN "x"', -1e308, 1e308, null, [], {}, [code], { length: 9 }]) {
      const j = JSON.parse(JSON.stringify(json)); let o = j; for (const k of at.slice(0, -1)) o = o[k]; if (at.length) o[at.at(-1)] = evil; const what = `${at.join('.') || 'all of it'} = ${JSON.stringify(evil).slice(0, 30)}`;
      tried++; if (!await open('evil.zip', swap(JSON.stringify(at.length ? j : evil)))) refused++;
      const bad = await p.evaluate(tags => { const s = maker.state, n = (v, a, b) => typeof v === 'number' && v >= a && v <= b, c = v => /^#[0-9a-f]{6}$/i.test(v); return self.HIT ? 'code ran' : document.querySelectorAll('*').length > tags ? 'something new is on the page' : !(n(s.dark, 0, 100) && n(s.haze, 0, 100) && n(s.ground, 0, 144) && s.sky.every(k => n(k.y, 0, 144) && c(k.color)) && s.lamps.length < 5 && s.lamps.every(l => /^[\p{L}\p{N} _-]+$/u.test(l.name) && c(l.color) && n(l.power, 0, 500) && l.on === !!l.on && l.spots.every(q => n(q.x, -160, 320) && n(q.y, -144, 288) && n(q.r, 1, 40)))) && 'a wrong value got in'; }, tags);
      is(!bad, `${what}: ${bad}`); if (bad) return;
    }
    const big = Buffer.alloc(40 << 20, 32); for (const [name, files] of [['unpacks to 40 MB', good.map(([n, d]) => [n, n === 'art.png' ? big : d])], ['no picture', good.filter(([n]) => n !== 'art.png')], ['half a file', pack(good).subarray(200)], ['a list that never ends', Buffer.concat([Buffer.from([0x50, 0x4B, 5, 6, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])])]]) is(!await open('odd.zip', files), name + ' is taken');
    return `${tried} files, ${refused} refused, the others opened with only good values`;
  },
  async 'lamps with the keyboard alone'(p, is) {
    const first = await scene(p), focus = () => p.evaluate(() => { const e = document.activeElement; return e.className.includes('spot') ? 'ring ' + [...document.querySelectorAll('.spot')].indexOf(e) : e.id; }), spot = i => p.evaluate(i => { const s = maker.state.lamps[i].spots[0]; return [s.x, s.y]; }, i);
    for (let i = 0; i < 40 && await focus() !== 'hang'; i++) await p.keyboard.press('Tab'); is(await focus() === 'hang', 'Tab never gets to "Add a lamp"');
    await p.keyboard.press('Enter'); is(await p.evaluate(() => maker.state.lamps.length) === 4 && await focus() === 'ring 3', 'no new lamp, or its ring is not ready for the arrow keys'); is(/arrow keys/.test(await say(p)), 'nobody is told how to move it');
    const [x, y] = await spot(3); for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await p.keyboard.press(k); is(String(await spot(3)) === `${x + 2},${y + 1}`, 'the arrow keys don\'t move it'); is(await p.isDisabled('#hang'), 'a fifth lamp');
    const near = await p.evaluate(() => { const [n, ...rest] = maker.state.lamps.map(l => l.spots[0]).reverse(); return Math.min(...rest.map(o => Math.hypot(o.x - n.x, o.y - n.y))); }); is(near > 20, 'it hangs on top of another one');
    for (let i = 4; i; i--) { await p.locator('[data-w=drop]').last().focus(); await p.keyboard.press('Enter'); is(await focus() === 'hang', 'the keyboard is lost after a lamp is removed'); }
    await p.keyboard.press('Enter'); is(await p.evaluate(() => maker.state.lamps.length) === 1, 'no lamp in an empty picture'); for (let i = 0; i < 9; i++) await p.keyboard.press('Control+z'); is(await scene(p) === first, 'Undo doesn\'t bring it all back'); return 'hung, moved, removed and undone';
  },
  async 'one game at a time, and the licenses'(p, is) {
    await p.click('#example2'); await p.waitForFunction(() => maker.state.lake > 40); await p.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); }); await make(p); await p.waitForFunction(() => maker.gb);
    const loops = () => p.evaluate(() => new Promise(done => { const real = requestAnimationFrame, frame = f => real.call(self, f); let n = 0; self.requestAnimationFrame = f => { n++; return frame(f); }; frame(() => { n = 0; frame(() => frame(() => frame(() => frame(() => { self.requestAnimationFrame = real; done(n / 4); })))); }); }));
    await p.waitForTimeout(300); const one = await loops(); for (let i = 0; i < 4; i++) await p.click('#t-play'); await p.waitForTimeout(300); const many = await loops(); await p.evaluate(() => { maker.look('scene'); maker.look('play'); }); await p.waitForTimeout(300); const back = await loops(); is(one === 1 && many === 1 && back === 1, `the game is drawn ${one}, then ${many}, then ${back} times for each picture`);
    await p.click('#t-scene'); await p.waitForTimeout(100); is(await loops() === 0, 'the game goes on in another view');
    const all = t => ['MIT License', 'Copyright (c) 2026 locke-explorations', 'Permission is hereby granted', 'WITHOUT WARRANTY OF ANY KIND'].every(w => t.includes(w)), has = async (id, wanted) => { const files = Object.fromEntries(unzip(await save(p, id)).map(([n, d]) => [n, d.toString()])); for (const [name, more] of wanted) is(files[name] && all(files[name]) && files[name].includes(more), `${id}: ${name} hasn't the whole license`); return files; };
    const files = await has('#files', [['LICENSE.txt', 'belongs to whoever drew it']]); is(/github\.com\/locke-explorations\/lamplit\/tree\/v[\d.]+\/baked\/player\n/.test(files['README.txt']), 'README.txt doesn\'t say which source the program comes from');
    await p.click('#example'); await p.waitForFunction(() => !(maker.state.lake > 40)); await p.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); }); await make(p);
    const plugin = await has('#plugin', [['plugins/lamplit/LICENSE', 'Copyright (c) 2019-2026 Chris Maltby'], ['plugins/lamplit_glow/LICENSE', 'belongs to whoever drew it']]); for (const d of ['lamplit', 'lamplit_glow']) is(JSON.parse(plugin[`plugins/${d}/plugin.json`]).license === 'MIT', `plugins/${d}/plugin.json names no license`); return 'one, and the whole text in every .zip';
  },
  async 'see-through parts of a picture lie on black'(p, is) {
    const file = await p.evaluate(async () => { // white with alpha 0, about 26 and 255
      const c = new OffscreenCanvas(160, 144), x = c.getContext('2d'); [0, 0.1, 1].forEach((a, i) => { x.fillStyle = `rgba(255, 255, 255, ${a})`; x.fillRect(0, i * 48, 160, 48); });
      return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
    });
    await p.setInputFiles('#art', { name: 'dots.png', mimeType: 'image/png', buffer: Buffer.from(file) });
    await p.waitForFunction(() => !maker.state.lamps.length);
    const seen = await p.evaluate(() => [24, 72, 120].map(y => maker.state.art[(y * 160 + 80) * 3]));
    is(seen[0] === 0 && Math.abs(seen[1] - 26) < 3 && seen[2] === 255, `alpha 0, 26 and 255 give ${seen}`); return seen.join(', ');
  },
  async 'fits a phone'(p, is) {
    const r = []; for (const w of [320, 360, 390, 430, 820]) { await p.setViewportSize({ width: w, height: 800 }); const m = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth, tall: document.querySelector('.left .row').offsetHeight })); is(m.wide <= w, `wider than ${w}`); r.push(`${w}: ${m.tall}`); } return 'height of the buttons, ' + r.join(', ');
  },
  async 'touch pad slides cleanly and keyboard keys stay independent'(p, is) {
    await p.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); });
    await make(p); await p.waitForFunction(() => maker.gb);
    for (const sel of ['footer a[href]', '#called', 'summary']) {
      await p.locator(sel).first().focus(); await p.keyboard.press('Escape');
      is(await p.evaluate(() => document.activeElement.id) === 'stage', `Escape from ${sel} didn't return to stage`);
    }
    await p.evaluate(() => { window._masks = []; const gb = maker.gb, set = gb.setKeys.bind(gb); gb.setKeys = k => { window._masks.push(k); set(k); }; });
    const frames = async () => { const n = await p.evaluate(() => window._masks.length + 3); await p.waitForFunction(c => window._masks.length >= c, n, { timeout: 10000 }); };
    await frames();
    await p.keyboard.down('KeyZ'); await p.keyboard.down('KeyY'); await frames();
    is(await p.evaluate(() => (window._masks.at(-1) & 32) === 32), 'Z+Y did not press B');
    await p.keyboard.up('KeyZ'); await frames();
    is(await p.evaluate(() => (window._masks.at(-1) & 32) === 32), 'releasing Z cleared B while Y was held');
    await p.keyboard.up('KeyY'); await frames();
    is(await p.evaluate(() => (window._masks.at(-1) & 32) === 0), 'releasing Y did not release B');
    if (kind === 'chromium') {
      const tc = await p.context().browser().newContext({ ...playwright.devices['Pixel 7'] });
      try {
        await tc.route(/^https?:/, r => r.abort());
        const tp = await tc.newPage(), cdp = await tc.newCDPSession(tp), touch = (type, ...fingers) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });
        tp.on('pageerror', e => is(false, 'touch pageerror: ' + e.message));
        await tp.goto('file://' + page0); await tp.waitForFunction(() => self.maker?.state);
        await tp.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); });
        await make(tp); await tp.waitForSelector('#pad', { state: 'visible' });
        await tp.evaluate(() => window.scrollTo(0, 0));
        const pressed = () => tp.evaluate(() => new Promise(f => requestAnimationFrame(() => f([...document.querySelectorAll('#pad [data-k][aria-pressed=true]')].map(e => e.dataset.k).join()))));
        const mid = async (s, id = 1) => { const r = await tp.locator(s).first().boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, id }; };
        const right = await mid('#pad [data-k="1"]'), left = await mid('#pad [data-k="2"]'), a = await mid('#pad [data-k="16"]', 2), pic = await mid('#stage');
        await touch('touchStart', right); is(await pressed() === '1', 'touch on Right did not set aria-pressed');
        await touch('touchMove', left); is(await pressed() === '2', 'slide to Left did not update aria-pressed');
        await touch('touchMove', pic); is(await pressed() === '', 'slide off pad left button pressed');
        await touch('touchEnd'); is(await pressed() === '', 'lift off pad left button pressed');
        await touch('touchStart', right); await touch('touchStart', right, a); is(await pressed() === '1,16', 'two-finger hold missed a button');
        await touch('touchMove', pic, a); await touch('touchMove', a); is(await pressed() === '16', 'lifting one finger cleared the other');
        await touch('touchEnd'); is(await pressed() === '', 'lifting both left a button pressed');
        await touch('touchStart', right); await tp.evaluate(() => dispatchEvent(new Event('blur'))); is(await pressed() === '', 'blur did not clear touch pad'); await touch('touchEnd');
        await touch('touchStart', right); await tp.evaluate(() => maker.look('scene')); is(await pressed() === '', 'look(scene) did not clear touch pad'); await touch('touchEnd');
      } finally { await tc.close(); }
    }
    return 'slide-off, multi-touch, Z+Y and Escape';
  },
  async 'undo back to clean state does not ask before closing'(p, is) {
    const asks = () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
    is(!await asks(), 'asks on a fresh page');
    await tap(p, 20, 60); is(await asks(), 'does not ask after an edit');
    await p.click('#undo'); is(!await asks(), 'still asks after undoing back to start');
    await tap(p, 30, 60); is(await asks(), 'does not ask after a new edit following undo');
    await p.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); });
    await make(p); await save(p, '#files'); is(!await asks(), 'asks right after saving .zip');
    await p.click('#t-scene');
    await tap(p, 40, 60); is(await asks(), 'does not ask after edit past saved state');
    await p.click('#undo'); is(!await asks(), 'still asks after undoing back to saved state');
    await tap(p, 50, 60); is(await asks(), 'does not ask after a fresh edit past saved state');
    await p.click('#undo');
    await checkClose(p, 'closed');
    return 'clean at start and after save';
  },
  async 'opening a saved scene does not ask before closing'(p, is) {
    const asks = () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
    await p.evaluate(() => { while (document.querySelectorAll('[data-w=drop]').length > 1) document.querySelector('[data-w=drop]').click(); });
    await make(p); const file = await save(p, '#files'), was = await scene(p), open = () => reopen(p, file, async () => await scene(p) === was);
    await p.reload(); await p.waitForFunction(() => self.maker?.state);
    await open(); is(!await asks(), 'asks right after opening a saved scene');
    await p.click('#t-scene'); await tap(p, 40, 60); is(await asks(), 'does not ask after a change to an opened scene');
    await p.click('#undo'); is(!await asks(), 'still asks after undoing back to the opened scene');
    await p.click('#undo'); is(!await asks(), 'asks after undoing back to the start');
    // Opening a scene over unsaved work: only Undo can bring that work back.
    await tap(p, 30, 60); const work = await scene(p);
    await open(); is(await asks(), 'does not ask when unsaved work is behind the opened scene');
    await p.click('#undo'); is(await scene(p) === work && await asks(), 'does not ask after Undo brings the unsaved work back');
    await p.click('#undo'); await open(); await checkClose(p, 'closed');
    return 'asks only after a change, or over unsaved work';
  },
  async 're-making disables the plugin button and keeps failed saves clear'(p, is) {
    await p.evaluate(() => { document.querySelector('[data-w=drop]').click(); });
    await make(p);
    is(await p.isEnabled('#plugin') && await p.isEnabled('#make'), 'buttons not ready after first make');
    await p.click('#make');
    is(await p.isDisabled('#make'), '#make stayed enabled during re-make');
    is(await p.isDisabled('#plugin'), '#plugin stayed enabled during re-make');
    const busySay = await p.evaluate(() => { document.getElementById('plugin').onclick(); return document.getElementById('say').textContent; });
    is(/Finding the best tiles/.test(busySay), '#plugin ran while #make was busy');
    await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 240000 });
    is(await p.isEnabled('#plugin') && await p.isEnabled('#make'), 'buttons did not re-enable after re-make');
    await p.evaluate(() => { self.claude = { use: async () => ({ save: async () => { throw new Error('disk full'); } }) }; });
    await p.click('#plugin');
    await p.waitForFunction(() => document.getElementById('bar').hidden, null, { timeout: 240000 });
    is(/can't be saved here/.test(await say(p)), 'failed plugin save overwrote the error message');
    is(await p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }), 'failed plugin save marked the scene saved');
    is(await p.isEnabled('#plugin'), '#plugin stayed disabled after failed save');
    return 'locked during make, error kept on save failure';
  },
  async 'low ground walker colors and off-screen lamp positions'(p, is) {
    await p.evaluate(() => { document.querySelector('[data-w=drop]').click(); });
    await slide(p, 'ground', [4]);
    await p.evaluate(() => { maker.state.lamps[0].spots[0].x = -40; maker.state.lamps[1].spots[0].x = 250; });
    await make(p);
    const r = await rom(p);
    is(r[0x3002] === 4, `ground byte was ${r[0x3002]}, expected 4`);
    is(r[0x3004] === 0 && r[0x3005] === 159, `lamp X bytes were ${r[0x3004]}, ${r[0x3005]} instead of 0, 159`);
    const walker = r.subarray(0x4000 + 6120, 0x4000 + 6120 + 16 * 120);
    let black = 0;
    for (let i = 0; i < walker.length; i += 6) if (!walker[i] && !walker[i + 1] && !walker[i + 2] && !walker[i + 3] && !walker[i + 4] && !walker[i + 5]) black++;
    is(black === 0, `${black} of ${walker.length / 6} walker palettes were solid black`);
    return `ground 4: ${walker.length / 6} lit palettes, lamps clamped to 0 and 159`;
  },
  async 'corrupt and unsupported zips are refused'(p, is) {
    const at0 = f => fs.readFileSync(path.join(__dirname, '../lanterns', f));
    const json = { maker: { dark: 44, sky: [{ y: 0, color: '#6070a0' }] }, haze: 0.05, ground: 128, on: [true], lamps: [{ name: 'amber', color: '#ffa440', power: 0.75, spots: [{ x: 60, y: 32, r: 3 }] }] };
    const good = [['scene.json', Buffer.from(JSON.stringify(json))], ['art.png', at0('art.png')], ['walls.png', at0('walls.png')]];
    const base = pack(good), eocd = base.length - 22, cd = base.readUInt32LE(eocd + 16);
    const badMethod = Buffer.from(base); badMethod.writeUInt16LE(12, cd + 10); badMethod.writeUInt16LE(12, 8);
    const badCdSig = Buffer.from(base); badCdSig.writeUInt32LE(0x02014B51, cd);
    const badLocalSig = Buffer.from(base); badLocalSig.writeUInt32LE(0x04034B51, 0);
    const badSlice = Buffer.from(base); badSlice.writeUInt32LE(0x7FFFFFFF, cd + 20);
    const farEocd = Buffer.concat([base, Buffer.alloc(70000)]);
    const was = await scene(p);
    for (const [label, buf] of [['unsupported method 12', badMethod], ['bad CD signature', badCdSig], ['bad local signature', badLocalSig], ['out-of-bounds slice', badSlice], ['EOCD past 65557 bytes', farEocd]]) {
      await p.evaluate(() => { document.getElementById('say').textContent = ''; });
      await p.setInputFiles('#art', { name: 'bad.zip', mimeType: 'application/zip', buffer: buf });
      await p.waitForFunction(() => document.getElementById('say').textContent, null, { timeout: 10000 });
      is(/isn't a scene/.test(await say(p)), `${label} was not refused`);
      is(await scene(p) === was, `${label} modified the scene`);
    }
    return '5 malformed zips refused';
  },
};
(async () => {
  const names = Object.keys(tests).filter(n => !process.env.ONLY || n.includes(process.env.ONLY));
  if (process.env.ONLY && !names.length) {
    console.error('No Maker tests match ONLY. Check the spelling and capitalization.');
    process.exit(1);
  }
  let bad = 0;
  const one = async (b, name) => {
    const c = await b.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } }), faults = []; await c.route(/^https?:/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => faults.push('error in the page: ' + e.message));
    let note = '';
    try {
      await p.goto('file://' + page0);
      await p.waitForFunction(() => self.maker?.state);
      note = await tests[name](p, (ok, what) => { if (!ok) faults.push(what); });
    } catch (e) {
      const lines = e.message.split('\n');
      const waiting = lines.find(l => l.includes('waiting for locator('));
      const reason = lines.find(l => /element is not (visible|enabled|stable)|intercepts pointer events/.test(l));
      faults.push([lines[0], waiting?.trim(), reason?.trim()].filter(Boolean).join(' / '));
    }
    if (faults.length) bad++; console.log(`${faults.length ? 'WRONG' : 'ok   '} ${name}: ${faults.length ? faults.join('; ') : note}`); await c.close();
  };
  // Give each Firefox worker its own browser so clicks, drags and dialogs
  // in one test do not compete for focus in another window of the same browser.
  const workers = Math.min(3, names.length), browsers = [];
  try {
    const count = kind === 'firefox' ? workers : 1;
    for (let i = 0; i < count; i++)
      browsers.push(await playwright[kind].launch({ args: kind === 'chromium' ? ['--no-sandbox'] : [] }));
    const run = async (_, i) => {
      const browser = browsers[i % browsers.length];
      while (names.length) await one(browser, names.shift());
    };
    await Promise.all(Array.from({ length: workers }, run));
  } finally {
    await Promise.all(browsers.map(browser => browser.close()));
  }
  console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(bad ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
