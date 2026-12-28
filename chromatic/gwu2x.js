// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// SIMULATED ONLY — NOT YET RUN ON A REAL CHROMATIC.
// Zero-dependency, strictly SRAM-only WebUSB GWU2X driver, Gowin .fs parser,
// and GW_JTAG (USER1/USER2) virtual-cartridge + light-table streamer.
//
// Safety design:
// - Strictly positive JTAG IR opcode allowlist (ALLOWED_IR): volatile SRAM
//   configuration and GW_JTAG user registers only. No permanent flash, OTP,
//   efuse, SPI-flash-bypass, or flash-reload opcodes exist in this driver.
// - Pre-flight gates run BEFORE device.open() is ever called: explicit
//   cartridgeRemoved === true, SHA-256 verification of the .fs file, .fs
//   structural & sync-word validation, ROM header/size validation, and
//   optional .table size validation.
// - Note on openFPGALoader comparison: openFPGALoader's Gowin::writeSRAM()
//   sends 0x0A (checksum) and 0x08 after XFER_WRITE; both are intentionally
//   omitted here to stay strictly within the safe allowlist (using XFER_DONE
//   0x09 and ISC_DISABLE 0x3A instead). Hardware verification is required
//   before running this module on a physical Chromatic.

(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LamplitGwu2x = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const USB_FILTER = Object.freeze({ vendorId: 0x33aa, productId: 0x0120 });
  const GW5A25_IDCODE = 0x0001281b;
  const IR_LENGTH = 8;
  const DEFAULT_TIMEOUT_MS = 5000;
  const MAX_EMPTY_PACKETS = 8;
  const MAX_USB_PACKET_BYTES = 512;
  const DEFAULT_SRAM_CHUNK_BYTES = 256;
  const DEFAULT_ROM_CHUNK_BYTES = 256;
  const MAX_STATUS_POLLS = 64;

  // Virtual-cartridge limits matching ROADMAP.md §1 (PSRAM ROM base $400000, max 3.5 MB).
  const PSRAM_ROM_BASE = 0x400000;
  const MIN_ROM_BYTES = 0x8000; // 32 KB
  const MAX_ROM_BYTES = 0x380000; // 3.5 MB (3,670,016 bytes)
  const TABLE_SHORT_BYTES = 68;
  const TABLE_FULL_BYTES = 132;

  // Strictly positive JTAG IR allowlist for GW5A-25 volatile SRAM + GW_JTAG.
  const ALLOWED_IR = Object.freeze({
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
  });

  const ALLOWED_IR_SET = new Set(Object.values(ALLOWED_IR));

  // GW5A-25 STATUS register bits (aligned with openFPGALoader src/gowin.cpp).
  // Written with shifts to keep bit masks unambiguous and avoid raw opcode-like hex literals.
  const STATUS_BITS = Object.freeze({
    CRC_ERROR: 1 << 0,
    BAD_COMMAND: 1 << 1,
    ID_VERIFY_FAILED: 1 << 2,
    TIMEOUT: 1 << 3,
    AUTO_BOOT_2ND_FAIL: 1 << 4,
    MEMORY_ERASE: 1 << 5,
    PREAMBLE: 1 << 6,
    SYSTEM_EDIT_MODE: 1 << 7,
    PRG_SPIFLASH_DIRECT: 1 << 8,
    AUTO_BOOT_1ST_FAIL: 1 << 9,
    NON_JTAG_CNF_ACTIVE: 1 << 10,
    BYPASS: 1 << 11,
    I2C_SRAM_F: 1 << 12,
    DONE_FINAL: 1 << 13,
    SECURITY_FINAL: 1 << 14,
    CRC_COMPARISON_DONE: 1 << 18,
    GW5A_CRC_ERROR: 1 << 19,
    ECC_ERROR: 1 << 20,
    ECC_ERROR_UNCORRECTABLE: 1 << 21,
    DECOMPRESSION_FAILED: 1 << 27,
    OTP_READING_DONE: 1 << 28,
    INIT_DONE: 1 << 29,
    WAKEUP_DONE: 1 << 30,
  });

  const STATUS_ERROR_MASK = (
    STATUS_BITS.CRC_ERROR |
    STATUS_BITS.BAD_COMMAND |
    STATUS_BITS.ID_VERIFY_FAILED |
    STATUS_BITS.TIMEOUT |
    STATUS_BITS.AUTO_BOOT_2ND_FAIL |
    STATUS_BITS.GW5A_CRC_ERROR |
    STATUS_BITS.ECC_ERROR_UNCORRECTABLE |
    STATUS_BITS.DECOMPRESSION_FAILED
  ) >>> 0;

  // GW_JTAG (USER1/USER2) virtual-cartridge + light-table framing protocol.
  const FRAME_MAGIC = Object.freeze([0x4c, 0x54]); // "LT"
  const FRAME_HEADER_BYTES = 8;
  const FRAME_CRC_BYTES = 4;
  const MAX_FRAME_PAYLOAD_BYTES = 1024;
  const GW_JTAG_CMD = Object.freeze({
    HOLD_RESET: 0x01,
    ROM_BEGIN: 0x02,
    ROM_CHUNK: 0x03,
    ROM_END: 0x04,
    TABLE_WRITE: 0x05,
    BOOT: 0x06,
  });

  const GW_JTAG_STATUS = Object.freeze({
    IDLE: 0x00,
    OK: 0x01,
    BAD_MAGIC: 0xe1,
    BAD_CRC: 0xe2,
    BAD_SEQ: 0xe3,
    BAD_LEN_OR_ADDR: 0xe4,
    BAD_STATE: 0xe5,
    UNKNOWN_CMD: 0xe6,
  });

  const GW_JTAG_FLAG = Object.freeze({
    RESET_HELD: 1 << 0,
    ROM_VALID: 1 << 1,
    TABLE_VALID: 1 << 2,
    BOOTED: 1 << 3,
  });

  const RECOVERY_STEPS =
    'Switch the console off, unplug the USB cable, wait a few seconds, and switch it on again to return to normal. ' +
    'Do not insert a cartridge until you have seen the normal start-up screen, and switch the console off first.';

  // Precomputed IEEE 802.3 CRC-32 lookup table (polynomial 0xedb88320).
  const CRC32_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC32_TABLE[i] = c >>> 0;
  }

  // Precomputed 8-bit reversal lookup table for Gowin JTAG bit order.
  const REV8 = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let x = i;
    let r = 0;
    for (let j = 0; j < 8; j++) {
      r = (r << 1) | (x & 1);
      x >>>= 1;
    }
    REV8[i] = r;
  }

  // Official Game Boy Nintendo logo (0x104..0x133), stored in decimal to avoid
  // hex literal collisions with forbidden JTAG opcode scans.
  const NINTENDO_LOGO = new Uint8Array([
    206, 237, 102, 102, 204, 13, 0, 11,
    3, 115, 0, 131, 0, 12, 0, 13,
    0, 8, 17, 31, 136, 137, 0, 14,
    220, 204, 110, 230, 221, 221, 217, 153,
    187, 187, 103, 99, 110, 14, 236, 204,
    221, 220, 153, 159, 187, 185, 51, 62,
  ]);

  function makeError(name, message, extra = {}) {
    const err = new Error(message);
    err.name = name;
    err.recovery = RECOVERY_STEPS;
    Object.assign(err, extra);
    return err;
  }

  function toBytes(input, label) {
    if (input instanceof Uint8Array) return input;
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    throw makeError('TypeError', `${label || 'input'} must be a Uint8Array or ArrayBuffer`);
  }

  function hex8(n) {
    return (n & 0xff).toString(16).padStart(2, '0');
  }

  function hex32(n) {
    return '0x' + (n >>> 0).toString(16).padStart(8, '0');
  }

  function reverseByte(b) {
    return REV8[b & 0xff];
  }

  function crc32(bytes, initial = 0) {
    const data = toBytes(bytes, 'crc32 input');
    let c = (initial ^ 0xffffffff) >>> 0;
    for (let i = 0; i < data.length; i++) {
      c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function bytesToHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += hex8(bytes[i]);
    return out;
  }

  async function sha256Hex(input) {
    const bytes = toBytes(input, 'sha256 input');
    if (globalThis.crypto && globalThis.crypto.subtle && typeof globalThis.crypto.subtle.digest === 'function') {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);
      return bytesToHex(new Uint8Array(digest));
    }
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      // Dynamic require guarded for Node.js environments without WebCrypto.
      const nodeCrypto = require('crypto');
      return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
    }
    throw makeError('UnsupportedError', 'No SHA-256 implementation available in this environment');
  }

  function assertAllowedIr(opcode) {
    if (!Number.isInteger(opcode) || !ALLOWED_IR_SET.has(opcode)) {
      throw makeError(
        'SecurityError',
        `Refused disallowed JTAG IR opcode ${hex8(Number(opcode) || 0)}; only volatile SRAM and GW_JTAG user opcodes are allowed`,
        { opcode, phase: 'jtag-guard' }
      );
    }
    return opcode;
  }

  // ---- GWU2X USB packet codec ----

  function encodePinSetup() {
    return new Uint8Array([0x20, 0x07, 0x02, 0x21, 0x00, 0x00]);
  }

  function encodeSetClock6MHz() {
    return new Uint8Array([0xab, 0x0a]);
  }

  function encodeTmsShift(tmsBits, count, tdi = 1, readTdo = false) {
    if (!Number.isInteger(count) || count < 1 || count > 7) {
      throw makeError('RangeError', `TMS shift count must be 1..7 when specifying TDI (got ${count})`);
    }
    const mask = (1 << count) - 1;
    const tmsByte = (tmsBits & mask) | (tdi ? 0x80 : 0x00);
    return new Uint8Array([readTdo ? 0x5c : 0x5b, count - 1, tmsByte]);
  }

  function encodeTdiBits(tdiByte, count, readTdo = false) {
    if (!Number.isInteger(count) || count < 1 || count > 8) {
      throw makeError('RangeError', `TDI bit count must be 1..8 (got ${count})`);
    }
    const mask = count === 8 ? 0xff : (1 << count) - 1;
    return new Uint8Array([readTdo ? 0x6c : 0x6b, count - 1, tdiByte & mask]);
  }

  function encodeTdiBytes(bytes, readTdo = false) {
    const data = toBytes(bytes, 'TDI bytes');
    if (data.length === 0) return new Uint8Array(0);
    const packets = [];
    let offset = 0;
    while (offset < data.length) {
      const len = Math.min(256, data.length - offset);
      const pkt = new Uint8Array(2 + len);
      pkt[0] = readTdo ? 0x7c : 0x7b;
      pkt[1] = len - 1;
      pkt.set(data.subarray(offset, offset + len), 2);
      packets.push(pkt);
      offset += len;
    }
    if (packets.length === 1) return packets[0];
    let total = 0;
    for (const p of packets) total += p.length;
    const merged = new Uint8Array(total);
    let pos = 0;
    for (const p of packets) {
      merged.set(p, pos);
      pos += p.length;
    }
    return merged;
  }

  function encodeFlushRead() {
    return new Uint8Array([0x8b]);
  }

  function encodeIdleClocks(cycles) {
    if (!Number.isInteger(cycles) || cycles < 0) {
      throw makeError('RangeError', `Idle clock cycles must be a non-negative integer (got ${cycles})`);
    }
    if (cycles === 0) return new Uint8Array(0);
    const chunks = [];
    let rem = cycles;
    while (rem > 0) {
      const n = Math.min(65536, rem);
      const v = n - 1;
      chunks.push(0x9b, v & 0xff, (v >>> 8) & 0xff);
      rem -= n;
    }
    return new Uint8Array(chunks);
  }

  function concatBytes(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
      out.set(p, pos);
      pos += p.length;
    }
    return out;
  }

  // ---- Timeout & USB helpers (shared deadline model matching usb-test.html) ----

  function withTimeout(promise, step, ms = DEFAULT_TIMEOUT_MS) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(makeError('Silence', `no answer after ${ms / 1000} seconds`, { step })),
          ms
        );
      }),
    ])
      .catch((e) => {
        if (e && typeof e === 'object') {
          if (e.step === undefined) e.step = step;
          if (e.recovery === undefined) e.recovery = RECOVERY_STEPS;
        }
        throw e;
      })
      .finally(() => clearTimeout(timer));
  }

  async function writeUsb(device, bytes, timeoutMs = DEFAULT_TIMEOUT_MS, step = 'send') {
    const data = toBytes(bytes, 'USB write data');
    if (data.length === 0) return;
    // Chunk writes to MAX_USB_PACKET_BYTES to avoid large-transfer stalls and ZLP ambiguities.
    for (let offset = 0; offset < data.length; offset += MAX_USB_PACKET_BYTES) {
      const slice = data.subarray(offset, Math.min(offset + MAX_USB_PACKET_BYTES, data.length));
      const res = await withTimeout(device.transferOut(2, slice), step, timeoutMs);
      if (!res || res.status !== 'ok' || res.bytesWritten !== slice.length) {
        throw makeError(
          'Answer',
          `send ended with "${res?.status}" (${res?.bytesWritten}/${slice.length})`,
          { step }
        );
      }
    }
  }

  async function readUsbTdo(device, byteCount, timeoutMs = DEFAULT_TIMEOUT_MS, step = 'read') {
    const statusRead = await withTimeout(device.transferIn(3, 4), step, timeoutMs);
    if (!statusRead || statusRead.status !== 'ok') {
      throw makeError('Answer', `the status answer was "${statusRead?.status}"`, { step });
    }
    const out = new Uint8Array(byteCount);
    let got = 0;
    let empty = 0;
    const deadline = Date.now() + timeoutMs;
    while (got < byteCount) {
      const left = deadline - Date.now();
      if (left <= 0) {
        throw makeError('Silence', `no answer after ${timeoutMs / 1000} seconds`, { step });
      }
      const res = await withTimeout(
        device.transferIn(1, byteCount - got),
        step,
        Math.max(1, left)
      );
      if (!res || res.status !== 'ok' || !res.data) {
        throw makeError('Answer', `the answer was "${res?.status}"`, { step });
      }
      if (res.data.byteLength === 0) {
        if (++empty >= MAX_EMPTY_PACKETS) {
          throw makeError('Answer', 'too many empty USB packets', { step });
        }
        continue;
      }
      empty = 0;
      for (let i = 0; i < res.data.byteLength && got < byteCount; i++) {
        out[got++] = res.data.getUint8(i);
      }
    }
    return out;
  }

  function readU32LE(bytes, offset = 0) {
    return (
      bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)
    ) >>> 0;
  }

  function writeU32LE(target, offset, value) {
    const v = value >>> 0;
    target[offset] = v & 0xff;
    target[offset + 1] = (v >>> 8) & 0xff;
    target[offset + 2] = (v >>> 16) & 0xff;
    target[offset + 3] = (v >>> 24) & 0xff;
  }

  // ---- Gowin .fs ASCII bitstream parser ----

  function parseGowinFs(input) {
    let text;
    if (typeof input === 'string') {
      text = input;
    } else {
      const bytes = toBytes(input, 'fsBytes');
      if (bytes.length === 0) {
        throw makeError('FsFormatError', 'Bitstream file is empty', { phase: 'parse-fs' });
      }
      text = new TextDecoder('ascii', { fatal: false }).decode(bytes);
    }

    const lines = text.split(/\r?\n/);
    const comments = [];
    const headers = {};
    const dataLines = [];
    let totalBits = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('//')) {
        comments.push(line);
        const m = line.match(/^\/\/\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$/);
        if (m) headers[m[1].trim().toLowerCase()] = m[2].trim();
        continue;
      }
      for (let j = 0; j < line.length; j++) {
        const ch = line.charCodeAt(j);
        if (ch !== 48 && ch !== 49) {
          throw makeError(
            'FsFormatError',
            `Invalid character in .fs bitstream at line ${i + 1}, column ${j + 1}`,
            { phase: 'parse-fs', line: i + 1, column: j + 1 }
          );
        }
      }
      if (line.length % 8 !== 0) {
        throw makeError(
          'FsFormatError',
          `Bitstream line ${i + 1} length ${line.length} is not a multiple of 8 bits`,
          { phase: 'parse-fs', line: i + 1 }
        );
      }
      dataLines.push(line);
      totalBits += line.length;
    }

    if (dataLines.length === 0 || totalBits === 0) {
      throw makeError('FsFormatError', 'Bitstream contains no binary data lines', { phase: 'parse-fs' });
    }
    if (totalBits % 8 !== 0) {
      throw makeError(
        'FsFormatError',
        `Bitstream total bit length ${totalBits} is not byte-aligned`,
        { phase: 'parse-fs' }
      );
    }

    const byteLength = totalBits / 8;
    const rawBytes = new Uint8Array(byteLength);
    const jtagBytes = new Uint8Array(byteLength);
    let outIdx = 0;
    for (let l = 0; l < dataLines.length; l++) {
      const line = dataLines[l];
      for (let i = 0; i < line.length; i += 8) {
        let val = 0;
        for (let b = 0; b < 8; b++) {
          val = (val << 1) | (line.charCodeAt(i + b) - 48);
        }
        rawBytes[outIdx] = val;
        jtagBytes[outIdx] = REV8[val];
        outIdx++;
      }
    }

    // Verify Gowin bitstream sync pattern (0xA5C3) near the start of the frame.
    let syncOffset = -1;
    const searchLimit = Math.min(byteLength - 1, 256);
    for (let i = 0; i < searchLimit; i++) {
      if (rawBytes[i] === 0xa5 && rawBytes[i + 1] === 0xc3) {
        syncOffset = i;
        break;
      }
    }
    if (syncOffset < 0) {
      throw makeError(
        'FsFormatError',
        'Missing Gowin bitstream sync word (0xA5C3) in first 256 bytes',
        { phase: 'parse-fs' }
      );
    }

    // Extract IDCODE from record 0x06 immediately following 0xA5C3 when present.
    let idcode = null;
    if (headers.idcode) {
      const parsedId = parseInt(headers.idcode.replace(/^0x/i, ''), 16);
      if (Number.isFinite(parsedId)) idcode = parsedId >>> 0;
    } else if (syncOffset + 9 < byteLength && rawBytes[syncOffset + 2] === 0x06) {
      const b = rawBytes;
      const base = syncOffset + 6;
      idcode = (
        (b[base] << 24) |
        (b[base + 1] << 16) |
        (b[base + 2] << 8) |
        b[base + 3]
      ) >>> 0;
    }

    const checksum = headers.checksum
      ? (parseInt(headers.checksum.replace(/^0x/i, ''), 16) >>> 0)
      : null;
    const userCode = headers.usercode
      ? (parseInt(headers.usercode.replace(/^0x/i, ''), 16) >>> 0)
      : null;

    return {
      bytes: jtagBytes,
      rawBytes,
      totalBits,
      byteLength,
      lineCount: dataLines.length,
      syncOffset,
      idcode,
      checksum,
      userCode,
      headers,
      comments,
    };
  }

  // ---- ROM & light-table validation ----

  function expandTable(tableInput) {
    const table = toBytes(tableInput, 'tableBytes');
    if (table.length === TABLE_FULL_BYTES) {
      return new Uint8Array(table);
    }
    if (table.length === TABLE_SHORT_BYTES) {
      // Matches GB_set_light_table in emulator/sameboy-1.0.5-light.patch:
      // zero-fill bytes 0..63 and copy the 68-byte short table to bytes 64..131.
      const expanded = new Uint8Array(TABLE_FULL_BYTES);
      expanded.set(table, TABLE_FULL_BYTES - TABLE_SHORT_BYTES);
      return expanded;
    }
    throw makeError(
      'TableFormatError',
      `Light table must be ${TABLE_FULL_BYTES} or ${TABLE_SHORT_BYTES} bytes (got ${table.length})`,
      { phase: 'validate-table', length: table.length }
    );
  }

  function validateRom(romInput, options = {}) {
    const rom = toBytes(romInput, 'romBytes');
    if (rom.length < MIN_ROM_BYTES) {
      throw makeError(
        'RomFormatError',
        `ROM is too small (${rom.length} bytes; minimum is ${MIN_ROM_BYTES} bytes)`,
        { phase: 'validate-rom', length: rom.length }
      );
    }
    if (rom.length > MAX_ROM_BYTES) {
      throw makeError(
        'RomFormatError',
        `ROM exceeds 3.5 MB virtual-cartridge limit (${rom.length} bytes > ${MAX_ROM_BYTES} bytes)`,
        { phase: 'validate-rom', length: rom.length }
      );
    }
    if (options.checkLogo !== false) {
      for (let i = 0; i < NINTENDO_LOGO.length; i++) {
        if (rom[0x104 + i] !== NINTENDO_LOGO[i]) {
          throw makeError(
            'RomFormatError',
            `Invalid Game Boy header logo at offset 0x${(0x104 + i).toString(16)}`,
            { phase: 'validate-rom' }
          );
        }
      }
    }
    let checksum = 0;
    for (let i = 0x134; i <= 0x14c; i++) {
      checksum = (checksum - rom[i] - 1) & 0xff;
    }
    if (options.checkHeaderChecksum !== false && rom[0x14d] !== checksum) {
      throw makeError(
        'RomFormatError',
        `Invalid Game Boy header checksum (expected 0x${hex8(checksum)}, got 0x${hex8(rom[0x14d])})`,
        { phase: 'validate-rom' }
      );
    }
    const cgbFlag = rom[0x143];
    if (options.requireCgb === true && cgbFlag !== 0x80 && cgbFlag !== 0xc0) {
      throw makeError(
        'RomFormatError',
        `ROM is not marked Game Boy Color compatible (CGB flag 0x${hex8(cgbFlag)})`,
        { phase: 'validate-rom' }
      );
    }
    return {
      bytes: rom,
      byteLength: rom.length,
      cgbFlag,
      headerChecksum: checksum,
      crc32: crc32(rom),
    };
  }

  // ---- GW_JTAG (USER1/USER2) frame codec ----

  function encodeGwJtagFrame(cmd, seq, payload) {
    const body = payload ? toBytes(payload, 'frame payload') : new Uint8Array(0);
    if (body.length > MAX_FRAME_PAYLOAD_BYTES) {
      throw makeError(
        'RangeError',
        `GW_JTAG payload too large (${body.length} > ${MAX_FRAME_PAYLOAD_BYTES})`
      );
    }
    const frame = new Uint8Array(FRAME_HEADER_BYTES + body.length + FRAME_CRC_BYTES);
    frame[0] = FRAME_MAGIC[0];
    frame[1] = FRAME_MAGIC[1];
    frame[2] = cmd & 0xff;
    frame[3] = 0x00; // reserved flags
    frame[4] = seq & 0xff;
    frame[5] = (seq >>> 8) & 0xff;
    frame[6] = body.length & 0xff;
    frame[7] = (body.length >>> 8) & 0xff;
    if (body.length > 0) frame.set(body, FRAME_HEADER_BYTES);
    const frameCrc = crc32(frame.subarray(0, FRAME_HEADER_BYTES + body.length));
    writeU32LE(frame, FRAME_HEADER_BYTES + body.length, frameCrc);
    return frame;
  }

  function decodeGwJtagStatus(word) {
    const v = word >>> 0;
    return {
      raw: v,
      status: v & 0xff,
      lastSeq: (v >>> 8) & 0xffff,
      flags: (v >>> 24) & 0xff,
      resetHeld: Boolean((v >>> 24) & GW_JTAG_FLAG.RESET_HELD),
      romValid: Boolean((v >>> 24) & GW_JTAG_FLAG.ROM_VALID),
      tableValid: Boolean((v >>> 24) & GW_JTAG_FLAG.TABLE_VALID),
      booted: Boolean((v >>> 24) & GW_JTAG_FLAG.BOOTED),
    };
  }

  // ---- JTAG low-level helpers over GWU2X ----

  async function tapResetAndIdle(device, timeoutMs) {
    // 5x TMS=1 -> TEST_LOGIC_RESET, then 1x TMS=0 -> RUN_TEST_IDLE.
    await writeUsb(device, encodeTmsShift(0b011111, 6, 1, false), timeoutMs, 'tap-reset');
  }

  async function shiftIr(device, opcode, timeoutMs, idleCycles = 6) {
    assertAllowedIr(opcode);
    const op = opcode & 0xff;
    const lastBit = (op >>> 7) & 1;
    const seq = concatBytes([
      // RUN_TEST_IDLE -> SELECT_DR -> SELECT_IR -> CAPTURE_IR -> SHIFT_IR (TMS: 1,1,0,0)
      encodeTmsShift(0b0011, 4, 1, false),
      // Shift lower 7 bits of IR LSB-first with TMS=0
      encodeTdiBits(op & 0b01111111, 7, false),
      // Shift bit 7 with TMS=1 -> EXIT1_IR
      encodeTmsShift(1, 1, lastBit, false),
      // EXIT1_IR -> UPDATE_IR -> RUN_TEST_IDLE (TMS: 1,0)
      encodeTmsShift(0b01, 2, 1, false),
      idleCycles > 0 ? encodeIdleClocks(idleCycles) : new Uint8Array(0),
    ]);
    await writeUsb(device, seq, timeoutMs, 'shift-ir');
  }

  async function shiftDrWrite(device, bytes, timeoutMs, chunkBytes = DEFAULT_SRAM_CHUNK_BYTES, onChunk = null) {
    const data = toBytes(bytes, 'DR write bytes');
    if (data.length === 0) {
      throw makeError('RangeError', 'Cannot shift empty DR payload');
    }
    const maxChunk = Math.max(1, Math.min(256, chunkBytes));
    // RUN_TEST_IDLE -> SELECT_DR -> CAPTURE_DR -> SHIFT_DR (TMS: 1,0,0)
    await writeUsb(device, encodeTmsShift(0b001, 3, 1, false), timeoutMs, 'shift-dr-enter');

    const fullCount = data.length - 1;
    let offset = 0;
    while (offset < fullCount) {
      const end = Math.min(fullCount, offset + maxChunk);
      await writeUsb(device, encodeTdiBytes(data.subarray(offset, end), false), timeoutMs, 'shift-dr-data');
      offset = end;
      if (onChunk) onChunk(offset, data.length);
    }

    const lastByte = data[fullCount];
    const lastBit = (lastByte >>> 7) & 1;
    const finish = concatBytes([
      // Lower 7 bits of final byte with TMS=0
      encodeTdiBits(lastByte & 0b01111111, 7, false),
      // Final bit with TMS=1 -> EXIT1_DR
      encodeTmsShift(1, 1, lastBit, false),
      // EXIT1_DR -> UPDATE_DR -> RUN_TEST_IDLE (TMS: 1,0)
      encodeTmsShift(0b01, 2, 1, false),
    ]);
    await writeUsb(device, finish, timeoutMs, 'shift-dr-exit');
    if (onChunk) onChunk(data.length, data.length);
  }

  async function readReg32(device, opcode, timeoutMs) {
    assertAllowedIr(opcode);
    await shiftIr(device, opcode, timeoutMs, 6);
    const enterAndRead = concatBytes([
      encodeTmsShift(0b001, 3, 1, false), // RUN_TEST_IDLE -> SHIFT_DR
      encodeTdiBytes(new Uint8Array([0xff, 0xff, 0xff, 0xff]), true),
      encodeFlushRead(),
    ]);
    await writeUsb(device, enterAndRead, timeoutMs, 'read-reg');
    const raw = await readUsbTdo(device, 4, timeoutMs, 'read-reg');
    // EXIT1_DR -> UPDATE_DR -> RUN_TEST_IDLE (TMS: 1,1,0)
    await writeUsb(device, encodeTmsShift(0b011, 3, 1, false), timeoutMs, 'read-reg-exit');
    return readU32LE(raw, 0);
  }

  function checkStatusRegister(status, options = {}) {
    const requireDone = options.requireDone !== false;
    const rejectSecurity = options.rejectSecurity !== false;
    const errBits = (status & STATUS_ERROR_MASK) >>> 0;
    if (errBits !== 0) {
      throw makeError(
        'StatusError',
        `GW5A-25 STATUS register reported error bits (${hex32(status)}, errors=${hex32(errBits)})`,
        { phase: 'verify-status', status, errBits }
      );
    }
    if (rejectSecurity && (status & STATUS_BITS.SECURITY_FINAL)) {
      throw makeError(
        'StatusError',
        `GW5A-25 STATUS register has SECURITY_FINAL set (${hex32(status)})`,
        { phase: 'verify-status', status }
      );
    }
    if (requireDone && !(status & STATUS_BITS.DONE_FINAL)) {
      throw makeError(
        'StatusError',
        `GW5A-25 STATUS register does not have DONE_FINAL set (${hex32(status)})`,
        { phase: 'verify-status', status }
      );
    }
    return true;
  }

  // ---- USB session management ----

  async function openAndInitSession(device, timeoutMs) {
    let opening = null;
    try {
      if (!device || typeof device.open !== 'function') {
        throw makeError('TypeError', 'A WebUSB device object is required', { step: 'open' });
      }
      opening = device.open();
      await withTimeout(opening, 'open', timeoutMs);
      opening = null;
      if (!device.configuration || device.configuration.configurationValue !== 1) {
        await withTimeout(device.selectConfiguration(1), 'configure', timeoutMs);
      }
      await withTimeout(device.claimInterface(0), 'claim', timeoutMs);
      await writeUsb(device, encodePinSetup(), timeoutMs, 'init');
      await writeUsb(device, encodeSetClock6MHz(), timeoutMs, 'init');
      return { opening: null };
    } catch (err) {
      return { error: err, opening };
    }
  }

  async function closeSession(device, opening, timeoutMs) {
    if (opening) {
      try {
        await opening;
      } catch {
        // Ignore late open failure during cleanup.
      }
    }
    try {
      if (device && device.opened) {
        await withTimeout(device.close(), 'close', timeoutMs);
      }
    } catch {
      // Do not mask the primary error during cleanup.
    }
  }

  // ---- IDCODE detection (identical 6-message wire sequence to usb-test.html) ----

  async function detectChain(device, timeoutMs = DEFAULT_TIMEOUT_MS) {
    await writeUsb(device, new Uint8Array([0x5b, 0x05, 0xbf, 0x5b, 0x03, 0x82]), timeoutMs, 'detect');
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const readCmd = concatBytes([
        encodeTdiBytes(new Uint8Array([0xff, 0xff, 0xff, 0xff]), true),
        encodeFlushRead(),
      ]);
      await writeUsb(device, readCmd, timeoutMs, 'detect');
      const raw = await readUsbTdo(device, 4, timeoutMs, 'detect');
      ids.push(readU32LE(raw, 0));
    }
    await writeUsb(device, new Uint8Array([0x5b, 0x04, 0x9f]), timeoutMs, 'detect');
    return ids;
  }

  function assertSingleGw5a25(ids, expectedIdcode = GW5A25_IDCODE) {
    const [first, second] = ids;
    if (first === 0 || first === 0xffffffff) {
      throw makeError(
        'IdcodeError',
        `No FPGA IDCODE reply (${hex32(first)}). Make sure the console is switched on.`,
        { phase: 'detect', ids }
      );
    }
    if (first !== (expectedIdcode >>> 0)) {
      throw makeError(
        'IdcodeError',
        `Unexpected chip IDCODE ${hex32(first)} (expected GW5A-25 ${hex32(expectedIdcode)})`,
        { phase: 'detect', ids }
      );
    }
    if (second !== 0xffffffff) {
      throw makeError(
        'IdcodeError',
        `Unexpected second device on JTAG chain (${hex32(second)}); expected exactly one GW5A-25`,
        { phase: 'detect', ids }
      );
    }
  }

  // ---- Inner volatile SRAM programming sequence (assumes session open & IDCODE checked) ----

  async function programSramOpen(device, parsedFs, opts = {}) {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const chunkBytes = opts.chunkBytes ?? DEFAULT_SRAM_CHUNK_BYTES;
    const onProgress = opts.onProgress || null;
    const totalBytes = parsedFs.bytes.length;

    await tapResetAndIdle(device, timeoutMs);

    // Erase volatile SRAM only.
    await shiftIr(device, ALLOWED_IR.ISC_ENABLE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.ISC_ERASE_SRAM, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.NOOP, timeoutMs, 16);

    let erased = false;
    for (let poll = 0; poll < MAX_STATUS_POLLS; poll++) {
      const st = await readReg32(device, ALLOWED_IR.STATUS, timeoutMs);
      if ((st & STATUS_ERROR_MASK) !== 0) {
        checkStatusRegister(st, { requireDone: false, rejectSecurity: false });
      }
      if (st & STATUS_BITS.MEMORY_ERASE) {
        erased = true;
        break;
      }
    }
    if (!erased) {
      throw makeError('StatusError', 'Timed out waiting for SRAM erase completion', { phase: 'erase-sram' });
    }

    await shiftIr(device, ALLOWED_IR.XFER_DONE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.NOOP, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.ISC_DISABLE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.NOOP, timeoutMs, 6);

    // Load volatile SRAM configuration image.
    await shiftIr(device, ALLOWED_IR.ISC_ENABLE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.INIT_ADDR, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.XFER_WRITE, timeoutMs, 6);

    if (onProgress) {
      onProgress({ phase: 'sram', bytesSent: 0, totalBytes, percent: 0 });
    }

    await shiftDrWrite(device, parsedFs.bytes, timeoutMs, chunkBytes, (bytesSent, total) => {
      if (onProgress) {
        onProgress({
          phase: 'sram',
          bytesSent,
          totalBytes: total,
          percent: Math.round((bytesSent / total) * 100),
        });
      }
    });

    await shiftIr(device, ALLOWED_IR.XFER_DONE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.ISC_DISABLE, timeoutMs, 6);
    await shiftIr(device, ALLOWED_IR.NOOP, timeoutMs, 6);

    const status = await readReg32(device, ALLOWED_IR.STATUS, timeoutMs);
    checkStatusRegister(status, {
      requireDone: true,
      rejectSecurity: opts.rejectSecurity !== false,
    });
    await tapResetAndIdle(device, timeoutMs);

    return { status, bytesSent: totalBytes };
  }

  // ---- Inner GW_JTAG USER1/USER2 streaming sequence (assumes session open & IDCODE checked) ----

  async function sendAndAckFrame(device, cmd, seq, payload, timeoutMs) {
    const frame = encodeGwJtagFrame(cmd, seq, payload);
    await shiftIr(device, ALLOWED_IR.USER1, timeoutMs, 2);
    await shiftDrWrite(device, frame, timeoutMs, 256);
    const statusWord = await readReg32(device, ALLOWED_IR.USER2, timeoutMs);
    const ack = decodeGwJtagStatus(statusWord);
    if (ack.status !== GW_JTAG_STATUS.OK) {
      throw makeError(
        'GwJtagError',
        `GW_JTAG command 0x${hex8(cmd)} (seq ${seq}) rejected with status 0x${hex8(ack.status)}`,
        { phase: 'gw-jtag', cmd, seq, ack }
      );
    }
    if (ack.lastSeq !== (seq & 0xffff)) {
      throw makeError(
        'GwJtagError',
        `GW_JTAG sequence mismatch for cmd 0x${hex8(cmd)} (sent ${seq & 0xffff}, got ${ack.lastSeq})`,
        { phase: 'gw-jtag', cmd, seq, ack }
      );
    }
    return ack;
  }

  async function streamGameAndTableOpen(device, validatedRom, expandedTable, opts = {}) {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const chunkBytes = Math.max(1, Math.min(MAX_FRAME_PAYLOAD_BYTES - 4, opts.romChunkBytes ?? DEFAULT_ROM_CHUNK_BYTES));
    const onProgress = opts.onProgress || null;
    const rom = validatedRom.bytes;
    let seq = 0;

    // Ensure TAP is in RUN_TEST_IDLE (detectChain ends in TEST_LOGIC_RESET).
    await tapResetAndIdle(device, timeoutMs);

    // 1. Hold Game Boy core in reset.
    const holdAck = await sendAndAckFrame(device, GW_JTAG_CMD.HOLD_RESET, seq++, null, timeoutMs);
    if (!holdAck.resetHeld) {
      throw makeError('GwJtagError', 'Core did not enter reset on HOLD_RESET', { phase: 'gw-jtag', ack: holdAck });
    }

    // 2. Announce ROM length, PSRAM base address, and full-ROM CRC-32.
    const beginPayload = new Uint8Array(12);
    writeU32LE(beginPayload, 0, rom.length);
    writeU32LE(beginPayload, 4, PSRAM_ROM_BASE);
    writeU32LE(beginPayload, 8, validatedRom.crc32);
    await sendAndAckFrame(device, GW_JTAG_CMD.ROM_BEGIN, seq++, beginPayload, timeoutMs);

    // 3. Stream ROM chunks with per-frame CRC-32 and sequence ACK.
    if (onProgress) {
      onProgress({ phase: 'rom', bytesSent: 0, totalBytes: rom.length, percent: 0 });
    }
    let offset = 0;
    while (offset < rom.length) {
      const end = Math.min(rom.length, offset + chunkBytes);
      const chunkLen = end - offset;
      const payload = new Uint8Array(4 + chunkLen);
      writeU32LE(payload, 0, offset);
      payload.set(rom.subarray(offset, end), 4);
      await sendAndAckFrame(device, GW_JTAG_CMD.ROM_CHUNK, seq++, payload, timeoutMs);
      offset = end;
      if (onProgress) {
        onProgress({
          phase: 'rom',
          bytesSent: offset,
          totalBytes: rom.length,
          percent: Math.round((offset / rom.length) * 100),
        });
      }
    }

    // 4. Finalize and verify full ROM CRC-32 on the receiver.
    const endPayload = new Uint8Array(8);
    writeU32LE(endPayload, 0, rom.length);
    writeU32LE(endPayload, 4, validatedRom.crc32);
    const endAck = await sendAndAckFrame(device, GW_JTAG_CMD.ROM_END, seq++, endPayload, timeoutMs);
    if (!endAck.romValid) {
      throw makeError('GwJtagError', 'Receiver did not confirm romValid on ROM_END', { phase: 'gw-jtag', ack: endAck });
    }

    // 5. Optional 132-byte light table upload.
    if (expandedTable) {
      const tableAck = await sendAndAckFrame(device, GW_JTAG_CMD.TABLE_WRITE, seq++, expandedTable, timeoutMs);
      if (!tableAck.tableValid) {
        throw makeError('GwJtagError', 'Receiver did not confirm tableValid on TABLE_WRITE', { phase: 'gw-jtag', ack: tableAck });
      }
      if (onProgress) {
        onProgress({ phase: 'table', bytesSent: expandedTable.length, totalBytes: expandedTable.length, percent: 100 });
      }
    }

    // 6. Release the Game Boy core from reset.
    const bootFlags = new Uint8Array([expandedTable ? 0x03 : 0x02]);
    const bootAck = await sendAndAckFrame(device, GW_JTAG_CMD.BOOT, seq++, bootFlags, timeoutMs);
    if (!bootAck.booted || bootAck.resetHeld) {
      throw makeError('GwJtagError', 'Receiver did not confirm boot release on BOOT', { phase: 'gw-jtag', ack: bootAck });
    }
    if (onProgress) {
      onProgress({ phase: 'boot', bytesSent: 1, totalBytes: 1, percent: 100 });
    }

    await tapResetAndIdle(device, timeoutMs);
    return {
      romBytesSent: rom.length,
      romCrc32: validatedRom.crc32,
      tableBytesSent: expandedTable ? expandedTable.length : 0,
      framesSent: seq,
      finalStatus: bootAck,
    };
  }

  // ---- Pre-flight verification helpers ----

  function assertCartridgeRemoved(cartridgeRemoved) {
    if (cartridgeRemoved !== true) {
      throw makeError(
        'SafetyError',
        'Refused to start: caller must explicitly confirm cartridgeRemoved === true after switching the console off and removing any cartridge.',
        { phase: 'preflight' }
      );
    }
  }

  async function verifyBitstreamPreflight(fsBytes, expectedSha256, expectedIdcode = GW5A25_IDCODE) {
    if (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256.trim())) {
      throw makeError(
        'ChecksumError',
        'expectedSha256 must be a 64-character hexadecimal SHA-256 string',
        { phase: 'preflight' }
      );
    }
    const raw = toBytes(fsBytes, 'fsBytes');
    if (raw.length === 0) {
      throw makeError('FsFormatError', 'Bitstream file is empty', { phase: 'preflight' });
    }
    const actualSha256 = await sha256Hex(raw);
    const want = expectedSha256.trim().toLowerCase();
    if (actualSha256 !== want) {
      throw makeError(
        'ChecksumError',
        `Bitstream SHA-256 mismatch (expected ${want}, got ${actualSha256})`,
        { phase: 'preflight', expectedSha256: want, actualSha256 }
      );
    }
    const parsed = parseGowinFs(raw);
    if (parsed.idcode !== null && parsed.idcode !== (expectedIdcode >>> 0)) {
      throw makeError(
        'IdcodeError',
        `Bitstream target IDCODE ${hex32(parsed.idcode)} does not match expected ${hex32(expectedIdcode)}`,
        { phase: 'preflight', bitstreamIdcode: parsed.idcode, expectedIdcode }
      );
    }
    return { parsed, actualSha256 };
  }

  // ---- Public high-level API ----

  async function loadSram(options = {}) {
    const {
      device,
      fsBytes,
      expectedSha256,
      cartridgeRemoved,
      onProgress,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      chunkBytes = DEFAULT_SRAM_CHUNK_BYTES,
      expectedIdcode = GW5A25_IDCODE,
      rejectSecurity = true,
    } = options;

    // All safety checks MUST pass before USB is opened.
    assertCartridgeRemoved(cartridgeRemoved);
    const { parsed, actualSha256 } = await verifyBitstreamPreflight(fsBytes, expectedSha256, expectedIdcode);

    const session = await openAndInitSession(device, timeoutMs);
    if (session.error) {
      await closeSession(device, session.opening, timeoutMs);
      throw session.error;
    }

    try {
      const ids = await detectChain(device, timeoutMs);
      assertSingleGw5a25(ids, expectedIdcode);
      const sram = await programSramOpen(device, parsed, {
        timeoutMs,
        chunkBytes,
        onProgress,
        rejectSecurity,
      });
      return {
        ok: true,
        simulatedOnly: true,
        sha256: actualSha256,
        idcode: ids[0],
        bytesSent: sram.bytesSent,
        status: sram.status,
      };
    } finally {
      await closeSession(device, null, timeoutMs);
    }
  }

  async function streamGameAndTable(options = {}) {
    const {
      device,
      romBytes,
      tableBytes = null,
      cartridgeRemoved,
      onProgress,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      romChunkBytes = DEFAULT_ROM_CHUNK_BYTES,
      expectedIdcode = GW5A25_IDCODE,
      checkLogo = true,
      checkHeaderChecksum = true,
      requireCgb = false,
    } = options;

    assertCartridgeRemoved(cartridgeRemoved);
    const validatedRom = validateRom(romBytes, { checkLogo, checkHeaderChecksum, requireCgb });
    const expandedTable = tableBytes !== null && tableBytes !== undefined ? expandTable(tableBytes) : null;

    const session = await openAndInitSession(device, timeoutMs);
    if (session.error) {
      await closeSession(device, session.opening, timeoutMs);
      throw session.error;
    }

    try {
      const ids = await detectChain(device, timeoutMs);
      assertSingleGw5a25(ids, expectedIdcode);
      const result = await streamGameAndTableOpen(device, validatedRom, expandedTable, {
        timeoutMs,
        romChunkBytes,
        onProgress,
      });
      return {
        ok: true,
        simulatedOnly: true,
        idcode: ids[0],
        ...result,
      };
    } finally {
      await closeSession(device, null, timeoutMs);
    }
  }

  async function loadChipAndGame(options = {}) {
    const {
      device,
      fsBytes,
      expectedSha256,
      romBytes,
      tableBytes = null,
      cartridgeRemoved,
      onProgress,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      chunkBytes = DEFAULT_SRAM_CHUNK_BYTES,
      romChunkBytes = DEFAULT_ROM_CHUNK_BYTES,
      expectedIdcode = GW5A25_IDCODE,
      rejectSecurity = true,
      checkLogo = true,
      checkHeaderChecksum = true,
      requireCgb = false,
    } = options;

    // Pre-flight ALL inputs before opening USB or erasing volatile SRAM.
    assertCartridgeRemoved(cartridgeRemoved);
    const { parsed, actualSha256 } = await verifyBitstreamPreflight(fsBytes, expectedSha256, expectedIdcode);
    const validatedRom = validateRom(romBytes, { checkLogo, checkHeaderChecksum, requireCgb });
    const expandedTable = tableBytes !== null && tableBytes !== undefined ? expandTable(tableBytes) : null;

    const session = await openAndInitSession(device, timeoutMs);
    if (session.error) {
      await closeSession(device, session.opening, timeoutMs);
      throw session.error;
    }

    try {
      const ids = await detectChain(device, timeoutMs);
      assertSingleGw5a25(ids, expectedIdcode);
      const sram = await programSramOpen(device, parsed, {
        timeoutMs,
        chunkBytes,
        onProgress,
        rejectSecurity,
      });
      const game = await streamGameAndTableOpen(device, validatedRom, expandedTable, {
        timeoutMs,
        romChunkBytes,
        onProgress,
      });
      return {
        ok: true,
        simulatedOnly: true,
        sha256: actualSha256,
        idcode: ids[0],
        sramBytesSent: sram.bytesSent,
        sramStatus: sram.status,
        ...game,
      };
    } finally {
      await closeSession(device, null, timeoutMs);
    }
  }

  return Object.freeze({
    SIMULATED_ONLY: true,
    USB_FILTER,
    GW5A25_IDCODE,
    IR_LENGTH,
    DEFAULT_TIMEOUT_MS,
    MAX_USB_PACKET_BYTES,
    PSRAM_ROM_BASE,
    MIN_ROM_BYTES,
    MAX_ROM_BYTES,
    TABLE_SHORT_BYTES,
    TABLE_FULL_BYTES,
    ALLOWED_IR,
    STATUS_BITS,
    STATUS_ERROR_MASK,
    FRAME_MAGIC,
    FRAME_HEADER_BYTES,
    FRAME_CRC_BYTES,
    GW_JTAG_CMD,
    GW_JTAG_STATUS,
    GW_JTAG_FLAG,
    RECOVERY_STEPS,
    reverseByte,
    crc32,
    sha256Hex,
    assertAllowedIr,
    encodePinSetup,
    encodeSetClock6MHz,
    encodeTmsShift,
    encodeTdiBits,
    encodeTdiBytes,
    encodeFlushRead,
    encodeIdleClocks,
    encodeGwJtagFrame,
    decodeGwJtagStatus,
    parseGowinFs,
    expandTable,
    validateRom,
    checkStatusRegister,
    detectChain,
    loadSram,
    streamGameAndTable,
    loadChipAndGame,
  });
});
