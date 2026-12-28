// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Automated browser & static safety test suite for chromatic/workbench.html.
// Runs with: PLAYWRIGHT=/path/to/playwright node chromatic/test/workbench_page.js
'use strict';

const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const root = path.resolve(__dirname, '../..');
const htmlPath = path.join(root, 'chromatic/workbench.html');
const fakePath = path.join(__dirname, 'fake-chromatic.js');
const fsPath = path.join(root, 'chromatic/light-demo-12.fs');
const sumsPath = path.join(root, 'chromatic/SHA256SUMS');
const romPath = path.join(root, 'scenes/test-garden/glow.gbc');
const tablePath = path.join(root, 'emulator/web/ucity-night.table');

const LOADER = [
  '20 07 02 21 00 00',
  'ab 0a',
  '5b 05 bf 5b 03 82',
  '7c 03 ff ff ff ff 8b',
  '7c 03 ff ff ff ff 8b',
  '5b 04 9f',
];

const FORBIDDEN_OPCODES = [0x03, 0x08, 0x0a, 0x16, 0x3c, 0x3d, 0x3f, 0x71, 0x73, 0x75, 0x7a];
const EXPECTED_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const EXPECTED_ALLOWED_IR = {
  NOOP: 0x02,
  ISC_ERASE_SRAM: 0x05,
  XFER_DONE: 0x09,
  IDCODE: 0x11,
  INIT_ADDR: 0x12,
  USERCODE: 0x13,
  ISC_ENABLE: 0x15,
  XFER_WRITE: 0x17,
  ISC_DISABLE: 0x3a,
  STATUS: 0x41,
  USER1: 0x42,
  USER2: 0x43,
};

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

function makeBundle(romBuf, tableBuf, overrides = {}) {
  const base = {
    format: 'lamplit-bundle',
    version: 1,
    name: 'Garden Test',
    title: 'GLOW',
    cgb: romBuf[0x143],
    rom: romBuf.toString('base64'),
    romSize: romBuf.length,
    romSha256: sha256(romBuf),
  };
  if (tableBuf) {
    base.table = tableBuf.toString('base64');
    base.tableSize = tableBuf.length;
    base.tableSha256 = sha256(tableBuf);
  }
  return JSON.stringify({ ...base, ...overrides });
}

function runStaticChecks(html) {
  const bad = [];
  const check = (ok, msg) => { if (!ok) bad.push(msg); };

  check(html.includes('SPDX-License-' + 'Identifier: GPL-3.0-only'), 'missing GPL-3.0-only SPDX header');
  check(html.includes('Copyright (C) 2026 locke-explorations'), 'missing copyright header');
  check(html.includes(`content="${EXPECTED_CSP}"`), 'CSP header missing or weakened');
  check(/simulated/i.test(html) && /not verified on hardware/i.test(html), 'missing honest simulation-only warning');

  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  check(scripts.length === 1, `expected 1 inline script, found ${scripts.length}`);
  const js = scripts[0] || '';

  for (const op of FORBIDDEN_OPCODES) {
    const h = op.toString(16).padStart(2, '0');
    const re = new RegExp(`\\b0x0*${h}\\b`, 'i');
    check(!re.test(js), `forbidden opcode hex literal 0x${h} found in script`);
    const reShort = new RegExp(`\\b0x${op.toString(16)}\\b`, 'i');
    check(!reShort.test(js), `forbidden opcode hex literal 0x${op.toString(16)} found in script`);
  }
  for (const sink of ['innerHTML', 'outerHTML', 'document.write', 'eval(', 'new Function']) {
    check(!js.includes(sink), `dangerous sink ${sink} found in script`);
  }
  for (const [name, val] of Object.entries(EXPECTED_ALLOWED_IR)) {
    const re = new RegExp(`\\b${name}\\s*:\\s*0x0*${val.toString(16)}\\b`, 'i');
    check(re.test(js), `ALLOWED_IR missing ${name}: 0x${val.toString(16).padStart(2, '0')}`);
  }
  const allowBlock = js.match(/const ALLOWED_IR = Object\.freeze\(\{([\s\S]*?)\}\);/);
  check(!!allowBlock, 'missing ALLOWED_IR Object.freeze block');
  if (allowBlock) {
    const entries = [...allowBlock[1].matchAll(/([A-Z0-9_]+)\s*:\s*0x([0-9a-f]+)/gi)];
    check(entries.length === Object.keys(EXPECTED_ALLOWED_IR).length, `ALLOWED_IR entry count mismatch (${entries.length})`);
    for (const [, name, hexVal] of entries) {
      const n = parseInt(hexVal, 16);
      check(!FORBIDDEN_OPCODES.includes(n), `ALLOWED_IR contains forbidden opcode ${name}: 0x${hexVal}`);
    }
  }
  return bad;
}

