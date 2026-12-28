// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Unit tests for emulator/web/api.js against a mock WebAssembly module.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PIXELS = 160 * 144;
const apiSrc = fs.readFileSync(path.join(__dirname, 'api.js'), 'utf8');

function makeMock(overrides = {}) {
  const buf = new ArrayBuffer(2 * 1024 * 1024);
  const HEAPU8 = new Uint8Array(buf);
  const HEAPU32 = new Uint32Array(buf);
  // Reserve fixed static buffers for mock C side
  const SCREEN_PTR = 1024;
  const PIXELS_PTR = SCREEN_PTR + PIXELS * 4;
  const LABELS_PTR = PIXELS_PTR + PIXELS * 2;
  const TABLE_PTR = LABELS_PTR + PIXELS;
  const SETTLE_PTR = TABLE_PTR + 256;
  const SOUND_PTR = SETTLE_PTR + PIXELS * 4;
  const MEM_PTR = SOUND_PTR + 1024;
  let heapTop = (MEM_PTR + 0x10000 + 15) & ~15;

  const allocs = new Set();
  const calls = { new: 0, free: [], memory: [], render: 0, setTable: [], stateLoad: 0 };
  const machines = new Map();
  let nextMachine = 16;

  // Populate recognizable sentinel data in mock buffers
  HEAPU8.fill(0xAA, 0, 64); // Address 0 poison bytes — must never be returned!
  for (let i = 0; i < PIXELS * 4; i++) HEAPU8[SCREEN_PTR + i] = (i & 3) === 3 ? 255 : (i & 0x7f);
  const px16 = new Uint16Array(buf, PIXELS_PTR, PIXELS);
  px16.fill(0x001F); // pure red (r=31, g=0, b=0)
  HEAPU8.fill(7, LABELS_PTR, LABELS_PTR + PIXELS);
  HEAPU8.fill(0x42, TABLE_PTR, TABLE_PTR + 132);
  HEAPU8.fill(0x99, SETTLE_PTR, SETTLE_PTR + PIXELS * 4);
  for (let i = 0; i < 64; i++) HEAPU8[MEM_PTR + i] = i + 1;

  const M = {
    HEAPU8,
    HEAPU32,
    _malloc(n) {
      if (overrides.failMalloc) return 0;
      const ptr = heapTop;
      heapTop += Math.max(16, (n + 15) & ~15);
      allocs.add(ptr);
      return ptr;
    },
    _free(ptr) {
      if (!ptr) return;
      assert(allocs.has(ptr), `double or invalid _free(${ptr})`);
      allocs.delete(ptr);
    },
    _lc_new(light, sampleRate) {
      calls.new++;
      if (overrides.failNew) return 0;
      const id = nextMachine++;
      machines.set(id, { light: !!light, sampleRate, lit: !!light, tableValid: true });
      return id;
    },
    _lc_free(id) {
      calls.free.push(id);
      assert(machines.has(id), `double or invalid _lc_free(${id})`);
      machines.delete(id);
    },
    _lc_seed() {},
    _lc_load(id) { assert(machines.has(id)); },
    _lc_reset(id) { assert(machines.has(id)); },
    _lc_keys(id) { assert(machines.has(id)); },
    _lc_frame(id) { assert(machines.has(id)); return 0; },
    _lc_screen(id) { assert(machines.has(id)); return SCREEN_PTR; },
    _lc_is_lit(id) { assert(machines.has(id)); return machines.get(id).lit ? 1 : 0; },
    _lc_pixels(id) {
      assert(machines.has(id));
      if (overrides.nullLightPtrs) return 0;
      return machines.get(id).light ? PIXELS_PTR : 0;
    },
    _lc_labels(id) {
      assert(machines.has(id));
      if (overrides.nullLightPtrs) return 0;
      return machines.get(id).light ? LABELS_PTR : 0;
    },
    _lc_table(id) {
      assert(machines.has(id));
      if (overrides.nullLightPtrs) return 0;
      return machines.get(id).light ? TABLE_PTR : 0;
    },
    _lc_set_table(id, at, n) {
      assert(machines.has(id));
      calls.setTable.push([at, n]);
      if (at === 0 && n === 0) return 1;
      return (n === 132 || n === 68) ? 1 : 0;
    },
    _lc_settle(id) {
      assert(machines.has(id));
      if (overrides.nullLightPtrs) return 0;
      return machines.get(id).light ? SETTLE_PTR : 0;
    },
    _lc_memory(id, kind, sizePtr) {
      assert(machines.has(id));
      calls.memory.push(kind);
      if (typeof kind !== 'number' || kind < 0 || kind >= 6) {
        HEAPU32[sizePtr >> 2] = 0;
        return 0;
      }
      HEAPU32[sizePtr >> 2] = 64;
      return MEM_PTR;
    },
    _lc_sound(id) { assert(machines.has(id)); return SOUND_PTR; },
    _lc_sounds(id) { assert(machines.has(id)); return 4; },
    _lc_state_size(id) { assert(machines.has(id)); return 32; },
    _lc_save_state(id, to) { assert(machines.has(id)); HEAPU8.fill(0x5A, to, to + 32); },
    _lc_load_state(id) { assert(machines.has(id)); calls.stateLoad++; return 0; },
    _lc_battery_size(id) { assert(machines.has(id)); return overrides.batterySize ?? 16; },
    _lc_save_battery(id, to, n) { assert(machines.has(id)); HEAPU8.fill(0x7C, to, to + n); },
    _lc_load_battery(id) { assert(machines.has(id)); },
    _lc_render(colorsAt, labelsAt, tableAt, len) {
      calls.render++;
      if (overrides.throwRender) throw new Error('wasm trap');
      if (len !== 132 && len !== 68) return 0;
      return SETTLE_PTR;
    },
  };
  Object.assign(M, overrides.methods || {});

  const sandbox = {
    createLightModule: () => Promise.resolve(M),
    module: { exports: {} },
    Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, Float32Array,
    Error, Object,
  };
  vm.runInNewContext(apiSrc, sandbox);
  return { createLightCore: sandbox.module.exports, M, allocs, calls };
}

