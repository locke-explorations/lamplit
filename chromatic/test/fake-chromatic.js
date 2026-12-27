// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// A pretend Chromatic for the test of usb-test.html: the USB side of its bridge chip (GWU2X) and the JTAG port of the FPGA behind it. Our model of them, not the real thing.
(() => {
  const NEXT = [[1, 0], [1, 2], [3, 9], [4, 5], [4, 5], [6, 8], [6, 7], [4, 8], [1, 2], [10, 0], [11, 12], [11, 12], [13, 15], [13, 14], [11, 15], [1, 2]], SHIFT_DR = 4, SHIFT_IR = 11, CAPTURE_DR = 3;
  const CONFIG = [9, 2, 39, 0, 1, 1, 0, 0x80, 50, 9, 4, 0, 0, 3, 255, 255, 255, 0, 7, 5, 0x81, 2, 0, 2, 0, 7, 5, 0x02, 2, 0, 2, 0, 7, 5, 0x83, 2, 0, 2, 0], DEVICE = [18, 1, 0, 2, 0, 0, 0, 64, 0xaa, 0x33, 0x20, 0x01, 0, 1, 0, 0, 0, 1];
  const fail = (name, message) => Promise.reject(new DOMException(message, name)), view = bytes => ({status: 'ok', data: new DataView(new Uint8Array(bytes).buffer)});
  window.fakeChromatic = (how = {}) => {
    const log = {sent: [], instructions: 0, unknown: [], opened: 0, closed: 0, configured: 0, ep1Reads: 0, emptyReads: 0}; let tap = 0, dr = 0n, out = [], open = false, waiting = [];
    const idcode = BigInt(how.idcode ?? 0x0001281b);
    const clock = (tms, tdi) => { let o = 1; if (tap === SHIFT_DR) { o = Number(dr & 1n); dr = dr >> 1n | BigInt(tdi) << 31n; } if (tap === SHIFT_IR) log.instructions++; tap = NEXT[tap][tms]; if (tap === CAPTURE_DR) dr = idcode; return how.stuck ?? o; };
    const run = b => { for (let i = 0; i < b.length;) { const c = b[i], bits = (n, f) => { let r = 0; for (let j = 0; j < n; j++) r |= f(j) << j; return r; };
      if (c === 0x5b || c === 0x5c) { const r = bits(b[i + 1] + 1, j => clock(b[i + 2] >> j & 1, b[i + 2] >> 7)); if (c === 0x5c) out.push(r); i += 3; }
      else if (c === 0x6b || c === 0x6c) { const r = bits(b[i + 1] + 1, j => clock(0, b[i + 2] >> j & 1)); if (c === 0x6c) out.push(r); i += 3; }
      else if (c === 0x7b || c === 0x7c) { const n = b[i + 1] + 1; for (let k = 0; k < n; k++) { const r = bits(8, j => clock(0, b[i + 2 + k] >> j & 1)); if (c === 0x7c) out.push(r); } i += 2 + n; }
      else if (c === 0x9b) { for (let n = (b[i + 1] | b[i + 2] << 8) + 1; n; n--) clock(0, 1); i += 3; }
      else if (c === 0xab || c === 0xac) i += 2; else if (c === 0x20 || c === 0x21) i += 3; else if (c === 0x8b) i += 1; else { log.unknown.push(c); i++; } } };
    const endpoints = [[1, 'in'], [2, 'out'], [3, 'in']].map(([endpointNumber, direction]) => ({endpointNumber, direction, type: 'bulk', packetSize: 512})), alternate = {alternateSetting: 0, interfaceClass: 255, interfaceSubclass: 255, interfaceProtocol: 255, endpoints}, configuration = {configurationValue: 1, interfaces: [{interfaceNumber: 0, alternate, alternates: [alternate], claimed: false}]};
    const otherAlternate = {alternateSetting: 0, interfaceClass: 255, interfaceSubclass: 0, interfaceProtocol: 0, endpoints: []};
    const otherConfiguration = how.configurationValue && how.configurationValue !== 1 ? {configurationValue: how.configurationValue, interfaces: [{interfaceNumber: 1, alternate: otherAlternate, alternates: [otherAlternate], claimed: false}]} : null;
    const device = {vendorId: 0x33aa, productId: 0x0120, productName: 'pretend bridge', manufacturerName: 'nobody', serialNumber: 'SECRET-SERIAL', usbVersionMajor: 2, usbVersionMinor: 0, usbVersionSubminor: 0, deviceVersionMajor: 1, deviceVersionMinor: 0, deviceVersionSubminor: 0, deviceClass: 0, deviceSubclass: 0, deviceProtocol: 0, configurations: otherConfiguration ? [configuration, otherConfiguration] : [configuration], configuration: how.unconfigured ? null : (otherConfiguration || configuration),
      get opened() { return open; },
      async open() { if (how.open) return fail(...how.open); open = true; log.opened++; },
      async close() { if (how.closeFail) return fail('NetworkError', 'Unable to close device.'); open = false; log.closed++; for (const no of waiting.splice(0)) no(new DOMException('The transfer was cancelled.', 'AbortError')); },
      async selectConfiguration(v) { if (v !== 1) return fail('NotFoundError', 'no such configuration'); this.configuration = configuration; log.configured++; },
      async claimInterface(n) { if (how.claim) return fail(...how.claim); if (this.configuration?.configurationValue !== 1 || n !== 0) return fail('NotFoundError', 'no such interface'); configuration.interfaces[0].claimed = true; },
      async releaseInterface() { configuration.interfaces[0].claimed = false; }, async clearHalt() {}, async reset() {},
      async controlTransferIn(p, n) { const kind = p.value >> 8; log.descriptors = (log.descriptors || 0) + 1; return p.request === 6 && kind === 1 ? view(DEVICE.slice(0, n)) : p.request === 6 && kind === 2 ? view(CONFIG.slice(0, n)) : {status: 'stall'}; },
      async transferOut(ep, data) {
        const b = [...new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data)];
        if (ep !== 2) return fail('NotFoundError', 'no such endpoint');
        if (how.goneAfter !== undefined && log.sent.length >= how.goneAfter) return fail('NetworkError', 'The device was disconnected.');
        if (how.outResult && log.sent.length >= (how.outAt ?? 0)) { log.sent.push(b); return how.outResult; }
        log.sent.push(b); run(b); return {status: 'ok', bytesWritten: b.length};
      },
      async transferIn(ep, n) {
        if (how.silent) return new Promise((yes, no) => waiting.push(no));
        if (ep === 3) return how.ep3Result || view([0, 0, 0, 0].slice(0, n));
        log.ep1Reads++;
        if (how.slowEmptyIn) return new Promise((yes, no) => { const t = setTimeout(() => { log.emptyReads++; yes(view([])); }, how.slowEmptyIn); waiting.push(e => { clearTimeout(t); no(e); }); });
        if (how.emptyIn === true || (typeof how.emptyIn === 'number' && log.emptyReads < how.emptyIn)) { log.emptyReads++; return view([]); }
        if (how.inResult) return how.inResult;
        const chunk = out.splice(0, Math.min(n, how.oneByOne ? 1 : n));
        return view(how.oversizeIn ? [...chunk, 0xde, 0xad] : chunk);
      }};
    return {device, log, get tap() { return tap; }};
  };
})();
