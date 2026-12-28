#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Automated simulation tests for chromatic/gwu2x.js against fake-gwu2x-sram.js.
// Tests the real chromatic/light-demo-12.fs, scenes/test-garden/glow.gbc, and
// emulator/web/ucity-night.table (read-only). Nothing here touches real hardware.

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const gwu2x = require('../gwu2x.js');
const { createFakeGwu2xSram, FORBIDDEN_IR_OPCODES } = require('./fake-gwu2x-sram.js');

const REPO_ROOT = path.resolve(__dirname, '../..');
const FS_PATH = path.join(REPO_ROOT, 'chromatic/light-demo-12.fs');
const SHA_PATH = path.join(REPO_ROOT, 'chromatic/SHA256SUMS');
const ROM_PATH = path.join(REPO_ROOT, 'scenes/test-garden/glow.gbc');
const TABLE_PATH = path.join(REPO_ROOT, 'emulator/web/ucity-night.table');
const DRIVER_PATH = path.join(REPO_ROOT, 'chromatic/gwu2x.js');

const fsBytes = new Uint8Array(fs.readFileSync(FS_PATH));
const expectedFsSha = fs.readFileSync(SHA_PATH, 'utf8').trim().split(/\s+/)[0];
const romBytes = new Uint8Array(fs.readFileSync(ROM_PATH));
const shortTableBytes = new Uint8Array(fs.readFileSync(TABLE_PATH));
const driverSource = fs.readFileSync(DRIVER_PATH, 'utf8');

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`BAD ${name}: ${err.message}`);
  }
}