(async () => {
  // 1. Double-free guard and use-after-free protection
  {
    const { createLightCore, allocs, calls } = makeMock();
    const core = await createLightCore();
    const gb = core({ light: true });
    gb.free();
    gb.free(); // second call must be a safe no-op
    assert.strictEqual(calls.free.length, 1);
    for (const fn of [
      () => gb.frame(),
      () => gb.screen(),
      () => gb.pixels(),
      () => gb.labels(),
      () => gb.getTable(),
      () => gb.relight(),
      () => gb.memory('vram'),
      () => gb.saveState(),
      () => gb.reset(),
    ]) {
      assert.throws(fn, /Console was freed/);
    }
    assert.strictEqual(allocs.size, 0);
  }

  // 2. Constructor OOM failure throws clearly
  {
    const { createLightCore } = makeMock({ failNew: true });
    const core = await createLightCore();
    assert.throws(() => core({ light: true }), /Could not create emulator/);
  }

  // 3. {light: false} guards pixels(), labels(), getTable(), relight(), and plain()
  {
    const { createLightCore, allocs } = makeMock();
    const core = await createLightCore();
    const gb = core({ light: false });
    assert.strictEqual(gb.pixels(), null);
    assert.strictEqual(gb.labels(), null);
    assert.strictEqual(gb.getTable(), null);
    assert.strictEqual(gb.relight(), null);
    assert.strictEqual(gb.isLit(), false);
    const plain = gb.plain();
    const screen = gb.screen();
    assert.strictEqual(plain.length, PIXELS * 4);
    assert.deepStrictEqual(plain, new Uint8ClampedArray(screen));
    gb.free();
    assert.strictEqual(allocs.size, 0);
  }

  // 4. Even when {light: true}, NULL pointer from C returns null (never reads WASM address 0)
  {
    const { createLightCore, allocs } = makeMock({ nullLightPtrs: true });
    const core = await createLightCore();
    const gb = core({ light: true });
    assert.strictEqual(gb.pixels(), null);
    assert.strictEqual(gb.labels(), null);
    assert.strictEqual(gb.getTable(), null);
    assert.strictEqual(gb.relight(), null);
    assert.strictEqual(gb.plain(), null);
    gb.free();
    assert.strictEqual(allocs.size, 0);
  }

  // 5. {light: true} normal reads return copies of expected data
  {
    const { createLightCore, allocs } = makeMock();
    const core = await createLightCore();
    const gb = core({ light: true });
    const px = gb.pixels();
    assert.strictEqual(px.length, PIXELS);
    assert.strictEqual(px[0], 0x001F);
    const plain = gb.plain();
    assert.deepStrictEqual([plain[0], plain[1], plain[2], plain[3]], [255, 0, 0, 255]);
    assert.strictEqual(gb.labels()[0], 7);
    assert.strictEqual(gb.getTable()[0], 0x42);
    assert.strictEqual(gb.relight()[0], 0x99);
    gb.setTable(null);
    gb.setTable(new Uint8Array(68));
    assert.throws(() => gb.setTable(new Uint8Array(10)), /132 or 68 bytes/);
    gb.free();
    assert.strictEqual(allocs.size, 0);
  }

  // 6. memory(name) rejects unknown names and prototype keys explicitly without leaking
  {
    const { createLightCore, allocs, calls } = makeMock();
    const core = await createLightCore();
    const gb = core({ light: true });
    for (const [name, expectedKind] of [
      ['vram', 0], ['io', 1], ['oam', 2],
      ['backgroundPalettes', 3], ['spritePalettes', 4], ['rom', 5],
    ]) {
      const m = gb.memory(name);
      assert.strictEqual(m.length, 64);
      assert.strictEqual(m[0], 1);
      assert.strictEqual(calls.memory[calls.memory.length - 1], expectedKind);
    }
    const before = calls.memory.length;
    for (const bad of ['bogus', 'wram', 'toString', 'constructor', '__proto__', undefined, '']) {
      assert.throws(() => gb.memory(bad), /Unknown memory/);
    }
    assert.strictEqual(calls.memory.length, before);
    gb.free();
    assert.strictEqual(allocs.size, 0);
  }

  // 7. render() happy path, bad table, bad length, and try/finally free on .set() or WASM throw
  {
    const { createLightCore, allocs } = makeMock();
    const core = await createLightCore();
    const colors = new Uint16Array(PIXELS);
    const labels = new Uint8Array(PIXELS);
    const table = new Uint8Array(132);

    const rgba = core.render(colors, labels, table);
    assert.strictEqual(rgba.length, PIXELS * 4);
    assert.strictEqual(rgba[0], 0x99);
    assert.strictEqual(allocs.size, 0);

    // Bad table length -> throws & frees
    assert.throws(() => core.render(colors, labels, new Uint8Array(10)), /132 or 68 bytes/);
    assert.strictEqual(allocs.size, 0);

    // Short / wrong colors or labels length -> throws & frees
    assert.throws(() => core.render(new Uint16Array(10), labels, table), /Expected 23040 colors/);
    assert.throws(() => core.render(colors, new Uint8Array(10), table), /Expected 23040 labels/);
    assert.strictEqual(allocs.size, 0);

    // Hostile array-like whose element getter throws inside TypedArray.prototype.set() -> must free `at`!
    const throwingColors = { length: PIXELS };
    Object.defineProperty(throwingColors, 0, { get() { throw new Error('boom inside set'); } });
    assert.throws(() => core.render(throwingColors, labels, table), /boom inside set/);
    assert.strictEqual(allocs.size, 0);
  }

  // 8. render() frees buffer when _lc_render throws (e.g. WASM trap)
  {
    const { createLightCore, allocs } = makeMock({ throwRender: true });
    const core = await createLightCore();
    assert.throws(
      () => core.render(new Uint16Array(PIXELS), new Uint8Array(PIXELS), new Uint8Array(132)),
      /wasm trap/
    );
    assert.strictEqual(allocs.size, 0);
  }

  // 9. saveState / loadState / battery / setBattery / pass() cleanup on throw
  {
    const { createLightCore, allocs } = makeMock({ batterySize: 16 });
    const core = await createLightCore();
    const gb = core({ light: true });
    const st = gb.saveState();
    assert.strictEqual(st.length, 32);
    assert.strictEqual(st[0], 0x5A);
    assert.strictEqual(gb.loadState(st), true);
    const bat = gb.battery();
    assert.strictEqual(bat.length, 16);
    assert.strictEqual(bat[0], 0x7C);
    gb.setBattery(bat);
    const badBuf = { length: 16 };
    Object.defineProperty(badBuf, 0, { get() { throw new Error('boom in pass'); } });
    assert.throws(() => gb.loadState(badBuf), /boom in pass/);
    gb.free();
    assert.strictEqual(allocs.size, 0);
  }

  console.log('emulator/web/test_api.js: all 9 test groups passed (0 WASM leaks)');
})().catch(e => { console.error(e); process.exit(1); });
