// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Tries usb-test.html in Chromium with a pretend Chromatic (fake-chromatic.js), also with everything that can go wrong. Needs Playwright: node chromatic/test/usb_page.js
// No console takes part. LOADER is what openFPGALoader itself sent to the same pretend console for "--cable gwu2x --detect" (its build for browsers, @yowasp/openfpgaloader 1.2.0-101.300).
const {chromium} = require(process.env.PLAYWRIGHT || 'playwright'), http = require('http'), fs = require('fs'), path = require('path');
const LOADER = ['20 07 02 21 00 00', 'ab 0a', '5b 05 bf 5b 03 82', '7c 03 ff ff ff ff 8b', '7c 03 ff ff ff ff 8b', '5b 04 9f'];
const file = path.resolve(process.argv[2] || path.join(__dirname, '../usb-test.html')), fake = path.join(__dirname, 'fake-chromatic.js');
const UA = {Windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', Linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', Mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'};
const DENIED = ['SecurityError', 'Access denied.'], BUSY = ['NetworkError', 'Unable to claim interface.'];
// name, the pretend console, system, what the page must say, how many of the six messages may go out
const CASES = [
  ['a Chromatic', {}, 'Mac', 'Found it.', 6], ['a Chromatic, on Windows', {}, 'Windows', 'Found it.', 6], ['a Chromatic, on Linux', {}, 'Linux', 'Found it.', 6],
  ['answers byte by byte', {oneByOne: true}, 'Mac', 'Found it.', 6], ['not set up by the system yet', {unconfigured: true}, 'Mac', 'Found it.', 6],
  ['another chip', {idcode: 0x0001181b}, 'Mac', 'not like a Chromatic', 6], ['chip off, all zeros', {stuck: 0}, 'Mac', 'says nothing', 6], ['chip off, all ones', {stuck: 1}, 'Mac', 'says nothing', 6],
  ...['Windows', 'Linux', 'Mac'].map(os => [os + ' denies open', {open: DENIED}, os, "couldn't open the console", 0]),
  ['open fails for another reason', {open: ['NetworkError', 'SAMPLE failure']}, 'Linux', "couldn't open the console", 0],
  ['configuration unavailable', {unconfigured: true, configFail: true}, 'Windows', "couldn't select a USB configuration", 0],
  ['open resolves after timeout', {hangOpen: true}, 'Linux', "couldn't open the console", 0],
  ['interface not claimed', {claim: BUSY}, 'Mac', "couldn't claim the USB interface", 0], ['never answers', {silent: true}, 'Mac', 'stopped answering', 4],
  ...[0, 1, 2, 3, 4, 5].map(n => [`cable out after ${n} messages`, {goneAfter: n}, 'Mac', 'stopped answering', n]),
  ['nothing picked', {pick: ['NotFoundError', 'No device selected.']}, 'Mac', 'No console picked', 0], ['USB forbidden', {pick: ['SecurityError', 'Access to the feature "usb" is disallowed']}, 'Mac', "didn't allow", 0], ['a browser without USB', {none: true}, 'Mac', "can't talk to USB", 0],
  ['no device picker', {none: 'picker'}, 'Linux', "can't talk to USB", 0],
  ['send stalls', {outResult: {status: 'stall', bytesWritten: 0}}, 'Mac', 'stopped answering', 1],
  ['send writes short', {outResult: {status: 'ok', bytesWritten: 1}}, 'Mac', 'stopped answering', 1],
  ['status read stalls', {ep3Result: {status: 'stall'}}, 'Mac', 'stopped answering', 4],
  ['repeated empty read packets', {emptyIn: true}, 'Mac', 'stopped answering', 4],
  ['slow empty read packets hit shared deadline', {slowEmptyIn: 1200}, 'Mac', 'stopped answering', 4],
  ['transient empty read packets still work', {emptyIn: 2}, 'Mac', 'Found it.', 6],
  ['read returns no data', {inResult: {status: 'ok', data: null}}, 'Mac', 'stopped answering', 4],
  ['data read stalls', {inResult: {status: 'stall'}}, 'Mac', 'stopped answering', 4],
  ['read returns extra bytes', {oversizeIn: true}, 'Mac', 'Found it.', 6],
  ['starts on configuration 2', {configurationValue: 2}, 'Mac', 'Found it.', 6],
  ['close fails', {closeFail: true}, 'Mac', 'Found it.', 6],
];
(async () => {
  const asked = [], server = http.createServer((q, r) => { asked.push(q.url); r.writeHead(q.url === '/' ? 200 : 404, {'Content-Type': 'text/html'}); r.end(q.url === '/' ? fs.readFileSync(file) : ''); }); await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const address = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch({args: ['--no-sandbox']}); let wrong = 0;
  await Promise.all(CASES.map(async ([name, how, system, words, count]) => {
    const context = await browser.newContext({userAgent: UA[system]}), page = await context.newPage(), bad = [], is = (ok, what) => { if (!ok) bad.push(what); };
    page.on('pageerror', e => bad.push('error in the page: ' + e.message)); page.on('request', r => { if (r.url() !== address) bad.push('asks for ' + r.url()); });
    await page.addInitScript({path: fake});
    await page.addInitScript(how => { const no = how.pick && new DOMException(how.pick[1], how.pick[0]); window.pretend = fakeChromatic(how);
      if (how.configFail) window.pretend.device.selectConfiguration = async () => { throw new DOMException('SAMPLE failure', 'NetworkError') }
      if (how.hangOpen) {
        const device = window.pretend.device, open = device.open.bind(device)
        window.tries = 0
        device.open = async () => {
          window.tries++
          await new Promise(resolve => { window.finishOpen = resolve })
          return open()
        }
      }
      window.filters = null; Object.defineProperty(Navigator.prototype, 'usb', {configurable: true, value: how.none === 'picker' ? {} : how.none ? undefined : {requestDevice: async o => { window.filters = o.filters; if (no) throw no; return window.pretend.device; }}}); }, how);
    await page.goto(address); const shown = await page.textContent('#messages'); is(LOADER.every((m, i) => shown.split('\n')[i].startsWith(m)) && shown.split('\n').length === LOADER.length, 'the list on the page is not what the loader sends');
    is(await page.isVisible('main ol') === !how.none, 'console instructions should appear only with a USB picker');
    is(await page.isVisible('#look') === !how.none, 'show the button only when the browser can use it');
    if (how.none) is(await page.isDisabled('#look'), 'the button works without USB');
    else {
      await page.click('#look')
      await page.waitForSelector('#after:not([hidden])', {timeout: 15000})
      if (how.hangOpen) {
        is(await page.isDisabled('#look'), 'allows another request while opening')
        await page.evaluate(() => { document.querySelector('#look').click(); window.finishOpen() })
      }
      if (how.closeFail) await page.waitForFunction(() => [...document.querySelectorAll('#said p')].some(p => p.textContent.includes('still has the console open')), null, {timeout: 15000})
      else await page.waitForSelector('#look:not([disabled])', {timeout: 15000})
    }
    const said = await page.textContent('#said'), report = await page.textContent('#report'), {log, tap, open, filters, configValue} = await page.evaluate(() => ({log: pretend.log, tap: pretend.tap, open: pretend.device.opened, filters, configValue: pretend.device.configuration?.configurationValue}));
    if (how.hangOpen) is(await page.evaluate(() => window.tries === 1) && log.opened === 1 && log.closed === 1, 'late open was not closed exactly once')
    const sent = log.sent.map(m => m.map(x => x.toString(16).padStart(2, '0')).join(' '));
    is(said.includes(words), `says "${said.slice(0, 80)}"`); is(sent.length === count, `${sent.length} messages went out, not ${count}`); is(sent.every((m, i) => m === LOADER[i]), 'sent something that the loader does not send: ' + sent.join(' | '));
    is(log.instructions === 0 && !log.unknown.length, 'the chip got an instruction'); is(how.closeFail ? open : !open, how.closeFail ? 'console unexpectedly closed' : 'the console is still held open'); is(count < 6 || tap === 0, "the chip's test port isn't at rest");
    if (!how.none) { is(JSON.stringify(filters) === '[{"vendorId":13226,"productId":288}]', 'the list shows other devices, too'); is(report.startsWith('Result: ') && report.includes(system), 'the report is missing something'); is(!report.includes('SECRET'), 'the report holds the serial number'); is(count === 6 || how.pick || report.includes('Error: '), 'the report has no error in it'); }
    if (!how.none) {
      is(!report.includes('pretend bridge'), 'report includes the device name')
      is(!report.includes('143.0.0.0'), 'report includes the full browser version')
      is(!report.includes(DENIED[1]) && !report.includes(BUSY[1]), 'report includes the raw error')
      if (how.open || how.configFail || how.hangOpen || how.claim) {
        is(said.includes('Leave drivers and access rules as they are') && !/udev|WinUSB|SUBSYSTEM/.test(said), 'access advice')
        is(!report.includes('SAMPLE failure'), 'report includes failure details')
        const stage = how.configFail ? 'configure' : how.claim ? 'claim' : 'open'
        const reason = how.hangOpen ? 'Silence' : how.open === DENIED ? 'SecurityError' : 'NetworkError'
        is(report.includes('Error: ' + stage + ', ' + reason), 'report lost the step or error type')
      }
      if (how.outResult) is(report.includes('Error: send, Answer'), 'report lost send Answer error')
      if (how.ep3Result) is(report.includes('Error: read, Answer') && log.ep1Reads === 0, 'did not stop on status read failure')
      if (how.emptyIn === true) is(report.includes('Error: read, Answer') && log.emptyReads === 8, 'did not stop after 8 empty packets')
      if (how.slowEmptyIn) is(report.includes('Error: read, Silence') && log.emptyReads < 8, 'shared read deadline did not fire')
      if (how.inResult) is(report.includes('Error: read, Answer'), 'report lost read Answer error')
      if (how.configurationValue) is(log.configured === 1 && configValue === 1, 'did not select configuration 1')
      if (how.closeFail) {
        const closeUi = await page.evaluate(() => {
          const nodes = [...document.getElementById('said').childNodes]
          return {allP: nodes.length > 0 && nodes.every(n => n.nodeType === 1 && n.tagName === 'P'), lastText: nodes[nodes.length - 1]?.textContent || ''}
        })
        is(await page.isDisabled('#look'), 'button re-enabled while console is still open')
        is(closeUi.allP && closeUi.lastText === 'The browser still has the console open. Close this page before trying again.', 'close-failure notice is not a paragraph')
      }
    }
    console.log(bad.length ? 'WRONG' : 'ok   ', name + (bad.length ? ': ' + bad.join('; ') : '')); wrong += !!bad.length; await context.close();
  }));
  await browser.close(); server.close(); console.log(wrong ? `${wrong} wrong` : `all right, ${CASES.length} cases`); process.exit(wrong ? 1 : 0);
})();