function stripComments(js) {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function bytesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function makeSyntheticFs(rawPayload, idcode = gwu2x.GW5A25_IDCODE) {
  const header = [
    ...new Array(22).fill(0xff),
    0xa5, 0xc3,
    0x06, 0x00, 0x00, 0x00,
    (idcode >>> 24) & 0xff,
    (idcode >>> 16) & 0xff,
    (idcode >>> 8) & 0xff,
    idcode & 0xff,
    ...rawPayload,
  ];
  const lines = ['//CheckSum: 0x1234', '//UserCode: 0x00001234'];
  for (let i = 0; i < header.length; i += 8) {
    const chunk = header.slice(i, i + 8);
    lines.push(chunk.map((b) => b.toString(2).padStart(8, '0')).join(''));
  }
  return new TextEncoder().encode(lines.join('\n') + '\n');
}

async function run() {
  // 1. Static safety audit of chromatic/gwu2x.js
  await test('static safety: zero forbidden flash/OTP/efuse opcodes in driver code', () => {
    assert.strictEqual(gwu2x.SIMULATED_ONLY, true);
    assert.ok(driverSource.includes('SIMULATED ONLY'), 'must clearly label simulated-only status');

    const codeOnly = stripComments(driverSource);
    const forbiddenWholeFile = [
      '0x08', '0x16', '0x3c', '0x3d', '0x3f',
      '0x71', '0x73', '0x75', '0x7a', '0x7f',
    ];
    for (const tok of forbiddenWholeFile) {
      const re = new RegExp(`\\b${tok}\\b`, 'i');
      assert.strictEqual(re.test(codeOnly), false, `forbidden literal ${tok} found in gwu2x.js code`);
    }
    // Every shiftIr / readReg32 call must reference ALLOWED_IR.* (never a raw numeric literal).
    for (const m of codeOnly.matchAll(/\b(?:shiftIr|readReg32)\s*\([^,]+,\s*([^,\s)]+)/g)) {
      assert.ok(
        m[1] === 'opcode' || m[1].startsWith('ALLOWED_IR.'),
        `unsafe IR operand "${m[1]}" in ${m[0]}`
      );
    }
    for (const op of Object.values(gwu2x.ALLOWED_IR)) {
      assert.strictEqual(
        FORBIDDEN_IR_OPCODES.has(op),
        false,
        `ALLOWED_IR contains forbidden opcode 0x${op.toString(16)}`
      );
    }
    assert.strictEqual(/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(codeOnly), false, 'no network calls allowed');
  });

  // 2. Real light-demo-12.fs parse + SHA-256 check
  const parsedRealFs = gwu2x.parseGowinFs(fsBytes);
  await test('parseGowinFs: real chromatic/light-demo-12.fs matches SHA256SUMS and metadata', async () => {
    const nodeSha = crypto.createHash('sha256').update(fsBytes).digest('hex');
    const apiSha = await gwu2x.sha256Hex(fsBytes);
    assert.strictEqual(apiSha, expectedFsSha);
    assert.strictEqual(nodeSha, expectedFsSha);
    assert.strictEqual(parsedRealFs.byteLength, 928489);
    assert.strictEqual(parsedRealFs.totalBits, 928489 * 8);
    assert.strictEqual(parsedRealFs.idcode, gwu2x.GW5A25_IDCODE);
    assert.strictEqual(parsedRealFs.checksum, 0x1657);
    assert.strictEqual(parsedRealFs.userCode, 0x00001657);
    assert.strictEqual(parsedRealFs.rawBytes[parsedRealFs.syncOffset], 0xa5);
    assert.strictEqual(parsedRealFs.rawBytes[parsedRealFs.syncOffset + 1], 0xc3);
    // Verify Gowin bit-reversal round-trips cleanly.
    for (let i = 0; i < 64; i++) {
      assert.strictEqual(gwu2x.reverseByte(parsedRealFs.bytes[i]), parsedRealFs.rawBytes[i]);
    }
  });

  // 3. Codec & utility unit tests
  await test('codec: packet encoders, crc32 vector, reverseByte, expandTable', () => {
    assert.deepStrictEqual([...gwu2x.encodePinSetup()], [0x20, 0x07, 0x02, 0x21, 0x00, 0x00]);
    assert.deepStrictEqual([...gwu2x.encodeSetClock6MHz()], [0xab, 0x0a]);
    assert.deepStrictEqual([...gwu2x.encodeTmsShift(0b011111, 6, 1)], [0x5b, 0x05, 0x9f]);
    assert.deepStrictEqual([...gwu2x.encodeTmsShift(0b011111, 6, 0)], [0x5b, 0x05, 0x1f]);
    assert.deepStrictEqual([...gwu2x.encodeTdiBits(0x55, 7)], [0x6b, 0x06, 0x55]);
    assert.deepStrictEqual([...gwu2x.encodeFlushRead()], [0x8b]);

    const bigTdi = new Uint8Array(300).fill(0xaa);
    const encodedBig = gwu2x.encodeTdiBytes(bigTdi);
    assert.strictEqual(encodedBig.length, 2 + 256 + 2 + 44);
    assert.strictEqual(encodedBig[0], 0x7b);
    assert.strictEqual(encodedBig[1], 255);
    assert.strictEqual(encodedBig[258], 0x7b);
    assert.strictEqual(encodedBig[259], 43);

    const idleBig = gwu2x.encodeIdleClocks(70000);
    assert.strictEqual(idleBig.length, 6);
    assert.strictEqual(idleBig[0], 0x9b);
    assert.strictEqual(idleBig[3], 0x9b);

    const vec = new TextEncoder().encode('123456789');
    assert.strictEqual(gwu2x.crc32(vec), 0xcbf43926);

    assert.strictEqual(gwu2x.reverseByte(0b10110000), 0b00001101);
    assert.strictEqual(gwu2x.reverseByte(0xa5), 0xa5);

    const expanded = gwu2x.expandTable(shortTableBytes);
    assert.strictEqual(expanded.length, 132);
    for (let i = 0; i < 64; i++) assert.strictEqual(expanded[i], 0);
    assert.ok(bytesEqual(expanded.subarray(64), shortTableBytes));

    const roundTrip = gwu2x.expandTable(expanded);
    assert.ok(bytesEqual(roundTrip, expanded));
  });

  // 4. Runtime opcode guard + simulated chip hard-fail
  await test('runtime guard: assertAllowedIr rejects all forbidden opcodes and unknown values', () => {
    for (const op of FORBIDDEN_IR_OPCODES) {
      assert.throws(() => gwu2x.assertAllowedIr(op), /SecurityError|disallowed/i);
    }
    assert.throws(() => gwu2x.assertAllowedIr(0xfe), /disallowed/i);
    assert.throws(() => gwu2x.assertAllowedIr(-1), /disallowed/i);
    assert.throws(() => gwu2x.assertAllowedIr(NaN), /disallowed/i);
    for (const op of Object.values(gwu2x.ALLOWED_IR)) {
      assert.strictEqual(gwu2x.assertAllowedIr(op), op);
    }
  });

  await test('simulated chip: hard-fails immediately if any forbidden opcode is shifted into IR', async () => {
    for (const op of [0x08, 0x71, 0x73, 0x75, 0x7a, 0x3c]) {
      const fake = createFakeGwu2xSram();
      await fake.device.open();
      await fake.device.claimInterface(0);
      const badShift = new Uint8Array([
        ...gwu2x.encodeTmsShift(0b011111, 6, 1), // RESET -> IDLE
        ...gwu2x.encodeTmsShift(0b0011, 4, 1),   // IDLE -> SHIFT_IR
        ...gwu2x.encodeTdiBits(op & 0x7f, 7),
        ...gwu2x.encodeTmsShift(1, 1, (op >>> 7) & 1),
        ...gwu2x.encodeTmsShift(0b01, 2, 1),     // EXIT1_IR -> UPDATE_IR -> IDLE
      ]);
      await assert.rejects(() => fake.device.transferOut(2, badShift), /SAFETY FAULT/);
      assert.deepStrictEqual(fake.log.forbiddenOpcodes, [op]);
    }
  });

  // 5. Full simulated loadSram with real light-demo-12.fs
  await test('loadSram: streams real light-demo-12.fs byte-for-byte with progress & zero forbidden opcodes', async () => {
    const fake = createFakeGwu2xSram();
    const events = [];
    const res = await gwu2x.loadSram({
      device: fake.device,
      fsBytes,
      expectedSha256: expectedFsSha,
      cartridgeRemoved: true,
      onProgress: (ev) => events.push(ev),
    });

    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.simulatedOnly, true);
    assert.strictEqual(res.sha256, expectedFsSha);
    assert.strictEqual(res.idcode, gwu2x.GW5A25_IDCODE);
    assert.strictEqual(res.bytesSent, parsedRealFs.bytes.length);
    assert.ok((res.status & gwu2x.STATUS_BITS.DONE_FINAL) !== 0);
    assert.strictEqual(fake.log.forbiddenOpcodes.length, 0);
    assert.strictEqual(fake.log.unknownUsbCommands.length, 0);
    assert.strictEqual(fake.log.sramErasedCount, 1);
    assert.strictEqual(fake.log.opened, 1);
    assert.strictEqual(fake.log.closed, 1);
    assert.strictEqual(fake.device.opened, false);
    assert.strictEqual(fake.tap, 1); // RUN_TEST_IDLE
    assert.ok(events.length >= 2);
    assert.strictEqual(events[0].percent, 0);
    assert.strictEqual(events[events.length - 1].percent, 100);
    assert.ok(bytesEqual(fake.sramBytes, parsedRealFs.bytes), 'SRAM bitstream bytes must match 100%');
  });

  // 6. Full simulated loadChipAndGame ("install chip + game at once")
  await test('loadChipAndGame: real light-demo-12.fs + glow.gbc + ucity-night.table match byte-for-byte', async () => {
    const fake = createFakeGwu2xSram();
    const phases = new Set();
    const res = await gwu2x.loadChipAndGame({
      device: fake.device,
      fsBytes,
      expectedSha256: expectedFsSha,
      romBytes,
      tableBytes: shortTableBytes,
      cartridgeRemoved: true,
      onProgress: (ev) => phases.add(ev.phase),
    });

    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.sramBytesSent, parsedRealFs.bytes.length);
    assert.strictEqual(res.romBytesSent, romBytes.length);
    assert.strictEqual(res.romCrc32, gwu2x.crc32(romBytes));
    assert.strictEqual(res.tableBytesSent, 132);
    assert.strictEqual(fake.romValid, true);
    assert.strictEqual(fake.tableValid, true);
    assert.strictEqual(fake.booted, true);
    assert.strictEqual(fake.resetHeld, false);
    assert.strictEqual(fake.log.bootCount, 1);
    assert.strictEqual(fake.log.forbiddenOpcodes.length, 0);
    assert.strictEqual(fake.device.opened, false);
    assert.deepStrictEqual([...phases].sort(), ['boot', 'rom', 'sram', 'table']);
    assert.ok(bytesEqual(fake.sramBytes, parsedRealFs.bytes), 'SRAM bitstream mismatch');
    assert.ok(bytesEqual(fake.romBytes, romBytes), 'PSRAM ROM mismatch');
    assert.ok(bytesEqual(fake.tableBytes, gwu2x.expandTable(shortTableBytes)), 'Light table mismatch');
  });

  // 7. Full 132-byte table & no-table flows
  await test('loadChipAndGame: supports 132-byte full table and null table', async () => {
    const fullTable = gwu2x.expandTable(shortTableBytes);
    fullTable[10] = 0x5a;
    const synthFs = makeSyntheticFs(new Array(64).fill(0x55));
    const synthSha = crypto.createHash('sha256').update(synthFs).digest('hex');

    const fake1 = createFakeGwu2xSram();
    await gwu2x.loadChipAndGame({
      device: fake1.device,
      fsBytes: synthFs,
      expectedSha256: synthSha,
      romBytes,
      tableBytes: fullTable,
      cartridgeRemoved: true,
    });
    assert.strictEqual(fake1.tableValid, true);
    assert.ok(bytesEqual(fake1.tableBytes, fullTable));

    const fake2 = createFakeGwu2xSram();
    const res2 = await gwu2x.loadChipAndGame({
      device: fake2.device,
      fsBytes: synthFs,
      expectedSha256: synthSha,
      romBytes,
      tableBytes: null,
      cartridgeRemoved: true,
    });
    assert.strictEqual(res2.tableBytesSent, 0);
    assert.strictEqual(fake2.tableValid, false);
    assert.strictEqual(fake2.romValid, true);
    assert.strictEqual(fake2.booted, true);
  });

  // 8. Standalone streamGameAndTable
  await test('streamGameAndTable: swaps ROM + table independently', async () => {
    const fake = createFakeGwu2xSram();
    const res = await gwu2x.streamGameAndTable({
      device: fake.device,
      romBytes,
      tableBytes: shortTableBytes,
      cartridgeRemoved: true,
      romChunkBytes: 512,
    });
    assert.strictEqual(res.ok, true);
    assert.ok(bytesEqual(fake.romBytes, romBytes));
    assert.strictEqual(fake.booted, true);
    assert.strictEqual(fake.log.forbiddenOpcodes.length, 0);
  });

  // 9. Fault & safety rejection scenarios
  const synthFs = makeSyntheticFs(new Array(128).fill(0x3c));
  const synthSha = crypto.createHash('sha256').update(synthFs).digest('hex');

  await test('rejects cartridgeRemoved=false before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: false }),
      (e) => e.name === 'SafetyError' && Boolean(e.recovery)
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects missing cartridgeRemoved before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha }),
      (e) => e.name === 'SafetyError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects non-boolean cartridgeRemoved="empty" before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: 'empty' }),
      (e) => e.name === 'SafetyError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects wrong expectedSha256 before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({
        device: fake.device,
        fsBytes: synthFs,
        expectedSha256: '0'.repeat(64),
        cartridgeRemoved: true,
      }),
      (e) => e.name === 'ChecksumError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects malformed expectedSha256 before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({
        device: fake.device,
        fsBytes: synthFs,
        expectedSha256: 'not-a-hash',
        cartridgeRemoved: true,
      }),
      (e) => e.name === 'ChecksumError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects corrupt .fs with non-binary characters', async () => {
    const bad = new TextEncoder().encode('//CheckSum: 0x0\n10102010\n');
    const badSha = crypto.createHash('sha256').update(bad).digest('hex');
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: bad, expectedSha256: badSha, cartridgeRemoved: true }),
      (e) => e.name === 'FsFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects empty .fs', async () => {
    const bad = new Uint8Array(0);
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: bad, expectedSha256: 'a'.repeat(64), cartridgeRemoved: true }),
      (e) => e.name === 'FsFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects .fs missing Gowin 0xA5C3 sync word', async () => {
    const bad = new TextEncoder().encode('0'.repeat(256) + '\n');
    const badSha = crypto.createHash('sha256').update(bad).digest('hex');
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: bad, expectedSha256: badSha, cartridgeRemoved: true }),
      (e) => e.name === 'FsFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects .fs with mismatched embedded IDCODE before opening USB', async () => {
    const wrongIdFs = makeSyntheticFs(new Array(64).fill(0), 0x0001081b);
    const wrongIdSha = crypto.createHash('sha256').update(wrongIdFs).digest('hex');
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: wrongIdFs, expectedSha256: wrongIdSha, cartridgeRemoved: true }),
      (e) => e.name === 'IdcodeError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects wrong hardware IDCODE and closes USB cleanly', async () => {
    const fake = createFakeGwu2xSram({ idcode: 0x0001081b });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'IdcodeError' && Boolean(e.recovery)
    );
    assert.strictEqual(fake.log.sramErasedCount, 0);
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects dead/zero IDCODE and closes USB cleanly', async () => {
    const fake = createFakeGwu2xSram({ idcode: 0x00000000 });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'IdcodeError'
    );
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects chained second FPGA on JTAG chain', async () => {
    const fake = createFakeGwu2xSram({ secondIdcode: 0x0001281b });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'IdcodeError' && /second device/i.test(e.message)
    );
    assert.strictEqual(fake.log.sramErasedCount, 0);
    assert.strictEqual(fake.device.opened, false);
  });

  await test('handles mid-stream USB disconnect during SRAM write with recovery instructions', async () => {
    const fake = createFakeGwu2xSram({ disconnectAfterSramTx: 1 });
    await assert.rejects(
      () => gwu2x.loadSram({
        device: fake.device,
        fsBytes,
        expectedSha256: expectedFsSha,
        cartridgeRemoved: true,
      }),
      (e) => e.name === 'NetworkError' && e.recovery.includes('unplug the USB cable')
    );
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects STATUS CRC error after SRAM load', async () => {
    const fake = createFakeGwu2xSram({ crcError: true });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'StatusError' && Boolean(e.recovery)
    );
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects STATUS DONE_FINAL=0 after SRAM load', async () => {
    const fake = createFakeGwu2xSram({ doneZero: true });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'StatusError' && /DONE_FINAL/.test(e.message)
    );
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects STATUS SECURITY_FINAL=1 after SRAM load', async () => {
    const fake = createFakeGwu2xSram({ securityFinal: true });
    await assert.rejects(
      () => gwu2x.loadSram({ device: fake.device, fsBytes: synthFs, expectedSha256: synthSha, cartridgeRemoved: true }),
      (e) => e.name === 'StatusError' && /SECURITY_FINAL/.test(e.message)
    );
    assert.strictEqual(fake.device.opened, false);
  });

  await test('rejects oversized ROM (> 3.5 MB) before opening USB', async () => {
    const hugeRom = new Uint8Array(gwu2x.MAX_ROM_BYTES + 1);
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadChipAndGame({
        device: fake.device,
        fsBytes: synthFs,
        expectedSha256: synthSha,
        romBytes: hugeRom,
        cartridgeRemoved: true,
      }),
      (e) => e.name === 'RomFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects undersized ROM (< 32 KB) before opening USB', async () => {
    const tinyRom = new Uint8Array(1024);
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.streamGameAndTable({ device: fake.device, romBytes: tinyRom, cartridgeRemoved: true }),
      (e) => e.name === 'RomFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects ROM with corrupt header checksum before opening USB', async () => {
    const badRom = new Uint8Array(romBytes);
    badRom[0x14d] ^= 0xff;
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.streamGameAndTable({ device: fake.device, romBytes: badRom, cartridgeRemoved: true }),
      (e) => e.name === 'RomFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('rejects invalid .table size (100 bytes) before opening USB', async () => {
    const fake = createFakeGwu2xSram();
    await assert.rejects(
      () => gwu2x.loadChipAndGame({
        device: fake.device,
        fsBytes: synthFs,
        expectedSha256: synthSha,
        romBytes,
        tableBytes: new Uint8Array(100),
        cartridgeRemoved: true,
      }),
      (e) => e.name === 'TableFormatError'
    );
    assert.strictEqual(fake.log.opened, 0);
  });

  await test('detects GW_JTAG USER1 chunk CRC-32 mismatch and aborts before BOOT', async () => {
    const fake = createFakeGwu2xSram({ gwCorruptChunkAtSeq: 2 });
    await assert.rejects(
      () => gwu2x.streamGameAndTable({ device: fake.device, romBytes, cartridgeRemoved: true }),
      (e) => e.name === 'GwJtagError' && e.ack.status === gwu2x.GW_JTAG_STATUS.BAD_CRC
    );
    assert.strictEqual(fake.booted, false);
    assert.strictEqual(fake.device.opened, false);
  });

  await test('detects GW_JTAG USER2 ACK sequence mismatch', async () => {
    const fake = createFakeGwu2xSram({ gwBadSeq: true });
    await assert.rejects(
      () => gwu2x.streamGameAndTable({ device: fake.device, romBytes, cartridgeRemoved: true }),
      (e) => e.name === 'GwJtagError' && /sequence mismatch/i.test(e.message)
    );
    assert.strictEqual(fake.booted, false);
    assert.strictEqual(fake.device.opened, false);
  });

  await test('detects GW_JTAG command rejection on ROM_END', async () => {
    const fake = createFakeGwu2xSram({ gwRejectCmd: gwu2x.GW_JTAG_CMD.ROM_END });
    await assert.rejects(
      () => gwu2x.streamGameAndTable({ device: fake.device, romBytes, cartridgeRemoved: true }),
      (e) => e.name === 'GwJtagError'
    );
    assert.strictEqual(fake.booted, false);
    assert.strictEqual(fake.device.opened, false);
  });

  await test('handles silent USB timeout cleanly and closes device', async () => {
    const fake = createFakeGwu2xSram({ silent: true });
    await assert.rejects(
      () => gwu2x.loadSram({
        device: fake.device,
        fsBytes: synthFs,
        expectedSha256: synthSha,
        cartridgeRemoved: true,
        timeoutMs: 40,
      }),
      (e) => e.name === 'Silence' && Boolean(e.recovery)
    );
    assert.strictEqual(fake.device.opened, false);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
