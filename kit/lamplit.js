#!/usr/bin/env node
// lamplit.js: developer command-line tool for Game Boy Color live-light games.
// Zero external dependencies: uses Node built-ins plus emulator/core/lightcore.js and baked/png.js.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_CORE_PATH = path.join(REPO_ROOT, 'emulator/core/lightcore.js');
const DEFAULT_PNG_PATH = path.join(REPO_ROOT, 'baked/png.js');

const TABLE_FULL_SIZE = 132;
const TABLE_SHORT_SIZE = 68;
const TABLE_ADDR_SECOND = 0x40;
const TABLE_ADDR_FIRST = 0x80;
const TABLE_ADDR_AMBIENT = 0xC0;
const TABLE_ADDR_CONTROL = 0xC3;
const CONTROL_LIGHT_ON = 0x01;
const CONTROL_USE_SECOND = 0x02;
const CONTROL_RESERVED_MASK = 0xFC;

const SCREEN_W = 160;
const SCREEN_H = 144;
const BUNDLE_FORMAT = 'lamplit-bundle';
const BUNDLE_VERSION = 1;
const TABLE_JSON_FORMAT = 'lamplit-table';
const TABLE_JSON_VERSION = 1;

const MBC_TYPES = {
  0x00: 'ROM ONLY',
  0x01: 'MBC1',
  0x02: 'MBC1+RAM',
  0x03: 'MBC1+RAM+BATTERY',
  0x05: 'MBC2',
  0x06: 'MBC2+BATTERY',
  0x08: 'ROM+RAM',
  0x09: 'ROM+RAM+BATTERY',
  0x0B: 'MMM01',
  0x0C: 'MMM01+RAM',
  0x0D: 'MMM01+RAM+BATTERY',
  0x0F: 'MBC3+TIMER+BATTERY',
  0x10: 'MBC3+TIMER+RAM+BATTERY',
  0x11: 'MBC3',
  0x12: 'MBC3+RAM',
  0x13: 'MBC3+RAM+BATTERY',
  0x19: 'MBC5',
  0x1A: 'MBC5+RAM',
  0x1B: 'MBC5+RAM+BATTERY',
  0x1C: 'MBC5+RUMBLE',
  0x1D: 'MBC5+RUMBLE+RAM',
  0x1E: 'MBC5+RUMBLE+RAM+BATTERY',
  0x20: 'MBC6',
  0x22: 'MBC7+SENSOR+RUMBLE+RAM+BATTERY',
  0xFC: 'POCKET CAMERA',
  0xFD: 'BANDAI TAMA5',
  0xFE: 'HuC3',
  0xFF: 'HuC1+RAM+BATTERY',
};

const RAM_SIZES = {
  0x00: 0,
  0x01: 2048,
  0x02: 8192,
  0x03: 32768,
  0x04: 131072,
  0x05: 65536,
};

const VALID_KEYS = new Set(['RIGHT', 'LEFT', 'UP', 'DOWN', 'A', 'B', 'SELECT', 'START']);
const SAFE_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SAFE_BASE_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const MAX_BUNDLE_SIZE = 16 * 1024 * 1024;

let cachedCoreFactory = null;
let cachedCoreInstance = null;