(async () => {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const staticErrors = runStaticChecks(html);
  let failures = 0;
  if (staticErrors.length) {
    console.log('WRONG static checks:', staticErrors.join('; '));
    failures++;
  } else {
    console.log('ok    static safety checks (CSP, allowlist, 0 forbidden opcodes, 0 dangerous sinks)');
  }

  const fsBuf = fs.readFileSync(fsPath);
  const expectedFsSha = fs.readFileSync(sumsPath, 'utf8').trim().split(/\s+/)[0];
  const romBuf = fs.readFileSync(romPath);
  const tableBuf = fs.readFileSync(tablePath);
  const expectedRomSha = sha256(romBuf);
  const expectedTableSha = sha256(tableBuf);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamplit-wb-'));
  const bundlePath = path.join(tmpDir, 'garden.lamplit');
  const badShaBundlePath = path.join(tmpDir, 'bad-sha.lamplit');
  const badB64BundlePath = path.join(tmpDir, 'bad-b64.lamplit');
  const badTableBundlePath = path.join(tmpDir, 'bad-table.lamplit');
  fs.writeFileSync(bundlePath, makeBundle(romBuf, tableBuf));
  fs.writeFileSync(badShaBundlePath, makeBundle(romBuf, tableBuf, { romSha256: '0'.repeat(64) }));
  const rawB64 = romBuf.toString('base64');
  const badChar = rawB64.slice(-2, -1) === 'B' ? 'C' : 'B';
  fs.writeFileSync(badB64BundlePath, makeBundle(romBuf, tableBuf, { rom: rawB64.slice(0, -2) + badChar + '=' }));
  fs.writeFileSync(badTableBundlePath, makeBundle(romBuf, tableBuf, { tableSha256: 'f'.repeat(64) }));

  const server = http.createServer((req, res) => {
    res.writeHead(req.url === '/' ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/' ? html : '');
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const address = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--no-sandbox'] });

  async function runCase(name, fn) {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    const bad = [];
    const is = (ok, what) => { if (!ok) bad.push(what); };
    page.on('pageerror', e => bad.push('pageerror: ' + e.message));
    page.on('request', r => { if (r.url() !== address) bad.push('unexpected request: ' + r.url()); });
    try {
      await fn(page, is);
    } catch (e) {
      bad.push('exception: ' + e.message);
    } finally {
      await context.close();
    }
    if (bad.length) {
      console.log('WRONG', name + ':', bad.join('; '));
      failures++;
    } else {
      console.log('ok   ', name);
    }
  }

  // Case 1: Full real .fs + real .lamplit v1 bundle -> normal simulated load
  await runCase('real .fs + .lamplit v1 bundle full simulated load', async (page, is) => {
    await page.goto(address);
    is(await page.isDisabled('#sim-run'), 'run button should start disabled');

    await page.setInputFiles('#fs-input', fsPath);
    await page.waitForSelector('#fs-summary:not([hidden])', { timeout: 15000 });
    const fsSum = await page.textContent('#fs-summary');
    is(fsSum.includes('0x0001281b'), 'missing GW5A-25 IDCODE');
    is(fsSum.includes('GW5A-25 match'), 'missing GW5A-25 match');
    is(fsSum.includes('byte offset 22'), 'unexpected sync offset');
    is(fsSum.includes(expectedFsSha), 'SHA-256 does not match chromatic/SHA256SUMS');

    // Paste matching expected SHA-256
    await page.fill('#expected-sha', expectedFsSha);
    is((await page.textContent('#fs-status')).includes('MATCH'), 'expected SHA-256 match notice missing');

    await page.setInputFiles('#game-input', bundlePath);
    await page.waitForSelector('#game-summary:not([hidden])', { timeout: 15000 });
    await page.waitForSelector('#table-summary:not([hidden])', { timeout: 15000 });
    const gSum = await page.textContent('#game-summary');
    const tSum = await page.textContent('#table-summary');
    is(gSum.includes('GLOW'), 'ROM title missing');
    is(gSum.includes('0xC0 (CGB only'), 'CGB flag missing');
    is(gSum.includes('fits 3.5 MB'), 'vcart limit pass missing');
    is(gSum.includes('11 hit(s)'), '$FF78/$FF79 hit count mismatch: ' + gSum);
    is(gSum.includes(expectedRomSha), 'ROM SHA-256 mismatch');
    is(tSum.includes('68B → 132B'), 'table expansion summary missing');
    is(tSum.includes('4 glow · 13 block · 1 plain'), 'table mark counts mismatch: ' + tSum);
    is(tSum.includes('rgb(5, 7, 15)'), 'ambient RGB swatch text missing');
    is(tSum.includes(expectedTableSha), 'table SHA-256 mismatch');

    // Safety gate: still disabled until checkbox checked
    is(await page.isDisabled('#sim-run'), 'run button should remain disabled without safety checkbox');
    await page.check('#slot-empty');
    is(!(await page.isDisabled('#sim-run')), 'run button should enable after checkbox + valid files');

    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Booted', null, { timeout: 15000 });
    const mFlash = await page.textContent('#m-flash');
    const mPsram = await page.textContent('#m-psram');
    const simRes = await page.textContent('#sim-result');
    const stages = await page.locator('#sim-stages li.done').count();
    is(mFlash.startsWith('0 ('), 'expected 0 flash opcodes, got: ' + mFlash);
    is(mPsram === 'Byte-for-byte match', 'expected byte-for-byte match, got: ' + mPsram);
    is(stages === 8, `expected 8 DONE stages, got ${stages}`);
    is(simRes.includes('Simulated load complete — Booted!'), 'missing booted banner');
    is(simRes.includes('BACK TO NORMAL:'), 'missing recovery instructions');
    is(simRes.includes('simulated only'), 'missing honest simulated-only reminder');
  });

  // Case 2: Separate .gbc + .table load path
  await runCase('separate .gbc + .table load path', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#game-input', [romPath, tablePath]);
    await page.waitForSelector('#game-summary:not([hidden])', { timeout: 15000 });
    await page.waitForSelector('#table-summary:not([hidden])', { timeout: 15000 });
    is((await page.textContent('#game-summary')).includes('standalone .gbc'), 'source label wrong');
    is((await page.textContent('#table-summary')).includes('standalone .table'), 'table label wrong');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Booted', null, { timeout: 15000 });
    is((await page.textContent('#m-flash')).startsWith('0 ('), 'flash opcodes not 0');
    is((await page.textContent('#m-psram')) === 'Byte-for-byte match', 'PSRAM mismatch');
    is(await page.locator('#sim-stages li.skip').count() === 3, 'expected 3 skipped .fs stages');
    is(await page.locator('#sim-stages li.done').count() === 5, 'expected 5 done vcart stages');
  });

  // Case 3: Mismatched pasted expected SHA-256 aborts before USB
  await runCase('pasted wrong expected SHA-256 aborts before USB', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#fs-input', fsPath);
    await page.waitForSelector('#fs-summary:not([hidden])', { timeout: 15000 });
    await page.fill('#expected-sha', 'a'.repeat(64));
    is((await page.textContent('#fs-status')).includes('mismatch'), 'expected mismatch warning');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent.includes('Aborted'), null, { timeout: 15000 });
    is((await page.textContent('#m-bytes')) === '0 B', 'must transfer 0 bytes on SHA mismatch');
    is((await page.textContent('#sim-result')).includes('0 USB messages sent'), 'must abort before USB');
  });

  // Case 4: Fault mode — Wrong SHA-256
  await runCase('fault mode: Wrong SHA-256', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#fs-input', fsPath);
    await page.waitForSelector('#fs-summary:not([hidden])', { timeout: 15000 });
    await page.selectOption('#fault-mode', 'bad-sha');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Aborted (pre-USB)', null, { timeout: 15000 });
    is((await page.textContent('#m-bytes')) === '0 B', 'must transfer 0 bytes');
    is((await page.textContent('#sim-result')).includes('0 USB messages sent'), 'must abort before USB');
  });

  // Case 5: Fault mode — Wrong chip ID
  await runCase('fault mode: Wrong chip ID', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#fs-input', fsPath);
    await page.waitForSelector('#fs-summary:not([hidden])', { timeout: 15000 });
    await page.selectOption('#fault-mode', 'wrong-id');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Failed safely', null, { timeout: 15000 });
    const res = await page.textContent('#sim-result');
    is(res.includes('0x0001181b'), 'missing wrong chip ID in report');
    is(res.includes('BACK TO NORMAL:'), 'missing recovery instructions');
    is((await page.textContent('#m-flash')).startsWith('0 ('), 'flash opcodes not 0');
  });

  // Case 6: Fault mode — Cable unplugged mid-load
  await runCase('fault mode: Cable unplugged mid-load', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#fs-input', fsPath);
    await page.waitForSelector('#fs-summary:not([hidden])', { timeout: 15000 });
    await page.setInputFiles('#game-input', bundlePath);
    await page.waitForSelector('#game-summary:not([hidden])', { timeout: 15000 });
    await page.selectOption('#fault-mode', 'unplug');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Failed safely', null, { timeout: 15000 });
    const res = await page.textContent('#sim-result');
    is(res.includes('disconnected mid-load'), 'missing disconnect message');
    is(res.includes('BACK TO NORMAL:'), 'missing BACK TO NORMAL recovery steps');
    is(res.includes('Unplug the USB cable'), 'missing unplug recovery step');
  });

  // Case 7: Fault mode — Bad ROM chunk CRC
  await runCase('fault mode: Bad ROM chunk CRC', async (page, is) => {
    await page.goto(address);
    await page.setInputFiles('#game-input', bundlePath);
    await page.waitForSelector('#game-summary:not([hidden])', { timeout: 15000 });
    await page.selectOption('#fault-mode', 'bad-crc');
    await page.check('#slot-empty');
    await page.click('#sim-run');
    await page.waitForFunction(() => document.getElementById('m-state').textContent === 'Failed safely', null, { timeout: 15000 });
    const res = await page.textContent('#sim-result');
    is(res.includes('BAD_CRC'), 'missing BAD_CRC error: ' + res);
    is(res.includes('BACK TO NORMAL:'), 'missing recovery instructions');
    is((await page.textContent('#m-flash')).startsWith('0 ('), 'flash opcodes not 0');
  });

  // Case 8: Tampered .lamplit bundles rejected fail-closed
  for (const [label, file, expectedWord] of [
    ['wrong ROM SHA-256', badShaBundlePath, 'ROM SHA-256 checksum mismatch'],
    ['non-canonical base64', badB64BundlePath, 'canonical base64'],
    ['wrong table SHA-256', badTableBundlePath, 'table SHA-256 checksum mismatch'],
  ]) {
    await runCase(`tampered .lamplit rejected (${label})`, async (page, is) => {
      await page.goto(address);
      await page.setInputFiles('#game-input', file);
      await page.waitForFunction(() => document.getElementById('game-status').textContent.includes('Invalid .lamplit bundle'), null, { timeout: 15000 });
      const msg = await page.textContent('#game-status');
      is(msg.includes(expectedWord), `expected "${expectedWord}" in "${msg}"`);
      is(await page.isDisabled('#sim-run'), 'run button must stay disabled on tampered bundle');
    });
  }

  // Case 9: Real WebUSB --detect path with fake-chromatic.js
  for (const [label, how, expectSaid, expectSent, expectError] of [
    ['WebUSB --detect: real Chromatic', {}, 'Found it.', 6, false],
    ['WebUSB --detect: another chip', { idcode: 0x0001181b }, 'not like a Chromatic', 6, false],
    ['WebUSB --detect: open denied', { open: ['SecurityError', 'Access denied.'] }, "couldn't open the console", 0, true],
    ['WebUSB --detect: unsupported browser', { none: true }, "can't talk to USB", 0, false],
  ]) {
    await runCase(label, async (page, is) => {
      await page.addInitScript({ path: fakePath });
      await page.addInitScript(cfg => {
        window.pretend = fakeChromatic(cfg);
        window.filters = null;
        Object.defineProperty(Navigator.prototype, 'usb', {
          configurable: true,
          value: cfg.none ? undefined : {
            requestDevice: async o => {
              window.filters = o.filters;
              return window.pretend.device;
            },
          },
        });
      }, how);
      await page.goto(address);
      const shown = await page.textContent('#messages');
      is(LOADER.every((m, i) => shown.split('\n')[i].startsWith(m)) && shown.split('\n').length === 6, '--detect message table mismatch');
      if (how.none) {
        is(await page.isDisabled('#look'), 'detect button should stay disabled without WebUSB');
        is((await page.textContent('#said')).includes(expectSaid), 'missing no-WebUSB message');
        return;
      }
      await page.click('#look');
      await page.waitForSelector('#after:not([hidden])', { timeout: 15000 });
      await page.waitForSelector('#look:not([disabled])', { timeout: 15000 });
      const said = await page.textContent('#said');
      const report = await page.textContent('#report');
      const { log, filters } = await page.evaluate(() => ({ log: pretend.log, filters }));
      const sent = log.sent.map(m => m.map(x => x.toString(16).padStart(2, '0')).join(' '));
      is(said.includes(expectSaid), `unexpected status: "${said}"`);
      is(sent.length === expectSent, `expected ${expectSent} messages, got ${sent.length}`);
      is(sent.every((m, i) => m === LOADER[i]), 'sent unexpected bytes: ' + sent.join(' | '));
      is(log.instructions === 0 && !log.unknown.length, 'WebUSB --detect shifted an IR instruction');
      is(JSON.stringify(filters) === '[{"vendorId":13226,"productId":288}]', 'wrong WebUSB filter');
      is(!report.includes('SECRET') && !report.includes('pretend bridge') && !report.includes('Access denied.'), 'report leaked private or raw error text');
      if (expectError) is(report.includes('Error: open, SecurityError'), 'missing sanitized error line');
    });
  }

  await browser.close();
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(failures ? `${failures} wrong` : 'all right');
  process.exit(failures ? 1 : 0);
})();