function sha256Hex(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function hexByte(n) {
  return (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
}

function hexWord(n) {
  return (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
}

function toUint8Array(input) {
  if (input instanceof Uint8Array && !Buffer.isBuffer(input)) return input;
  if (Buffer.isBuffer(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array(input);
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (ArrayBuffer.isView(input)) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  return Buffer.from(input);
}

function atomicWriteFile(filePath, data) {
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `.${path.basename(filePath)}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);
  try {
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeFileSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {
      // Keep original error.
    }
    throw err;
  }
}

function sanitizeIdentifier(name, fallback = 'my_light') {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  const candidate = /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
  return SAFE_IDENT_RE.test(candidate) ? candidate : fallback;
}

function assertValidIdentifier(name, label = 'name') {
  if (typeof name !== 'string' || !SAFE_IDENT_RE.test(name)) {
    throw new Error(`Invalid ${label} "${name}": use letters, digits, and underscores (must not start with a digit)`);
  }
  return name;
}

function assertSafeBundleName(name) {
  if (typeof name !== 'string' || !name || !SAFE_BASE_NAME_RE.test(name) || name.includes('..') || name.includes('/') || name.includes('\\') || name.includes('\0')) {
    throw new Error(`Unsafe bundle name "${name}"`);
  }
  return name;
}

function decodeStrictBase64(value, label) {
  if (typeof value !== 'string') throw new Error(`${label} must be a base64 string`);
  // Re-encoding checks spelling and padding without recurring once per four bytes.
  if (!value || value.length % 4) throw new Error(`${label} is not valid base64`);
  const buf = Buffer.from(value, 'base64');
  if (buf.toString('base64') !== value) throw new Error(`${label} has non-canonical base64 encoding`);
  return buf;
}

async function getLightCore() {
  if (cachedCoreInstance) return cachedCoreInstance;
  if (!fs.existsSync(DEFAULT_CORE_PATH)) {
    throw new Error(`Missing emulator core at ${DEFAULT_CORE_PATH}`);
  }
  if (!cachedCoreFactory) cachedCoreFactory = require(DEFAULT_CORE_PATH);
  cachedCoreInstance = await cachedCoreFactory();
  return cachedCoreInstance;
}

function getPngCodec() {
  if (!fs.existsSync(DEFAULT_PNG_PATH)) {
    throw new Error(`Missing PNG helper at ${DEFAULT_PNG_PATH}`);
  }
  return require(DEFAULT_PNG_PATH);
}

// ---------------------------------------------------------------------------
// ROM Header & Register Scanner
// ---------------------------------------------------------------------------

function formatByteSize(bytes) {
  if (bytes === null || bytes === undefined) return 'unknown';
  if (bytes === 0) return '0 B';
  if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)} MiB`;
  if (bytes >= 1024 && bytes % 1024 === 0) return `${bytes / 1024} KiB`;
  return `${bytes} B`;
}

function parseHeader(romInput) {
  const rom = toBuffer(romInput);
  if (rom.length < 0x150) {
    throw new Error(`ROM is too small (${rom.length} bytes; minimum header size is 336 bytes / 0x150)`);
  }
  const cgbFlag = rom[0x143];
  const isCgb = cgbFlag === 0x80 || cgbFlag === 0xC0;
  const cgbMode = cgbFlag === 0xC0 ? 'cgb-only' : cgbFlag === 0x80 ? 'cgb-enhanced' : 'non-cgb';
  const titleEnd = isCgb ? 0x143 : 0x144;
  let title = '';
  for (let i = 0x134; i < titleEnd; i++) {
    const ch = rom[i];
    if (ch === 0) break;
    title += ch >= 0x20 && ch <= 0x7E ? String.fromCharCode(ch) : '?';
  }
  title = title.trim();

  const cartridgeTypeCode = rom[0x147];
  const cartridgeType = MBC_TYPES[cartridgeTypeCode] || `UNKNOWN (0x${hexByte(cartridgeTypeCode)})`;

  const romSizeCode = rom[0x148];
  const declaredRomBytes = romSizeCode <= 0x08 ? 32768 << romSizeCode : null;
  const romSizeMatch = declaredRomBytes !== null && declaredRomBytes === rom.length;

  const ramSizeCode = rom[0x149];
  const ramBytes = Object.prototype.hasOwnProperty.call(RAM_SIZES, ramSizeCode) ? RAM_SIZES[ramSizeCode] : null;

  const headerChecksum = rom[0x14D];
  let computedHeader = 0;
  for (let i = 0x134; i <= 0x14C; i++) {
    computedHeader = (computedHeader - rom[i] - 1) & 0xFF;
  }
  const headerChecksumValid = headerChecksum === computedHeader;

  const globalChecksum = (rom[0x14E] << 8) | rom[0x14F];
  let computedGlobal = 0;
  for (let i = 0; i < rom.length; i++) {
    if (i === 0x14E || i === 0x14F) continue;
    computedGlobal = (computedGlobal + rom[i]) & 0xFFFF;
  }
  const globalChecksumValid = globalChecksum === computedGlobal;

  const warnings = [];
  if (!isCgb) {
    warnings.push(
      `Cartridge is NOT marked CGB-compatible (0x143 = 0x${hexByte(cgbFlag)}). ` +
      'Compile with -C (rgbfix) or -Wm-yC (GBDK lcc) so attribute bit 4 is free for Lamplit.'
    );
  }
  if (rom.length < 0x8000) {
    warnings.push(`ROM is smaller than a minimum 32 KiB Game Boy cartridge (${rom.length} bytes).`);
  }
  if (!headerChecksumValid) {
    warnings.push(
      `Header checksum invalid: stored 0x${hexByte(headerChecksum)}, expected 0x${hexByte(computedHeader)}.`
    );
  }
  if (declaredRomBytes !== null && !romSizeMatch) {
    warnings.push(
      `ROM size mismatch: header declares ${formatByteSize(declaredRomBytes)}, file is ${formatByteSize(rom.length)}.`
    );
  }

  return {
    title,
    cgbFlag,
    cgbMode,
    isCgb,
    cartridgeTypeCode,
    cartridgeType,
    romSizeCode,
    declaredRomBytes,
    actualRomBytes: rom.length,
    romSizeMatch,
    ramSizeCode,
    ramBytes,
    headerChecksum,
    computedHeaderChecksum: computedHeader,
    headerChecksumValid,
    globalChecksum,
    computedGlobalChecksum: computedGlobal,
    globalChecksumValid,
    sha256: sha256Hex(rom),
    warnings,
  };
}

function scanLamplitHints(romInput) {
  const rom = toBuffer(romInput);
  let writeAddr = 0; // E0 78: ldh [$FF78], a
  let readAddr = 0;  // F0 78: ldh a, [$FF78]
  let writeData = 0; // E0 79: ldh [$FF79], a
  let readData = 0;  // F0 79: ldh a, [$FF79]
  for (let i = 0; i + 1 < rom.length; i++) {
    const op = rom[i];
    const reg = rom[i + 1];
    if (op === 0xE0 && reg === 0x78) writeAddr++;
    else if (op === 0xF0 && reg === 0x78) readAddr++;
    else if (op === 0xE0 && reg === 0x79) writeData++;
    else if (op === 0xF0 && reg === 0x79) readData++;
  }
  return {
    writeAddr,
    readAddr,
    writeData,
    readData,
    total: writeAddr + readAddr + writeData + readData,
  };
}

// ---------------------------------------------------------------------------
// Light Table Parsing, Validation, Conversion, Diff
// ---------------------------------------------------------------------------

function validateTable(bytesInput) {
  const bytes = toUint8Array(bytesInput);
  const errors = [];
  const warnings = [];
  if (bytes.length !== TABLE_FULL_SIZE && bytes.length !== TABLE_SHORT_SIZE) {
    errors.push(`Invalid table size: ${bytes.length} bytes (expected ${TABLE_FULL_SIZE} full or ${TABLE_SHORT_SIZE} short)`);
    return { valid: false, errors, warnings };
  }
  const offset = bytes.length === TABLE_SHORT_SIZE ? 64 : 0;
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i];
    if (!Number.isInteger(v) || v < 0 || v > 255) {
      errors.push(`Byte at table address $${hexByte(TABLE_ADDR_SECOND + offset + i)} is not 0..255: ${v}`);
    }
  }
  const ctrl = bytes[bytes.length - 1];
  if ((ctrl & CONTROL_RESERVED_MASK) !== 0) {
    errors.push(`Invalid control byte $C3 = 0x${hexByte(ctrl)}: reserved bits 2..7 must be 0 (SPEC.md)`);
  }
  if (bytes.length === TABLE_SHORT_SIZE && (ctrl & CONTROL_USE_SECOND) !== 0) {
    warnings.push('Short 68-byte table has second-set bit (bit 1) set in $C3; $40..$7F will default to 0x00.');
  }
  if ((ctrl & CONTROL_LIGHT_ON) === 0) {
    warnings.push('Light is switched off in control byte $C3 (bit 0 is 0).');
  }
  return { valid: errors.length === 0, errors, warnings };
}

function normalizeTable(bytesInput) {
  const bytes = toUint8Array(bytesInput);
  const check = validateTable(bytes);
  if (!check.valid) throw new Error(check.errors.join('; '));
  const full = new Uint8Array(TABLE_FULL_SIZE);
  if (bytes.length === TABLE_SHORT_SIZE) {
    full.set(bytes, 64);
  } else {
    full.set(bytes, 0);
  }
  return full;
}

function markLocation(offset132) {
  const set = offset132 < 64 ? 'second' : 'first';
  const local = offset132 & 63;
  const bank = local < 32 ? 'bg' : 'sprite';
  const palette = (local & 31) >> 2;
  const color = local & 3;
  return { set, bank, palette, color, address: TABLE_ADDR_SECOND + offset132 };
}

function describeMark(m) {
  if (m === 0x00) return 'neutral';
  if (m === 0x0F) return 'plain';
  const glow = m >> 4;
  const block = m & 0x0F;
  const parts = [];
  if (glow) parts.push(`glow ${glow}`);
  if (block) parts.push(`block ${block}`);
  return parts.join(', ');
}

function countMarks(slice) {
  let glowing = 0;
  let blocking = 0;
  let glowAndBlock = 0;
  let plain = 0;
  let neutral = 0;
  for (let i = 0; i < slice.length; i++) {
    const m = slice[i];
    if (m === 0x00) neutral++;
    else if (m === 0x0F) plain++;
    else {
      const g = m >> 4;
      const b = m & 0x0F;
      if (g > 0 && b > 0) {
        glowing++;
        glowAndBlock++;
      } else if (g > 0) {
        glowing++;
      } else if (b > 0) {
        blocking++;
      }
    }
  }
  return { glowing, blocking, glowAndBlock, plain, neutral };
}

function summarizeTable(bytesInput, sourceSize = null) {
  const raw = toUint8Array(bytesInput);
  const validation = validateTable(raw);
  const full = validation.valid ? normalizeTable(raw) : null;
  if (!full) {
    return {
      sourceSize: sourceSize || raw.length,
      valid: false,
      errors: validation.errors,
      warnings: validation.warnings,
    };
  }
  const second = countMarks(full.subarray(0, 64));
  const first = countMarks(full.subarray(64, 128));
  const ambient = [full[128], full[129], full[130]];
  const control = full[131];
  const lightOn = Boolean(control & CONTROL_LIGHT_ON);
  const useSecondSet = Boolean(control & CONTROL_USE_SECOND);
  const secondHasData = full.subarray(0, 64).some((b) => b !== 0);
  const active = useSecondSet
    ? {
        glowing: first.glowing + second.glowing,
        blocking: first.blocking + second.blocking,
        glowAndBlock: first.glowAndBlock + second.glowAndBlock,
        plain: first.plain + second.plain,
        neutral: first.neutral + second.neutral,
      }
    : first;
  return {
    sourceSize: sourceSize || raw.length,
    valid: true,
    errors: [],
    warnings: validation.warnings,
    second,
    first,
    active,
    ambient,
    control,
    lightOn,
    useSecondSet,
    secondHasData,
    canShorten: !secondHasData && !useSecondSet,
  };
}

function stripCComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

// The kit's own names for whole bytes, as light.h and light.inc define them.
const LIGHT_NAMES = {
  LIGHT_PLAIN: 0x0F,
  LIGHT_OFF_ONE: 0,
  LIGHT_ON_ONE: 1,
  LIGHT_OFF_TWO: 2,
  LIGHT_ON_TWO: 3,
  LIGHT_ON: 3,
};

function evalLightExpr(expr, isAsm) {
  const raw = expr.trim();
  if (!raw) throw new Error('Empty numeric expression in light table');
  const tokens = raw.split(/\s*(\+|\|)\s*/);
  let total = 0;
  let op = '+';
  for (let i = 0; i < tokens.length; i++) {
    const term = tokens[i].trim();
    if (i % 2 === 1) {
      op = term;
      continue;
    }
    if (!term) throw new Error(`Invalid expression "${raw}"`);
    let val = null;
    if (Object.hasOwn(LIGHT_NAMES, term)) {
      val = LIGHT_NAMES[term];
    } else {
      let m;
      if ((m = /^LIGHT_GLOW\s*\(\s*(\d+|0x[0-9a-fA-F]+)\s*\)$/.exec(term))) {
        val = parseInt(m[1], 0) << 4;
      } else if ((m = /^LIGHT_BLOCK\s*\(\s*(\d+|0x[0-9a-fA-F]+)\s*\)$/.exec(term))) {
        val = parseInt(m[1], 0);
      } else if (isAsm && (m = /^LIGHT_GLOW\s*\*\s*(\d+|\$[0-9a-fA-F]+|0x[0-9a-fA-F]+)$/i.exec(term))) {
        val = parseAsmNum(m[1]) << 4;
      } else if (isAsm && (m = /^(\d+|\$[0-9a-fA-F]+|0x[0-9a-fA-F]+)\s*\*\s*LIGHT_GLOW$/i.exec(term))) {
        val = parseAsmNum(m[1]) << 4;
      } else if (isAsm && (m = /^LIGHT_BLOCK\s*\*\s*(\d+|\$[0-9a-fA-F]+|0x[0-9a-fA-F]+)$/i.exec(term))) {
        val = parseAsmNum(m[1]);
      } else if (isAsm && (m = /^(\d+|\$[0-9a-fA-F]+|0x[0-9a-fA-F]+)\s*\*\s*LIGHT_BLOCK$/i.exec(term))) {
        val = parseAsmNum(m[1]);
      } else if (/^0[xX][0-9a-fA-F]+$/.test(term)) {
        val = parseInt(term, 16);
      } else if (isAsm && /^\$[0-9a-fA-F]+$/.test(term)) {
        val = parseInt(term.slice(1), 16);
      } else if (isAsm && /^%[01]+$/.test(term)) {
        val = parseInt(term.slice(1), 2);
      } else if (/^\d+$/.test(term)) {
        val = parseInt(term, 10);
      }
    }
    if (val === null || !Number.isInteger(val)) {
      throw new Error(`Unsupported token "${term}" in light table expression "${raw}"`);
    }
    total = op === '|' ? (total | val) : (total + val);
  }
  if (!Number.isInteger(total) || total < 0 || total > 255) {
    throw new Error(`Table byte value out of range (0..255): "${raw}" -> ${total}`);
  }
  return total;
}

function parseAsmNum(token) {
  if (/^\$/.test(token)) return parseInt(token.slice(1), 16);
  if (/^0[xX]/.test(token)) return parseInt(token, 16);
  if (/^%/.test(token)) return parseInt(token.slice(1), 2);
  return parseInt(token, 10);
}

function parseGbdkTable(text) {
  const clean = stripCComments(text);
  const nameMatch = /\blight_table_t\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(clean);
  const name = nameMatch ? nameMatch[1] : null;
  const start = nameMatch ? clean.indexOf('{', nameMatch.index) : clean.indexOf('{');
  if (start === -1) throw new Error('GBDK light table header is missing initializer "{"');
  let depth = 0;
  let end = -1;
  for (let i = start; i < clean.length; i++) {
    if (clean[i] === '{') depth++;
    else if (clean[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error('GBDK light table header has unmatched "{"');
  const body = clean.slice(start + 1, end);
  // Remove braces and split on commas to extract every scalar entry in order.
  const tokens = body
    .replace(/[{}]/g, ',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (tokens.length !== TABLE_FULL_SIZE && tokens.length !== TABLE_SHORT_SIZE) {
    throw new Error(`GBDK light table contains ${tokens.length} entries (expected 132 or 68)`);
  }
  const bytes = new Uint8Array(tokens.length);
  for (let i = 0; i < tokens.length; i++) {
    bytes[i] = evalLightExpr(tokens[i], false);
  }
  const check = validateTable(bytes);
  if (!check.valid) throw new Error(check.errors.join('; '));
  return { bytes: normalizeTable(bytes), sourceFormat: 'gbdk', sourceSize: bytes.length, name };
}

function parseRgbdsTable(text) {
  const lines = text.split(/\r?\n/);
  let name = null;
  const vals = [];
  for (const rawLine of lines) {
    const line = rawLine.split(';')[0].trim();
    if (!line) continue;
    if (!name) {
      const lbl = /^([A-Za-z_][A-Za-z0-9_]*)::?\s*$/.exec(line);
      if (lbl && !/^(PUSHS|POPS)$/i.test(lbl[1])) name = lbl[1];
    }
    const dbMatch = /^(?:db|DB)\s+(.+)$/.exec(line);
    if (!dbMatch) continue;
    const parts = dbMatch[1].split(',');
    for (const part of parts) {
      if (!part.trim()) continue;
      vals.push(evalLightExpr(part, true));
    }
  }
  if (vals.length !== TABLE_FULL_SIZE && vals.length !== TABLE_SHORT_SIZE) {
    throw new Error(`RGBDS light table contains ${vals.length} bytes (expected 132 or 68)`);
  }
  const bytes = Uint8Array.from(vals);
  const check = validateTable(bytes);
  if (!check.valid) throw new Error(check.errors.join('; '));
  return { bytes: normalizeTable(bytes), sourceFormat: 'rgbds', sourceSize: bytes.length, name };
}

function parseJsonTable(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (err) {
    throw new Error(`Malformed table JSON: ${err.message}`);
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('Table JSON must be an object');
  }
  const name = typeof obj.name === 'string' && SAFE_IDENT_RE.test(obj.name) ? obj.name : null;
  let rawBytes;
  if (Array.isArray(obj.bytes)) {
    rawBytes = obj.bytes;
  } else if (Array.isArray(obj.second) && Array.isArray(obj.first) && Array.isArray(obj.ambient) && obj.control !== undefined) {
    const flatSecond = obj.second.flat();
    const flatFirst = obj.first.flat();
    if (flatSecond.length !== 64) throw new Error(`JSON table "second" must contain 64 marks (got ${flatSecond.length})`);
    if (flatFirst.length !== 64) throw new Error(`JSON table "first" must contain 64 marks (got ${flatFirst.length})`);
    if (obj.ambient.length !== 3) throw new Error(`JSON table "ambient" must contain 3 RGB values (got ${obj.ambient.length})`);
    rawBytes = [...flatSecond, ...flatFirst, ...obj.ambient, obj.control];
  } else {
    throw new Error('JSON table must provide { second, first, ambient, control } or { bytes }');
  }
  if (rawBytes.length !== TABLE_FULL_SIZE && rawBytes.length !== TABLE_SHORT_SIZE) {
    throw new Error(`JSON table contains ${rawBytes.length} bytes (expected 132 or 68)`);
  }
  const bytes = new Uint8Array(rawBytes.length);
  for (let i = 0; i < rawBytes.length; i++) {
    const v = rawBytes[i];
    if (!Number.isInteger(v) || v < 0 || v > 255) {
      throw new Error(`JSON table byte at index ${i} is invalid: ${JSON.stringify(v)} (expected integer 0..255)`);
    }
    bytes[i] = v;
  }
  const check = validateTable(bytes);
  if (!check.valid) throw new Error(check.errors.join('; '));
  return { bytes: normalizeTable(bytes), sourceFormat: 'json', sourceSize: bytes.length, name };
}

function parseTableInput(bufferOrString, filePath = '') {
  const ext = path.extname(filePath).toLowerCase();
  if (typeof bufferOrString === 'string') {
    const trimmed = bufferOrString.trim();
    if (ext === '.json' || trimmed.startsWith('{')) return parseJsonTable(bufferOrString);
    if (ext === '.h' || ext === '.c' || /\blight_table_t\b/.test(bufferOrString)) return parseGbdkTable(bufferOrString);
    if (ext === '.inc' || ext === '.asm' || ext === '.s' || /^\s*db\s+/im.test(bufferOrString)) return parseRgbdsTable(bufferOrString);
    throw new Error(`Could not detect light table format for "${filePath || '<input>'}"`);
  }
  const buf = toBuffer(bufferOrString);
  if (ext === '.json') return parseJsonTable(buf.toString('utf8'));
  if (ext === '.h' || ext === '.c') return parseGbdkTable(buf.toString('utf8'));
  if (ext === '.inc' || ext === '.asm' || ext === '.s') return parseRgbdsTable(buf.toString('utf8'));
  if (ext === '.table' || ext === '.bin') {
    const check = validateTable(buf);
    if (!check.valid) throw new Error(check.errors.join('; '));
    return {
      bytes: normalizeTable(buf),
      sourceFormat: buf.length === TABLE_SHORT_SIZE ? 'short' : 'table',
      sourceSize: buf.length,
      name: null,
    };
  }
  // Fallback sniff by content
  if (buf.length === TABLE_FULL_SIZE || buf.length === TABLE_SHORT_SIZE) {
    const asText = buf.toString('utf8').trim();
    if (!asText.startsWith('{')) {
      const check = validateTable(buf);
      if (!check.valid) throw new Error(check.errors.join('; '));
      return {
        bytes: normalizeTable(buf),
        sourceFormat: buf.length === TABLE_SHORT_SIZE ? 'short' : 'table',
        sourceSize: buf.length,
        name: null,
      };
    }
  }
  const text = buf.toString('utf8');
  return parseTableInput(text, filePath);
}

function readTableFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const parsed = parseTableInput(buf, filePath);
  if (!parsed.name) {
    parsed.name = sanitizeIdentifier(path.basename(filePath, path.extname(filePath)), 'my_light');
  }
  return parsed;
}

function formatTable(bytesInput, targetFormat, options = {}) {
  const full = normalizeTable(bytesInput);
  const fmt = String(targetFormat || '').toLowerCase();
  const name = options.name ? assertValidIdentifier(options.name, 'table name') : 'my_light';
  const who = (p) => (p < 8 ? `background ${p}` : `sprite ${p - 8}`);
  const amb = [full[128], full[129], full[130]];
  const ctrl = full[131];

  if (fmt === 'table' || fmt === 'full') {
    return Buffer.from(full);
  }
  if (fmt === 'short') {
    if (full.subarray(0, 64).some((b) => b !== 0)) {
      throw new Error('Cannot convert to 68-byte short .table: second set ($40..$7F) contains non-zero marks');
    }
    if ((ctrl & CONTROL_USE_SECOND) !== 0) {
      throw new Error('Cannot convert to 68-byte short .table: control byte $C3 has second-set bit (bit 1) set');
    }
    return Buffer.from(full.subarray(64, 132));
  }
  if (fmt === 'gbdk' || fmt === 'c' || fmt === 'h') {
    const rows = (from) =>
      Array.from({ length: 16 }, (_, p) => {
        const four = Array.from(full.subarray(from + p * 4, from + p * 4 + 4))
          .map((m) => `0x${hexByte(m)}`)
          .join(', ');
        return `        {${four}}, // ${who(p)}`;
      }).join('\n');
    const ctrlToken = ctrl === 3 ? 'LIGHT_ON' : `0x${hexByte(ctrl)}`;
    return (
      `// The light table "${name}", written by lamplit.js.\n` +
      `// One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much\n` +
      `// light it gives, the second how much it blocks. 0x80 is a lantern, 0x0A a wall, 0x00 nothing, 0x0F always plain.\n` +
      `// Include it in one .c file, after light.h.\n` +
      `const light_table_t ${name} = {\n` +
      `    { // Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.\n` +
      `${rows(0)}\n` +
      `    }, { // First set: everything else.\n` +
      `${rows(64)}\n` +
      `    },\n` +
      `    {${amb.join(', ')}}, // light that is everywhere: red, green, blue\n` +
      `    ${ctrlToken}\n` +
      `};\n`
    );
  }
  if (fmt === 'rgbds' || fmt === 'asm' || fmt === 'inc') {
    const rows = (from) =>
      Array.from({ length: 16 }, (_, p) => {
        const four = Array.from(full.subarray(from + p * 4, from + p * 4 + 4))
          .map((m) => `$${hexByte(m)}`)
          .join(', ');
        return `    db ${four} ; ${who(p)}`;
      }).join('\n');
    const ctrlToken = ctrl === 3 ? 'LIGHT_ON' : `$${hexByte(ctrl)}`;
    return (
      `; The light table "${name}", written by lamplit.js.\n` +
      `; One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much\n` +
      `; light it gives, the second how much it blocks. $80 is a lantern, $0A a wall, $00 nothing, $0F always plain.\n` +
      `; Include it once, after light.inc. It brings its own section, so it can stand at the top of your file.\n` +
      `; If ROM0 is full, change ROM0 below to ROMX, and switch to that bank before you call LightSet.\n` +
      `PUSHS\n` +
      `SECTION "Light table ${name}", ROM0\n` +
      `${name}::\n` +
      `    ; Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.\n` +
      `${rows(0)}\n` +
      `    ; First set: everything else.\n` +
      `${rows(64)}\n` +
      `    db ${amb.join(', ')} ; light that is everywhere: red, green, blue\n` +
      `    db ${ctrlToken}\n` +
      `POPS\n`
    );
  }
  if (fmt === 'json') {
    const grid = (from) =>
      Array.from({ length: 16 }, (_, p) => Array.from(full.subarray(from + p * 4, from + p * 4 + 4)));
    return (
      JSON.stringify(
        {
          format: TABLE_JSON_FORMAT,
          version: TABLE_JSON_VERSION,
          name,
          second: grid(0),
          first: grid(64),
          ambient: amb,
          control: ctrl,
        },
        null,
        2
      ) + '\n'
    );
  }
  throw new Error(`Unknown table format "${targetFormat}" (expected table, short, gbdk, rgbds, or json)`);
}

function diffTables(bytesA, bytesB) {
  const a = normalizeTable(bytesA);
  const b = normalizeTable(bytesB);
  const marks = [];
  for (let i = 0; i < 128; i++) {
    if (a[i] !== b[i]) {
      marks.push({ ...markLocation(i), from: a[i], to: b[i] });
    }
  }
  const ambientChanged = a[128] !== b[128] || a[129] !== b[129] || a[130] !== b[130];
  const ambient = ambientChanged
    ? { from: [a[128], a[129], a[130]], to: [b[128], b[129], b[130]] }
    : null;
  const control = a[131] !== b[131] ? { from: a[131], to: b[131] } : null;
  return {
    identical: marks.length === 0 && !ambient && !control,
    marks,
    ambient,
    control,
  };
}

function formatTableDiff(diff, labelA = 'a', labelB = 'b') {
  if (diff.identical) return `Tables are identical (${labelA} == ${labelB}).`;
  const lines = [`Differences (${labelA} -> ${labelB}):`];
  for (const m of diff.marks) {
    lines.push(
      `  ${m.set.padEnd(6)} ${m.bank.padEnd(6)} pal ${m.palette} color ${m.color} ($${hexByte(m.address)}): ` +
      `0x${hexByte(m.from)} (${describeMark(m.from)}) -> 0x${hexByte(m.to)} (${describeMark(m.to)})`
    );
  }
  if (diff.ambient) {
    lines.push(
      `  ambient ($C0..$C2): [${diff.ambient.from.join(', ')}] -> [${diff.ambient.to.join(', ')}]`
    );
  }
  if (diff.control) {
    lines.push(
      `  control ($C3):      0x${hexByte(diff.control.from)} -> 0x${hexByte(diff.control.to)}`
    );
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Emulator Helpers: inspect & preview
// ---------------------------------------------------------------------------

function parseKeyScript(spec) {
  if (!spec || !String(spec).trim()) return [];
  const entries = [];
  for (const part of String(spec).split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const pieces = trimmed.split(':');
    if (pieces.length !== 3) {
      throw new Error(`Invalid key entry "${trimmed}" (expected "from:to:KEY")`);
    }
    const from = Number(pieces[0]);
    const to = Number(pieces[1]);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) {
      throw new Error(`Invalid frame range in key entry "${trimmed}" (expected 0 <= from < to)`);
    }
    const keyNames = pieces[2]
      .split('+')
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean);
    if (!keyNames.length) throw new Error(`Missing key name in "${trimmed}"`);
    for (const k of keyNames) {
      if (!VALID_KEYS.has(k)) {
        throw new Error(`Unknown button "${k}" (expected one of ${[...VALID_KEYS].join(', ')})`);
      }
    }
    entries.push({ from, to, keys: keyNames });
  }
  return entries;
}

async function inspectRom(romPath, options = {}) {
  const frames = options.frames === undefined ? 60 : Number(options.frames);
  if (!Number.isInteger(frames) || frames < 0) {
    throw new Error(`--frames must be a non-negative integer (got "${options.frames}")`);
  }
  const rom = fs.readFileSync(romPath);
  const header = parseHeader(rom);
  const hints = scanLamplitHints(rom);

  let runtime = null;
  if (frames > 0 && rom.length >= 0x8000) {
    const core = await getLightCore();
    const gb = core({ light: true });
    try {
      gb.load(new Uint8Array(rom), 1);
      for (let i = 0; i < frames; i++) gb.frame();
      const rawTable = gb.getTable();
      const summary = summarizeTable(rawTable, rawTable.length);
      runtime = {
        framesRun: frames,
        isLit: Boolean(gb.isLit()),
        active: summary.active,
        first: summary.first,
        second: summary.second,
        ambient: summary.ambient,
        control: summary.control,
        useSecondSet: summary.useSecondSet,
      };
    } finally {
      gb.free();
    }
  }

  return {
    file: romPath,
    header,
    hints,
    runtime,
  };
}

function formatInspectReport(info) {
  const h = info.header;
  const lines = [
    `File:             ${info.file}`,
    `Title:            ${h.title || '(empty)'}`,
    `CGB Flag (0x143): 0x${hexByte(h.cgbFlag)} (${h.cgbMode})`,
    `Cartridge Type:   ${h.cartridgeType} (0x${hexByte(h.cartridgeTypeCode)})`,
    `ROM Size:         ${formatByteSize(h.actualRomBytes)} (header: ${formatByteSize(h.declaredRomBytes)}${h.romSizeMatch ? '' : ', MISMATCH'})`,
    `RAM Size:         ${formatByteSize(h.ramBytes)} (code 0x${hexByte(h.ramSizeCode)})`,
    `Header Checksum:  0x${hexByte(h.headerChecksum)} (${h.headerChecksumValid ? 'valid' : `INVALID, expected 0x${hexByte(h.computedHeaderChecksum)}`})`,
    `Global Checksum:  0x${hexWord(h.globalChecksum)} (${h.globalChecksumValid ? 'valid' : `mismatch, computed 0x${hexWord(h.computedGlobalChecksum)}`})`,
    `SHA-256:          ${h.sha256}`,
    `Lamplit Hints:    ${info.hints.total} opcode match(es) ($FF78 W:${info.hints.writeAddr} R:${info.hints.readAddr}, $FF79 W:${info.hints.writeData} R:${info.hints.readData})`,
  ];
  if (info.runtime) {
    const r = info.runtime;
    lines.push(
      `Live State (${r.framesRun} frames):`,
      `  Lit:            ${r.isLit ? 'yes' : 'no'}`,
      `  Active Marks:   ${r.active.glowing} glowing, ${r.active.blocking} blocking, ${r.active.plain} plain, ${r.active.neutral} neutral`,
      `  Second Set:     ${r.useSecondSet ? 'enabled' : 'disabled'} (bit 1 of $C3)`,
      `  Ambient RGB:    [${r.ambient.join(', ')}]`,
      `  Control ($C3):  0x${hexByte(r.control)}`
    );
  }
  for (const w of h.warnings) {
    lines.push(`WARNING: ${w}`);
  }
  return lines.join('\n');
}

function rgbaToRgb(rgba) {
  const rgb = Buffer.alloc(SCREEN_W * SCREEN_H * 3);
  for (let i = 0, o = 0; i < SCREEN_W * SCREEN_H; i++, o += 4) {
    rgb[i * 3] = rgba[o];
    rgb[i * 3 + 1] = rgba[o + 1];
    rgb[i * 3 + 2] = rgba[o + 2];
  }
  return rgb;
}

function composeSplitRgb(plainRgba, litRgba, splitX) {
  const rgb = Buffer.alloc(SCREEN_W * SCREEN_H * 3);
  for (let y = 0; y < SCREEN_H; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      const p = (y * SCREEN_W + x) * 4;
      const d = (y * SCREEN_W + x) * 3;
      if (splitX > 0 && splitX < SCREEN_W && x === splitX) {
        rgb[d] = 0xFF;
        rgb[d + 1] = 0xFF;
        rgb[d + 2] = 0xFF;
      } else if (x < splitX) {
        rgb[d] = plainRgba[p];
        rgb[d + 1] = plainRgba[p + 1];
        rgb[d + 2] = plainRgba[p + 2];
      } else {
        rgb[d] = litRgba[p];
        rgb[d + 1] = litRgba[p + 1];
        rgb[d + 2] = litRgba[p + 2];
      }
    }
  }
  return rgb;
}

async function renderPreview(romPath, outPath, options = {}) {
  const frames = options.frames === undefined ? 60 : Number(options.frames);
  if (!Number.isInteger(frames) || frames <= 0) {
    throw new Error(`--frames must be a positive integer (got "${options.frames}")`);
  }
  const mode = String(options.mode || 'lit').toLowerCase();
  if (!['lit', 'plain', 'split'].includes(mode)) {
    throw new Error(`--mode must be lit, plain, or split (got "${options.mode}")`);
  }
  const splitX = options.split === undefined ? Math.floor(SCREEN_W / 2) : Number(options.split);
  if (!Number.isInteger(splitX) || splitX < 0 || splitX > SCREEN_W) {
    throw new Error(`--split must be an integer between 0 and ${SCREEN_W} (got "${options.split}")`);
  }
  const keys = parseKeyScript(options.keys);
  const rom = fs.readFileSync(romPath);
  if (rom.length < 0x8000) {
    throw new Error(`ROM is too small (${rom.length} bytes; expected at least 32 KiB)`);
  }
  let extTable = null;
  if (options.tablePath) {
    extTable = readTableFile(options.tablePath).bytes;
  } else if (options.tableBytes) {
    extTable = normalizeTable(options.tableBytes);
  }

  const core = await getLightCore();
  const png = getPngCodec();
  const gb = core({ light: true });
  let rgb;
  let isLit = false;
  let tableUsed;
  try {
    gb.load(new Uint8Array(rom), 1);
    if (extTable) gb.setTable(extTable);
    for (let i = 0; i < frames; i++) {
      let mask = 0;
      for (const entry of keys) {
        if (i >= entry.from && i < entry.to) {
          for (const k of entry.keys) mask |= core[k];
        }
      }
      gb.setKeys(mask);
      gb.frame();
    }
    if (extTable) gb.setTable(extTable);
    tableUsed = gb.getTable();
    isLit = extTable ? Boolean(extTable[131] & CONTROL_LIGHT_ON) : Boolean(gb.isLit());
    // Keep the original frame, including colors drawn by the game, unless a file supplies a table.
    const litFrame = () => {
      if (!extTable) return gb.lit();
      return isLit ? gb.relight() : gb.plain();
    };
    const settledLit = mode === 'plain' ? null : litFrame();
    const plainRgba = mode === 'lit' ? null : gb.plain();
    if (mode === 'lit') rgb = rgbaToRgb(settledLit);
    else if (mode === 'plain') rgb = rgbaToRgb(plainRgba);
    else rgb = composeSplitRgb(plainRgba, settledLit, splitX);
  } finally {
    gb.free();
  }

  const pngBytes = png.write(SCREEN_W, SCREEN_H, rgb);
  if (outPath) atomicWriteFile(outPath, pngBytes);
  return {
    width: SCREEN_W,
    height: SCREEN_H,
    mode,
    splitX,
    frames,
    isLit,
    table: tableUsed,
    pngBytes,
    outPath,
  };
}

// ---------------------------------------------------------------------------
// Bundle v1 (.lamplit): create, verify, unpack
// ---------------------------------------------------------------------------

// The editor and player can only open finished games. Keep inspect useful for partial builds.
function checkBundleRom(rom, header) {
  if (rom.length < 0x8000 || rom.length > 0x800000) throw new Error('Bundle ROM must be between 32 KiB and 8 MiB');
  if (!header.headerChecksumValid || rom.subarray(0x104, 0x134).toString('hex') !== 'ceed6666cc0d000b03730083000c000d0008111f8889000edccc6ee6ddddd999bbbb67636e0eecccdddc999fbbb9333e') {
    throw new Error('Bundle requires a valid Game Boy header');
  }
}

function createBundle(romPath, tablePath = null, outPath = null, options = {}) {
  const rom = fs.readFileSync(romPath);
  const header = parseHeader(rom);
  checkBundleRom(rom, header);
  const rawName = options.name || path.basename(romPath, path.extname(romPath));
  const safeName = assertSafeBundleName(rawName);
  const bundle = {
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    name: safeName,
    title: header.title,
    cgb: header.cgbFlag,
    romSize: rom.length,
    romSha256: header.sha256,
    rom: rom.toString('base64'),
  };
  if (tablePath) {
    const parsed = readTableFile(tablePath);
    const tableBuf = Buffer.from(parsed.bytes);
    bundle.tableSize = tableBuf.length;
    bundle.tableSha256 = sha256Hex(tableBuf);
    bundle.table = tableBuf.toString('base64');
  }
  if (options.meta !== undefined) {
    if (!options.meta || typeof options.meta !== 'object' || Array.isArray(options.meta)) {
      throw new Error('Bundle meta must be a plain JSON object');
    }
    bundle.meta = options.meta;
  }
  const json = JSON.stringify(bundle, null, 2) + '\n';
  if (Buffer.byteLength(json) > MAX_BUNDLE_SIZE) throw new Error('Bundle exceeds 16 MiB');
  if (outPath) atomicWriteFile(outPath, json);
  return { bundle, json, warnings: header.warnings };
}

function verifyBundleObject(obj) {
  const errors = [];
  const warnings = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { valid: false, errors: ['Bundle root must be a JSON object'], warnings };
  }
  if (obj.format !== BUNDLE_FORMAT) {
    errors.push(`Invalid bundle format "${obj.format}" (expected "${BUNDLE_FORMAT}")`);
  }
  if (obj.version !== BUNDLE_VERSION) {
    errors.push(`Unsupported bundle version ${JSON.stringify(obj.version)} (expected ${BUNDLE_VERSION})`);
  }
  try {
    assertSafeBundleName(obj.name);
  } catch (err) {
    errors.push(err.message);
  }
  if (typeof obj.title !== 'string') {
    errors.push('Bundle "title" must be a string');
  }
  if (!Number.isInteger(obj.cgb) || obj.cgb < 0 || obj.cgb > 255) {
    errors.push('Bundle "cgb" must be an integer byte (0..255)');
  }
  if (!Number.isInteger(obj.romSize) || obj.romSize < 0x8000 || obj.romSize > 0x800000) {
    errors.push('Bundle "romSize" must be between 32 KiB and 8 MiB');
  }
  if (typeof obj.romSha256 !== 'string' || !SHA256_RE.test(obj.romSha256)) {
    errors.push('Bundle "romSha256" must be a 64-character lowercase hex SHA-256');
  }
  if (obj.meta !== undefined && (!obj.meta || typeof obj.meta !== 'object' || Array.isArray(obj.meta))) {
    errors.push('Bundle "meta" must be an object when present');
  }

  let romBuf = null;
  let header = null;
  try {
    romBuf = decodeStrictBase64(obj.rom, 'rom');
    if (romBuf.length !== obj.romSize) {
      errors.push(`ROM size mismatch: metadata says ${obj.romSize}, decoded ${romBuf.length}`);
    }
    const actualRomSha = sha256Hex(romBuf);
    if (typeof obj.romSha256 === 'string' && actualRomSha !== obj.romSha256) {
      errors.push(`ROM SHA-256 mismatch: metadata says ${obj.romSha256}, decoded ${actualRomSha}`);
    }
    header = parseHeader(romBuf);
    checkBundleRom(romBuf, header);
    if (Number.isInteger(obj.cgb) && obj.cgb !== header.cgbFlag) {
      errors.push(`CGB flag mismatch: metadata says 0x${hexByte(obj.cgb)}, ROM header has 0x${hexByte(header.cgbFlag)}`);
    }
    warnings.push(...header.warnings);
  } catch (err) {
    errors.push(err.message);
  }

  let tableBuf = null;
  const hasAnyTableField = obj.table !== undefined || obj.tableSize !== undefined || obj.tableSha256 !== undefined;
  if (hasAnyTableField) {
    if (obj.table === undefined || obj.tableSize === undefined || obj.tableSha256 === undefined) {
      errors.push('Bundle table metadata incomplete: provide table, tableSize, and tableSha256 together');
    } else {
      if (obj.tableSize !== TABLE_FULL_SIZE && obj.tableSize !== TABLE_SHORT_SIZE) {
        errors.push(`Invalid bundle tableSize ${JSON.stringify(obj.tableSize)} (expected 132 or 68)`);
      }
      if (typeof obj.tableSha256 !== 'string' || !SHA256_RE.test(obj.tableSha256)) {
        errors.push('Bundle "tableSha256" must be a 64-character lowercase hex SHA-256');
      }
      try {
        tableBuf = decodeStrictBase64(obj.table, 'table');
        if (tableBuf.length !== obj.tableSize) {
          errors.push(`Table size mismatch: metadata says ${obj.tableSize}, decoded ${tableBuf.length}`);
        }
        const actualTableSha = sha256Hex(tableBuf);
        if (typeof obj.tableSha256 === 'string' && actualTableSha !== obj.tableSha256) {
          errors.push(`Table SHA-256 mismatch: metadata says ${obj.tableSha256}, decoded ${actualTableSha}`);
        }
        const tCheck = validateTable(tableBuf);
        errors.push(...tCheck.errors);
        warnings.push(...tCheck.warnings);
      } catch (err) {
        errors.push(err.message);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    name: obj.name,
    title: obj.title,
    cgb: obj.cgb,
    rom: romBuf,
    table: tableBuf,
    header,
  };
}

function verifyBundleFile(bundlePath) {
  let obj;
  try {
    if (fs.statSync(bundlePath).size > MAX_BUNDLE_SIZE) {
      return { valid: false, errors: ['Bundle exceeds 16 MiB'], warnings: [] };
    }
    // File.text() in the editor and player discards an optional UTF-8 byte order mark.
    obj = JSON.parse(fs.readFileSync(bundlePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    return { valid: false, errors: [`Malformed bundle JSON: ${err.message}`], warnings: [] };
  }
  return verifyBundleObject(obj);
}

function unpackBundleFile(bundlePath, outDir) {
  const verified = verifyBundleFile(bundlePath);
  if (!verified.valid) {
    throw new Error(`Invalid bundle: ${verified.errors.join('; ')}`);
  }
  const safeName = assertSafeBundleName(verified.name);
  const resolvedDir = path.resolve(outDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const romOut = path.resolve(resolvedDir, `${safeName}.gbc`);
  if (path.dirname(romOut) !== resolvedDir) {
    throw new Error(`Refusing to write outside target directory: ${romOut}`);
  }
  atomicWriteFile(romOut, verified.rom);
  const written = { romPath: romOut, tablePath: null };
  if (verified.table) {
    const tableOut = path.resolve(resolvedDir, `${safeName}.table`);
    if (path.dirname(tableOut) !== resolvedDir) {
      throw new Error(`Refusing to write outside target directory: ${tableOut}`);
    }
    atomicWriteFile(tableOut, verified.table);
    written.tablePath = tableOut;
  }
  return { ...written, name: safeName, warnings: verified.warnings };
}

// ---------------------------------------------------------------------------
// Project Scaffolding: init
// ---------------------------------------------------------------------------

function makeStarterTable(name) {
  const bytes = new Uint8Array(TABLE_FULL_SIZE);
  // First set: bg pal 0 color 1 glows warm (0x80), color 2 blocks light (0x0A), color 3 neutral
  bytes[64 + 1] = 0x80;
  bytes[64 + 2] = 0x0A;
  // Ambient moonlit blue night
  bytes[128] = 9;
  bytes[129] = 12;
  bytes[130] = 26;
  // Control: light on + second set enabled
  bytes[131] = 3;
  return bytes;
}

function initProject(dirPath, options = {}) {
  const kit = String(options.kit || 'gbdk').toLowerCase();
  if (kit !== 'gbdk' && kit !== 'rgbds') {
    throw new Error(`--kit must be gbdk or rgbds (got "${options.kit}")`);
  }
  const targetDir = path.resolve(dirPath);
  if (fs.existsSync(targetDir)) {
    throw new Error(`Directory already exists: ${targetDir} (refusing to overwrite)`);
  }
  const baseName = path.basename(targetDir);
  const name = options.name ? assertValidIdentifier(options.name, 'project name') : sanitizeIdentifier(baseName, 'my_game');
  const lightName = `${name}_light`;
  const titleUpper = name.toUpperCase().replace(/_/g, ' ').slice(0, 15);
  const cliRel = path.relative(targetDir, __filename) || 'lamplit.js';
  const starterTable = makeStarterTable(lightName);

  fs.mkdirSync(targetDir, { recursive: true });
  const created = [];
  const write = (rel, data) => {
    const full = path.join(targetDir, rel);
    fs.writeFileSync(full, data);
    created.push(rel);
  };
  const copy = (srcRel, dstRel) => {
    const src = path.join(REPO_ROOT, srcRel);
    fs.copyFileSync(src, path.join(targetDir, dstRel));
    created.push(dstRel);
  };

  // REUSE-IgnoreStart
  if (kit === 'gbdk') {
    copy('kit/gbdk/light.c', 'light.c');
    copy('kit/gbdk/light.h', 'light.h');
    write(`${lightName}.h`, formatTable(starterTable, 'gbdk', { name: lightName }));
    write(
      'main.c',
      `// Starter live-light Game Boy Color project generated by lamplit.js.\n` +
      `// SPDX-License-Identifier: MIT\n` +
      `#include <gb/gb.h>\n` +
      `#include <gb/cgb.h>\n` +
      `#include <stdint.h>\n` +
      `#include "light.h"\n` +
      `#include "${lightName}.h"\n` +
      `\n` +
      `// Tile 0: floor (color 0), Tile 1: lamp (color 1), Tile 2: stone wall (color 2)\n` +
      `static const uint8_t tiles[3 * 16] = {\n` +
      `    0x00,0x00, 0x00,0x00, 0x00,0x00, 0x00,0x00, 0x00,0x00, 0x00,0x00, 0x00,0x00, 0x00,0x00,\n` +
      `    0x00,0x00, 0x3C,0x00, 0x7E,0x00, 0x7E,0x00, 0x7E,0x00, 0x7E,0x00, 0x3C,0x00, 0x00,0x00,\n` +
      `    0x00,0xFF, 0x00,0xFF, 0x00,0xFF, 0x00,0xFF, 0x00,0xFF, 0x00,0xFF, 0x00,0xFF, 0x00,0xFF\n` +
      `};\n` +
      `\n` +
      `static const palette_color_t bkg_pal[4] = {\n` +
      `    RGB(6, 7, 10),   // color 0: floor\n` +
      `    RGB(31, 24, 10), // color 1: warm lamp (glows)\n` +
      `    RGB(16, 16, 18), // color 2: stone wall (blocks light)\n` +
      `    RGB(28, 28, 30)  // color 3: highlight\n` +
      `};\n` +
      `\n` +
      `void main(void) {\n` +
      `    DISPLAY_OFF;\n` +
      `    set_bkg_data(0, 3, tiles);\n` +
      `    set_bkg_palette(0, 1, bkg_pal);\n` +
      `    fill_bkg_rect(0, 0, 20, 18, 0);\n` +
      `    // Draw two walls that cast soft shadows from the center lamp.\n` +
      `    fill_bkg_rect(6, 6, 1, 6, 2);\n` +
      `    fill_bkg_rect(13, 6, 1, 6, 2);\n` +
      `    set_bkg_tile_xy(9, 8, 1);\n` +
      `    light_set(&${lightName});\n` +
      `    SHOW_BKG;\n` +
      `    DISPLAY_ON;\n` +
      `    while (1) {\n` +
      `        vsync();\n` +
      `    }\n` +
      `}\n`
    );
    write(
      'Makefile',
      `# SPDX-License-Identifier: MIT\n` +
      `LCC ?= $(if $(GBDK_HOME),$(GBDK_HOME)/bin/lcc,lcc)\n` +
      `# After moving this folder, set LAMPLIT_CLI to the checkout's kit/lamplit.js.\n` +
      `LAMPLIT_CLI ?= ${cliRel}\n` +
      `LAMPLIT ?= node "$(LAMPLIT_CLI)"\n` +
      `.DELETE_ON_ERROR:\n` +
      `# generated/ holds replaceable preview and bundle outputs. Save edits elsewhere.\n` +
      `.PHONY: inspect preview bundle clean\n` +
      `ROM = ${name}.gbc\n` +
      `\n` +
      `$(ROM): main.c light.c light.h ${lightName}.h\n` +
      `\t"$(LCC)" -Wm-yC -Wm-yn"${titleUpper}" -o $@ main.c light.c\n` +
      `\n` +
      `inspect: $(ROM)\n` +
      `\t$(LAMPLIT) inspect $(ROM)\n` +
      `\n` +
      `preview: $(ROM)\n` +
      `\t$(LAMPLIT) preview $(ROM) --mode split -o generated/preview.png\n` +
      `\n` +
      `bundle: $(ROM)\n` +
      `\t$(LAMPLIT) bundle $(ROM) -o generated/${name}.lamplit\n` +
      `\n` +
      `clean:\n` +
      `\trm -f $(ROM) generated/preview.png generated/${name}.lamplit\n`
    );
  } else {
    copy('kit/rgbds/light.asm', 'light.asm');
    copy('kit/rgbds/light.inc', 'light.inc');
    copy('kit/rgbds/light_table.inc', 'light_table.inc');
    write(`${lightName}.inc`, formatTable(starterTable, 'rgbds', { name: lightName }));
    write(
      'main.asm',
      `; Starter live-light Game Boy Color project generated by lamplit.js.\n` +
      `; SPDX-License-Identifier: MIT\n` +
      `INCLUDE "light.inc"\n` +
      `INCLUDE "${lightName}.inc"\n` +
      `\n` +
      `DEF rLCDC EQU $FF40\n` +
      `DEF rLY   EQU $FF44\n` +
      `DEF rIE   EQU $FFFF\n` +
      `DEF rBCPS EQU $FF68\n` +
      `DEF rBCPD EQU $FF69\n` +
      `\n` +
      `SECTION "VBlank", ROM0[$40]\n` +
      `    reti\n` +
      `\n` +
      `SECTION "Header", ROM0[$100]\n` +
      `    nop\n` +
      `    jp Start\n` +
      `    ds $150 - @, 0\n` +
      `\n` +
      `SECTION "Main", ROM0\n` +
      `Start:\n` +
      `    di\n` +
      `    ld sp, $E000\n` +
      `.waitVBlank\n` +
      `    ldh a, [rLY]\n` +
      `    cp 144\n` +
      `    jr c, .waitVBlank\n` +
      `    xor a\n` +
      `    ldh [rLCDC], a\n` +
      `\n` +
      `    ; Copy 3 starter tiles (floor, lamp, wall) to VRAM $8000.\n` +
      `    ld de, Tiles\n` +
      `    ld hl, $8000\n` +
      `    ld bc, TilesEnd - Tiles\n` +
      `.copyTiles\n` +
      `    ld a, [de]\n` +
      `    inc de\n` +
      `    ld [hl+], a\n` +
      `    dec bc\n` +
      `    ld a, b\n` +
      `    or c\n` +
      `    jr nz, .copyTiles\n` +
      `\n` +
      `    ; Clear tilemap to floor (tile 0).\n` +
      `    ld hl, $9800\n` +
      `    ld bc, 32 * 18\n` +
      `.clearMap\n` +
      `    xor a\n` +
      `    ld [hl+], a\n` +
      `    dec bc\n` +
      `    ld a, b\n` +
      `    or c\n` +
      `    jr nz, .clearMap\n` +
      `\n` +
      `    ; Place a glowing lamp at (9, 8) and two walls casting shadows.\n` +
      `    ld a, 1\n` +
      `    ld [$9800 + 8 * 32 + 9], a\n` +
      `    ld a, 2\n` +
      `    ld hl, $9800 + 6 * 32 + 6\n` +
      `    ld de, 32\n` +
      `    ld b, 6\n` +
      `.leftWall\n` +
      `    ld [hl], a\n` +
      `    add hl, de\n` +
      `    dec b\n` +
      `    jr nz, .leftWall\n` +
      `    ld hl, $9800 + 6 * 32 + 13\n` +
      `    ld b, 6\n` +
      `.rightWall\n` +
      `    ld [hl], a\n` +
      `    add hl, de\n` +
      `    dec b\n` +
      `    jr nz, .rightWall\n` +
      `\n` +
      `    ; Load daytime background palette 0.\n` +
      `    ld a, $80\n` +
      `    ldh [rBCPS], a\n` +
      `    ld hl, Palette\n` +
      `    ld b, 8\n` +
      `.copyPal\n` +
      `    ld a, [hl+]\n` +
      `    ldh [rBCPD], a\n` +
      `    dec b\n` +
      `    jr nz, .copyPal\n` +
      `\n` +
      `    ; Hand the light table to the console.\n` +
      `    ld hl, ${lightName}\n` +
      `    call LightSet\n` +
      `\n` +
      `    ld a, $91\n` +
      `    ldh [rLCDC], a\n` +
      `    ld a, 1\n` +
      `    ldh [rIE], a\n` +
      `    ei\n` +
      `.loop\n` +
      `    halt\n` +
      `    nop\n` +
      `    jr .loop\n` +
      `\n` +
      `Tiles:\n` +
      `    ds 16, $00\n` +
      `    db $00,$00, $3C,$00, $7E,$00, $7E,$00, $7E,$00, $7E,$00, $3C,$00, $00,$00\n` +
      `    db $00,$FF, $00,$FF, $00,$FF, $00,$FF, $00,$FF, $00,$FF, $00,$FF, $00,$FF\n` +
      `TilesEnd:\n` +
      `\n` +
      `Palette:\n` +
      `    dw (10 << 10) | (7 << 5) | 6\n` +
      `    dw (10 << 10) | (24 << 5) | 31\n` +
      `    dw (18 << 10) | (16 << 5) | 16\n` +
      `    dw (30 << 10) | (28 << 5) | 28\n`
    );
    write(
      'Makefile',
      `# SPDX-License-Identifier: MIT\n` +
      `RGBDS ?=\n` +
      `# After moving this folder, set LAMPLIT_CLI to the checkout's kit/lamplit.js.\n` +
      `LAMPLIT_CLI ?= ${cliRel}\n` +
      `LAMPLIT ?= node "$(LAMPLIT_CLI)"\n` +
      `.DELETE_ON_ERROR:\n` +
      `# generated/ holds replaceable preview and bundle outputs. Save edits elsewhere.\n` +
      `.PHONY: inspect preview bundle clean\n` +
      `ROM = ${name}.gbc\n` +
      `\n` +
      `$(ROM): main.asm light.asm light.inc ${lightName}.inc\n` +
      `\t"$(RGBDS)rgbasm" -o main.o main.asm\n` +
      `\t"$(RGBDS)rgbasm" -o light.o light.asm\n` +
      `\t"$(RGBDS)rgblink" -o $@ main.o light.o\n` +
      `\t"$(RGBDS)rgbfix" -v -C -p 0xFF -t "${titleUpper}" $@\n` +
      `\n` +
      `inspect: $(ROM)\n` +
      `\t$(LAMPLIT) inspect $(ROM)\n` +
      `\n` +
      `preview: $(ROM)\n` +
      `\t$(LAMPLIT) preview $(ROM) --mode split -o generated/preview.png\n` +
      `\n` +
      `bundle: $(ROM)\n` +
      `\t$(LAMPLIT) bundle $(ROM) -o generated/${name}.lamplit\n` +
      `\n` +
      `clean:\n` +
      `\trm -f main.o light.o $(ROM) generated/preview.png generated/${name}.lamplit\n`
    );
  }
  write('README.md', [
    `# ${name}`,
    '',
    `From this folder, run \`make\` to build \`${name}.gbc\`. For a custom tool location, use`,
    kit === 'gbdk' ? '`make GBDK_HOME="/path to/gbdk"`.' : '`make RGBDS="/path to/rgbds/bin/"`.',
    '',
    '## Generated files',
    '',
    '`make preview` replaces `generated/preview.png`.',
    `\`make bundle\` replaces \`generated/${name}.lamplit\` with the ROM and its built-in lighting.`,
    'Keep editor downloads and original artwork outside `generated/`.',
    `\`make clean\` removes those two outputs and \`${name}.gbc\`${kit === 'rgbds' ? ', plus `main.o` and `light.o`' : ''}.`,
    '',
    'After moving this project, point Make at your copy of the CLI.',
    '',
    '```sh',
    'make LAMPLIT_CLI="/path to/Lamplit/kit/lamplit.js" inspect preview bundle',
    '```',
    '',
  ].join('\n'));
  // REUSE-IgnoreEnd

  return { dir: targetDir, kit, name, lightName, files: created };
}

// ---------------------------------------------------------------------------
// Argument Parsing & CLI Entry Point
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
    } else if (arg === '--json') {
      flags.json = true;
    } else if (arg === '-o' || arg === '--out') {
      if (i + 1 >= argv.length) throw new Error(`${arg} requires a value`);
      flags.out = argv[++i];
    } else if (arg.startsWith('--out=')) {
      flags.out = arg.slice(6);
    } else if (arg.startsWith('--') && arg.includes('=')) {
      const idx = arg.indexOf('=');
      flags[arg.slice(2, idx)] = arg.slice(idx + 1);
    } else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (i + 1 >= argv.length) throw new Error(`${arg} requires a value`);
      flags[key] = argv[++i];
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

const HELP_TEXT = `lamplit.js - Game Boy Color live-light developer CLI

Usage:
  lamplit.js inspect <game.gbc> [--frames N] [--json]
  lamplit.js table <file> [--to table|short|gbdk|rgbds|json] [--name my_light] [-o out]
  lamplit.js table diff <a.table> <b.table> [--json]
  lamplit.js preview <game.gbc> [--table file.table] [--frames N] [--keys "from:to:KEY,..."] [--mode lit|plain|split] [--split X] -o out.png
  lamplit.js bundle <game.gbc> [file.table] -o out.lamplit [--name my_game]
  lamplit.js bundle verify <file.lamplit> [--json]
  lamplit.js bundle unpack <file.lamplit> -o <dir>
  lamplit.js init <dir> [--kit gbdk|rgbds] [--name my_game]

Examples:
  node kit/lamplit.js inspect scenes/test-garden/glow.gbc
  node kit/lamplit.js table emulator/web/ucity-night.table --to gbdk --name ucity_light -o ucity_light.h
  node kit/lamplit.js preview scenes/lakeside-night/lakeside.gbc --mode split -o preview.png
  node kit/lamplit.js bundle scenes/test-garden/glow.gbc -o glow.lamplit
  node kit/lamplit.js init my-game --kit gbdk
`;

function formatTableSummary(summary, filePath, name) {
  const lines = [
    `File:         ${filePath}`,
    `Name:         ${name}`,
    `Source Size:  ${summary.sourceSize} bytes`,
    `Ambient RGB:  [${summary.ambient.join(', ')}]`,
    `Control ($C3): 0x${hexByte(summary.control)} (light ${summary.lightOn ? 'on' : 'off'}, second set ${summary.useSecondSet ? 'enabled' : 'disabled'})`,
    `First Set:    ${summary.first.glowing} glowing, ${summary.first.blocking} blocking, ${summary.first.plain} plain, ${summary.first.neutral} neutral`,
    `Second Set:   ${summary.second.glowing} glowing, ${summary.second.blocking} blocking, ${summary.second.plain} plain, ${summary.second.neutral} neutral`,
    `Short 68B OK: ${summary.canShorten ? 'yes' : 'no'}`,
  ];
  for (const w of summary.warnings) lines.push(`WARNING: ${w}`);
  return lines.join('\n');
}

async function runCli(argv) {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];
  if (flags.help || !cmd) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }

  if (cmd === 'inspect') {
    const romPath = positionals[1];
    if (!romPath) throw new Error('Usage: lamplit.js inspect <game.gbc> [--frames N] [--json]');
    const info = await inspectRom(romPath, { frames: flags.frames });
    if (flags.json) {
      process.stdout.write(JSON.stringify(info, null, 2) + '\n');
    } else {
      process.stdout.write(formatInspectReport(info) + '\n');
    }
    return 0;
  }

  if (cmd === 'table') {
    if (positionals[1] === 'diff') {
      const pathA = positionals[2];
      const pathB = positionals[3];
      if (!pathA || !pathB) throw new Error('Usage: lamplit.js table diff <a.table> <b.table> [--json]');
      const a = readTableFile(pathA);
      const b = readTableFile(pathB);
      const diff = diffTables(a.bytes, b.bytes);
      if (flags.json) {
        process.stdout.write(JSON.stringify(diff, null, 2) + '\n');
      } else {
        process.stdout.write(formatTableDiff(diff, pathA, pathB) + '\n');
      }
      return 0;
    }
    const tablePath = positionals[1];
    if (!tablePath) throw new Error('Usage: lamplit.js table <file> [--to table|short|gbdk|rgbds|json] [--name my_light] [-o out]');
    const parsed = readTableFile(tablePath);
    const outName = flags.name || parsed.name || 'my_light';
    if (flags.to) {
      const output = formatTable(parsed.bytes, flags.to, { name: outName });
      if (flags.out) {
        atomicWriteFile(flags.out, output);
        process.stdout.write(`Wrote ${flags.out} (${Buffer.isBuffer(output) ? output.length : Buffer.byteLength(output)} bytes, format: ${flags.to})\n`);
      } else if (Buffer.isBuffer(output)) {
        process.stdout.write(output);
      } else {
        process.stdout.write(output);
      }
      return 0;
    }
    const summary = summarizeTable(parsed.bytes, parsed.sourceSize);
    if (flags.json) {
      process.stdout.write(JSON.stringify({ file: tablePath, name: outName, sourceFormat: parsed.sourceFormat, ...summary }, null, 2) + '\n');
    } else {
      process.stdout.write(formatTableSummary(summary, tablePath, outName) + '\n');
    }
    return 0;
  }

  if (cmd === 'preview') {
    const romPath = positionals[1];
    if (!romPath || !flags.out) {
      throw new Error('Usage: lamplit.js preview <game.gbc> [--table file.table] [--frames N] [--keys "from:to:KEY,..."] [--mode lit|plain|split] [--split X] -o out.png');
    }
    const res = await renderPreview(romPath, flags.out, {
      tablePath: flags.table,
      frames: flags.frames,
      keys: flags.keys,
      mode: flags.mode,
      split: flags.split,
    });
    process.stdout.write(
      `Wrote ${res.outPath} (${res.width}x${res.height}, mode: ${res.mode}${res.mode === 'split' ? ` @ x=${res.splitX}` : ''}, frames: ${res.frames}, lit: ${res.isLit ? 'yes' : 'no'})\n`
    );
    return 0;
  }

  if (cmd === 'bundle') {
    const sub = positionals[1];
    if (sub === 'verify') {
      const bundlePath = positionals[2];
      if (!bundlePath) throw new Error('Usage: lamplit.js bundle verify <file.lamplit> [--json]');
      const res = verifyBundleFile(bundlePath);
      if (flags.json) {
        const out = {
          file: bundlePath,
          valid: res.valid,
          name: res.name,
          title: res.title,
          cgb: res.cgb,
          hasTable: Boolean(res.table),
          errors: res.errors,
          warnings: res.warnings,
        };
        process.stdout.write(JSON.stringify(out, null, 2) + '\n');
      } else if (res.valid) {
        process.stdout.write(
          `VALID bundle: ${bundlePath}\n` +
          `  Name:  ${res.name}\n` +
          `  Title: ${res.title || '(empty)'}\n` +
          `  CGB:   0x${hexByte(res.cgb)}\n` +
          `  ROM:   ${formatByteSize(res.rom.length)}\n` +
          `  Table: ${res.table ? `${res.table.length} bytes` : 'none'}\n` +
          res.warnings.map((w) => `  WARNING: ${w}\n`).join('')
        );
      } else {
        process.stderr.write(`INVALID bundle: ${bundlePath}\n` + res.errors.map((e) => `  ERROR: ${e}\n`).join(''));
      }
      return res.valid ? 0 : 1;
    }
    if (sub === 'unpack') {
      const bundlePath = positionals[2];
      if (!bundlePath || !flags.out) {
        throw new Error('Usage: lamplit.js bundle unpack <file.lamplit> -o <dir>');
      }
      const res = unpackBundleFile(bundlePath, flags.out);
      process.stdout.write(`Unpacked ROM: ${res.romPath}\n`);
      if (res.tablePath) process.stdout.write(`Unpacked Table: ${res.tablePath}\n`);
      return 0;
    }
    const romPath = positionals[1];
    const tablePath = positionals[2] || null;
    if (!romPath || !flags.out) {
      throw new Error('Usage: lamplit.js bundle <game.gbc> [file.table] -o out.lamplit [--name my_game]');
    }
    const { bundle, warnings } = createBundle(romPath, tablePath, flags.out, { name: flags.name });
    process.stdout.write(
      `Wrote ${flags.out} (${bundle.romSize}B ROM${bundle.table ? ` + ${bundle.tableSize}B table` : ''}, SHA-256 ${bundle.romSha256.slice(0, 12)}...)\n` +
      warnings.map((w) => `WARNING: ${w}\n`).join('')
    );
    return 0;
  }

  if (cmd === 'init') {
    const dir = positionals[1];
    if (!dir) throw new Error('Usage: lamplit.js init <dir> [--kit gbdk|rgbds] [--name my_game]');
    const res = initProject(dir, { kit: flags.kit, name: flags.name });
    process.stdout.write(
      `Created ${res.kit} project "${res.name}" in ${res.dir}\n` +
      res.files.map((f) => `  ${f}\n`).join('')
    );
    return 0;
  }

  throw new Error(`Unknown command "${cmd}". Run with --help for usage.`);
}

if (require.main === module) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
}

module.exports = {
  TABLE_FULL_SIZE,
  TABLE_SHORT_SIZE,
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  TABLE_JSON_FORMAT,
  TABLE_JSON_VERSION,
  parseHeader,
  scanLamplitHints,
  validateTable,
  normalizeTable,
  summarizeTable,
  parseTableInput,
  readTableFile,
  formatTable,
  diffTables,
  formatTableDiff,
  parseKeyScript,
  inspectRom,
  formatInspectReport,
  renderPreview,
  createBundle,
  verifyBundleObject,
  verifyBundleFile,
  unpackBundleFile,
  initProject,
  runCli,
};
