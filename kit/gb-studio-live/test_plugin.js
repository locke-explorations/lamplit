#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// Automated verification for kit/gb-studio-live:
//   1. Validates plugin.json, engine/engine.json, and plugin directory layout.
//   2. Loads every events/event*.js module and exercises compile() + autoLabel()
//      against mock GB Studio 4.3.3 helpers (valid + edge cases).
//   3. Compiles engine/src/lamplit_live.c against a host MMIO mock + emulator/core/light.c
//      with gcc -Wall -Wextra -Werror -fsanitize=address,undefined and verifies
//      format-1 detection, zero-write stock guard, $C3 staging, two-set pause/resume,
//      plain $0F caption invariance, and bounds clamping.
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLUGIN_DIR = __dirname;
const REPO_ROOT = path.resolve(PLUGIN_DIR, '..', '..');

function makeMockHelpers() {
  const ops = [];
  let labelCounter = 1;
  let stackDepth = 0;

  const helpers = {
    _addComment: (text) => ops.push({ op: 'comment', text }),
    _stackPushConst: (value) => {
      stackDepth++;
      ops.push({ op: 'pushConst', value, sp: stackDepth });
    },
    _stackPushScriptValue: (value) => {
      stackDepth++;
      ops.push({ op: 'pushScriptValue', value, sp: stackDepth });
    },
    _callNative: (symbol) => ops.push({ op: 'callNative', symbol, sp: stackDepth }),
    _stackPop: (count) => {
      assert(count > 0 && stackDepth >= count, `stack underflow on pop(${count}) at sp=${stackDepth}`);
      stackDepth -= count;
      ops.push({ op: 'pop', count, sp: stackDepth });
    },
    _ifConst: (operator, variable, value, label, popNum) => {
      assert(stackDepth >= popNum, `stack underflow on ifConst pop(${popNum}) at sp=${stackDepth}`);
      stackDepth -= popNum;
      ops.push({ op: 'ifConst', operator, variable, value, label, popNum, sp: stackDepth });
    },
    _jump: (label) => ops.push({ op: 'jump', label, sp: stackDepth }),
    _label: (label) => ops.push({ op: 'label', label, sp: stackDepth }),
    getNextLabel: () => String(labelCounter++),
    compileEvents: (events) => {
      ops.push({ op: 'compileEvents', count: events.length, events, sp: stackDepth });
    },
  };

  return { helpers, ops, getStackDepth: () => stackDepth };
}

function evalScriptValue(node, vars = {}) {
  if (typeof node === 'number') return node;
  assert(node && typeof node === 'object', `expected scriptValue object, got ${typeof node}`);
  switch (node.type) {
    case 'number':
      return node.value;
    case 'variable':
      return vars[node.value] ?? 0;
    case 'min':
      return Math.min(evalScriptValue(node.valueA, vars), evalScriptValue(node.valueB, vars));
    case 'max':
      return Math.max(evalScriptValue(node.valueA, vars), evalScriptValue(node.valueB, vars));
    case 'add':
      return evalScriptValue(node.valueA, vars) + evalScriptValue(node.valueB, vars);
    case 'mul':
      return evalScriptValue(node.valueA, vars) * evalScriptValue(node.valueB, vars);
    default:
      throw new Error(`Unsupported scriptValue node type in mock: ${node.type}`);
  }
}

function validateManifest() {
  const manifestPath = path.join(PLUGIN_DIR, 'plugin.json');
  const engineMetaPath = path.join(PLUGIN_DIR, 'engine', 'engine.json');
  const bakedManifestPath = path.join(REPO_ROOT, 'baked', 'player', 'gbstudio', 'lamplit', 'plugin.json');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const engineMeta = JSON.parse(fs.readFileSync(engineMetaPath, 'utf8'));
  const bakedManifest = JSON.parse(fs.readFileSync(bakedManifestPath, 'utf8'));

  assert.strictEqual(manifest.id, 'lamplit_live');
  assert.notStrictEqual(manifest.id, bakedManifest.id, 'live plugin id must differ from baked plugin');
  assert.strictEqual(manifest.type, 'enginePlugin');
  assert.strictEqual(manifest.gbsVersion, '4.3.3');
  assert.strictEqual(manifest.license, 'MIT');
  for (const field of ['name', 'author', 'description', 'version', 'url']) {
    assert(typeof manifest[field] === 'string' && manifest[field].length > 0, `plugin.json missing ${field}`);
  }
  assert.strictEqual(engineMeta.version, '4.3.0-e1');

  for (const rel of [
    'LICENSE',
    'README.md',
    'engine/include/lamplit_live.h',
    'engine/src/lamplit_live.c',
  ]) {
    assert(fs.existsSync(path.join(PLUGIN_DIR, rel)), `missing ${rel}`);
  }
  console.log('ok: manifest and plugin layout (GB Studio 4.3.3 / 4.3.0-e1)');
}

function testEvents() {
  const eventsDir = path.join(PLUGIN_DIR, 'events');
  const files = fs.readdirSync(eventsDir).filter((f) => /^event.*\.js$/.test(f)).sort();
  assert.deepStrictEqual(files, [
    'eventLamplitLiveAmbient.js',
    'eventLamplitLiveBranch.js',
    'eventLamplitLiveControl.js',
    'eventLamplitLiveMark.js',
  ]);

  const seenIds = new Set();
  const mods = {};
  for (const file of files) {
    const mod = require(path.join(eventsDir, file));
    assert(typeof mod.id === 'string' && mod.id.startsWith('EVENT_LAMPLIT_LIVE_'), `${file}: bad id`);
    assert(!seenIds.has(mod.id), `${file}: duplicate id ${mod.id}`);
    seenIds.add(mod.id);
    assert(typeof mod.name === 'string' && mod.name.length > 0, `${file}: missing name`);
    assert(typeof mod.description === 'string' && mod.description.length > 0, `${file}: missing description`);
    assert(Array.isArray(mod.groups) && mod.groups.length > 0, `${file}: missing groups`);
    assert(Array.isArray(mod.fields) && mod.fields.length > 0, `${file}: missing fields`);
    assert(typeof mod.compile === 'function', `${file}: missing compile()`);
    mods[file] = mod;
  }

  // 1. eventLamplitLiveAmbient.js
  {
    const mod = mods['eventLamplitLiveAmbient.js'];
    let m = makeMockHelpers();
    mod.compile(
      { r: { type: 'number', value: 12 }, g: { type: 'number', value: 34 }, b: { type: 'number', value: 56 } },
      m.helpers
    );
    assert.strictEqual(m.getStackDepth(), 0);
    assert.deepStrictEqual(
      m.ops.filter((o) => o.op === 'pushScriptValue').map((o) => evalScriptValue(o.value)),
      [12, 34, 56]
    );
    assert.strictEqual(m.ops.find((o) => o.op === 'callNative').symbol, 'lamplit_live_vm_ambient');
    assert.strictEqual(m.ops.find((o) => o.op === 'pop').count, 3);

    // Clamping + variable edge cases
    m = makeMockHelpers();
    mod.compile(
      {
        r: { type: 'number', value: -10 },
        g: { type: 'number', value: 300 },
        b: { type: 'variable', value: 'V0' },
      },
      m.helpers
    );
    assert.strictEqual(m.getStackDepth(), 0);
    const pushed = m.ops.filter((o) => o.op === 'pushScriptValue').map((o) => o.value);
    assert.strictEqual(evalScriptValue(pushed[0]), 0);
    assert.strictEqual(evalScriptValue(pushed[1]), 255);
    assert.strictEqual(evalScriptValue(pushed[2], { V0: 500 }), 255);
    assert.strictEqual(evalScriptValue(pushed[2], { V0: -25 }), 0);
    assert.strictEqual(evalScriptValue(pushed[2], { V0: 128 }), 128);
    assert(mod.autoLabel((k) => k).includes('R r, G g, B b'));
  }

  // 2. eventLamplitLiveMark.js
  {
    const mod = mods['eventLamplitLiveMark.js'];
    const cases = [
      { target: 'bkg', set: 'first', palette: 0, color: 0, glow: 8, cover: 10, wantAddr: 0x80, wantMark: 0x8a },
      { target: 'sprite', set: 'first', palette: 7, color: 3, glow: 15, cover: 14, wantAddr: 0xbf, wantMark: 0xfe },
      { target: 'bkg', set: 'second', palette: 1, color: 1, glow: 10, cover: 0, wantAddr: 0x45, wantMark: 0xa0 },
      { target: 'sprite', set: 'second', palette: 2, color: 3, glow: 0, cover: 15, wantAddr: 0x6b, wantMark: 0x0e }, // cover capped at 14!
      { target: 'bkg', set: 'first', palette: 2, color: 1, plain: true, glow: 12, cover: 5, wantAddr: 0x89, wantMark: 0x0f },
      { target: 'sprite', set: 'second', palette: 99, color: -2, plain: false, glow: 99, cover: -3, wantAddr: 0x7c, wantMark: 0xf0 },
    ];
    for (const tc of cases) {
      const m = makeMockHelpers();
      mod.compile(
        {
          target: tc.target,
          set: tc.set,
          palette: { type: 'number', value: tc.palette },
          color: { type: 'number', value: tc.color },
          plain: tc.plain || false,
          glow: { type: 'number', value: tc.glow },
          cover: { type: 'number', value: tc.cover },
        },
        m.helpers
      );
      assert.strictEqual(m.getStackDepth(), 0);
      const pushed = m.ops.filter((o) => o.op === 'pushScriptValue').map((o) => evalScriptValue(o.value));
      assert.deepStrictEqual(pushed, [tc.wantAddr, tc.wantMark]);
      assert.strictEqual(m.ops.find((o) => o.op === 'callNative').symbol, 'lamplit_live_vm_mark');
      assert.strictEqual(m.ops.find((o) => o.op === 'pop').count, 2);
    }

    // Variable expression case
    const mv = makeMockHelpers();
    mod.compile(
      {
        target: 'sprite',
        set: 'second',
        palette: { type: 'variable', value: 'P' },
        color: { type: 'variable', value: 'C' },
        plain: false,
        glow: { type: 'variable', value: 'G' },
        cover: { type: 'variable', value: 'V' },
      },
      mv.helpers
    );
    const vp = mv.ops.filter((o) => o.op === 'pushScriptValue').map((o) => o.value);
    assert.strictEqual(evalScriptValue(vp[0], { P: 3, C: 2 }), 0x60 + 3 * 4 + 2);
    assert.strictEqual(evalScriptValue(vp[1], { G: 9, V: 15 }), (9 << 4) | 14);
    assert.strictEqual(evalScriptValue(vp[1], { G: -1, V: 99 }), 14);

    // Invalid target / set must throw
    assert.throws(() => mod.compile({ target: 'bad', set: 'first' }, makeMockHelpers().helpers));
    assert.throws(() => mod.compile({ target: 'bkg', set: 'third' }, makeMockHelpers().helpers));
    assert(mod.autoLabel((k) => (k === 'plain' ? true : k)).includes('Plain ($0F)'));
    assert(mod.autoLabel((k) => (k === 'plain' ? false : k)).includes('Glow glow Cover cover'));
  }

  // 3. eventLamplitLiveControl.js
  {
    const mod = mods['eventLamplitLiveControl.js'];
    for (const expected of [0, 1, 2, 3]) {
      for (const raw of [expected, String(expected)]) {
        const m = makeMockHelpers();
        mod.compile({ mode: raw }, m.helpers);
        assert.strictEqual(m.getStackDepth(), 0);
        assert.strictEqual(m.ops.find((o) => o.op === 'pushConst').value, expected);
        assert.strictEqual(m.ops.find((o) => o.op === 'callNative').symbol, 'lamplit_live_vm_control');
        assert.strictEqual(m.ops.find((o) => o.op === 'pop').count, 1);
      }
    }
    // Undefined defaults to 3 (Two-Set On)
    const md = makeMockHelpers();
    mod.compile({}, md.helpers);
    assert.strictEqual(md.ops.find((o) => o.op === 'pushConst').value, 3);
    assert.strictEqual(md.getStackDepth(), 0);

    // Invalid modes must throw (never silently clear bit 1!)
    for (const bad of [-1, 4, 1.5, NaN, '', 'bad', '4', true, {}]) {
      assert.throws(() => mod.compile({ mode: bad }, makeMockHelpers().helpers), `expected throw for mode=${String(bad)}`);
    }
    assert(mod.autoLabel(() => '2').includes('$02'));
  }

  // 4. eventLamplitLiveBranch.js
  {
    const mod = mods['eventLamplitLiveBranch.js'];
    const trueEv = [{ id: 't1', command: 'EVENT_PALETTE_SET_BACKGROUND' }];
    const falseEv = [{ id: 'f1', command: 'EVENT_PALETTE_SET_BACKGROUND' }];
    const m = makeMockHelpers();
    mod.compile({ true: trueEv, false: falseEv }, m.helpers);
    assert.strictEqual(m.getStackDepth(), 0);

    const names = m.ops.map((o) => o.op);
    assert.deepStrictEqual(names, [
      'comment',
      'pushConst',
      'callNative',
      'ifConst',
      'compileEvents',
      'jump',
      'label',
      'compileEvents',
      'label',
    ]);
    assert.strictEqual(m.ops[1].value, 0);
    assert.strictEqual(m.ops[2].symbol, 'lamplit_live_vm_found');
    assert.strictEqual(m.ops[3].operator, '.EQ');
    assert.strictEqual(m.ops[3].variable, '.ARG0');
    assert.strictEqual(m.ops[3].value, 0);
    assert.strictEqual(m.ops[3].popNum, 1);
    assert.strictEqual(m.ops[3].label, m.ops[6].label);
    assert.strictEqual(m.ops[5].label, m.ops[8].label);
    assert.notStrictEqual(m.ops[6].label, m.ops[8].label);
    assert.strictEqual(m.ops[4].events, trueEv);
    assert.strictEqual(m.ops[7].events, falseEv);
    assert.strictEqual(m.ops[4].sp, 0);
    assert.strictEqual(m.ops[7].sp, 0);

    // __disableElse drops false branch events
    const m2 = makeMockHelpers();
    mod.compile({ true: trueEv, false: falseEv, __disableElse: true }, m2.helpers);
    assert.strictEqual(m2.getStackDepth(), 0);
    assert.strictEqual(m2.ops[7].events.length, 0);
  }

  console.log(`ok: ${files.length} GB Studio 4.3.3 event plugins verified`);
}

function testCDriverWithEmulator() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lamplit-gbs-live-'));
  try {
    // Transform the real lamplit_live.c only inside tmp to observe every exact
    // MMIO read/write in sequence order, after first verifying the unmodified file compiles.
    const realSrc = fs.readFileSync(path.join(PLUGIN_DIR, 'engine', 'src', 'lamplit_live.c'), 'utf8');
    const instrumentedSrc = realSrc
      .replace(/LAMPLIT_LIVE_ADDR\s*=(?!=)\s*([^;]+);/g, 'host_write_addr($1);')
      .replace(/LAMPLIT_LIVE_DATA\s*=(?!=)\s*([^;]+);/g, 'host_write_data($1);')
      .replace(/\bLAMPLIT_LIVE_ADDR\b/g, 'host_read_addr()')
      .replace(/\bLAMPLIT_LIVE_DATA\b/g, 'host_read_data()');
    assert(instrumentedSrc !== realSrc, 'expected MMIO instrumentation replacements');

    const instrumentedHeader = `/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
#ifndef LAMPLIT_LIVE_HOST_MOCK_H
#define LAMPLIT_LIVE_HOST_MOCK_H
#include <stdint.h>

typedef struct {
    int16_t stack[8];
    int16_t *stack_ptr;
} SCRIPT_CTX;

#define FN_ARG0 (-1)
#define FN_ARG1 (-2)
#define FN_ARG2 (-3)
#define VM_REF_TO_PTR(idx) ((void *)(THIS->stack_ptr + (idx)))

uint8_t host_read_addr(void);
uint8_t host_read_data(void);
void host_write_addr(uint8_t v);
void host_write_data(uint8_t v);
#endif
`;
    fs.writeFileSync(path.join(tmp, 'lamplit_live_host_mock.h'), instrumentedHeader);
    fs.writeFileSync(path.join(tmp, 'lamplit_live_inst.c'), instrumentedSrc);

    const hostTest = `/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "lamplit_live.h"
#include "lamplit_live_host_mock.h"
#include "light.h"

void lamplit_live_vm_found(SCRIPT_CTX *THIS);
void lamplit_live_vm_ambient(SCRIPT_CTX *THIS);
void lamplit_live_vm_mark(SCRIPT_CTX *THIS);
void lamplit_live_vm_control(SCRIPT_CTX *THIS);

typedef struct {
    uint8_t reg; /* 0 = $FF78, 1 = $FF79 */
    uint8_t val;
    uint8_t table_addr;
} io_event_t;

static uint8_t g_ff78_read = 0x4C;
static uint8_t g_ff79_read = 0x01;
static uint8_t g_table_addr = 0x00;
static unsigned g_read_addr_count = 0;
static unsigned g_read_data_count = 0;
static unsigned g_write_count = 0;
static io_event_t g_writes[512];
static light_t *g_light = NULL;

static void mock_reset(uint8_t ff78, uint8_t ff79, light_t *l) {
    g_ff78_read = ff78;
    g_ff79_read = ff79;
    g_table_addr = 0x00;
    g_read_addr_count = 0;
    g_read_data_count = 0;
    g_write_count = 0;
    g_light = l;
    memset(g_writes, 0, sizeof(g_writes));
}

uint8_t host_read_addr(void) {
    g_read_addr_count++;
    return g_ff78_read;
}

uint8_t host_read_data(void) {
    g_read_data_count++;
    return g_ff79_read;
}

void host_write_addr(uint8_t v) {
    assert(g_write_count < 512);
    g_table_addr = v;
    g_writes[g_write_count].reg = 0;
    g_writes[g_write_count].val = v;
    g_writes[g_write_count].table_addr = v;
    g_write_count++;
}

void host_write_data(uint8_t v) {
    assert(g_write_count < 512);
    uint8_t addr = g_table_addr;
    g_writes[g_write_count].reg = 1;
    g_writes[g_write_count].val = v;
    g_writes[g_write_count].table_addr = addr;
    g_write_count++;
    if (g_light && g_ff78_read == 0x4C && g_ff79_read == 0x01) {
        light_write(g_light, addr, v);
    }
    g_table_addr = (uint8_t)(g_table_addr + 1u);
}

static uint16_t pack_rgb15(uint8_t r, uint8_t g, uint8_t b) {
    return (uint16_t)((r & 31u) | ((g & 31u) << 5) | ((b & 31u) << 10));
}

static void stock_rgb666(uint16_t c, uint8_t out[3]) {
    for (int q = 0; q < 3; q++, c >>= 5) {
        uint8_t ch = (uint8_t)(c & 31u);
        out[q] = (uint8_t)((ch << 1) | (ch >> 4));
    }
}

/* Synthetic 160x144 scene:
   - Identical-RGB lamp (pal 1 col 1, attr bit 4 = 1 => label 64 + 5 = 69) at x=24..39, y=40..55
   - Non-emissive wall (pal 1 col 1, attr bit 4 = 0 => label 5) at x=80..95, y=40..55
   - Plain ($0F) caption (pal 2 col 1, label 9) at x=20..100, y=120..131 */
static void draw_scene(light_t *l) {
    const uint16_t bg_col   = pack_rgb15(10, 12, 16);
    const uint16_t shared   = pack_rgb15(31, 24, 12); /* identical RGB for lamp & wall */
    const uint16_t cap_col  = pack_rgb15(28, 30, 31);
    for (unsigned y = 0; y < LIGHT_HEIGHT; y++) {
        for (unsigned x = 0; x < LIGHT_WIDTH; x++) {
            unsigned at = y * LIGHT_WIDTH + x;
            uint16_t col = bg_col;
            uint8_t label = 0; /* pal 0 col 0 */
            if (x >= 24 && x < 40 && y >= 40 && y < 56) {
                col = shared;
                label = 64u + 4u * 1u + 1u; /* attr bit 4 set -> Set 2 in two-set mode */
            } else if (x >= 80 && x < 96 && y >= 40 && y < 56) {
                col = shared;
                label = 4u * 1u + 1u;       /* attr bit 4 clear -> Set 1 */
            } else if (x >= 20 && x < 100 && y >= 120 && y < 132) {
                col = cap_col;
                label = 4u * 2u + 1u;       /* plain ($0F) caption */
            }
            light_pixel(l, at, col, label);
        }
    }
    light_vblank(l);
}

static void run_frames(light_t *l, int count) {
    for (int i = 0; i < count; i++) {
        light_next(l, 70224u);
        draw_scene(l);
    }
}

static void build_two_set_table(uint8_t table[132], uint8_t ctrl) {
    memset(table, 0, 132);
    /* Set 2 ($40..$7F): pal 1 col 1 (offset 5) glows 10 */
    table[5] = LAMPLIT_LIVE_GLOW(10);
    /* Set 2 plain caption pal 2 col 1 (offset 9) */
    table[9] = LAMPLIT_LIVE_PLAIN;
    /* Set 1 ($80..$BF -> offset 64..127): pal 1 col 1 (offset 64+5) is wall COVER(10) */
    table[64 + 5] = LAMPLIT_LIVE_COVER(10);
    /* Set 1 plain caption pal 2 col 1 (offset 64+9) */
    table[64 + 9] = LAMPLIT_LIVE_PLAIN;
    /* Ambient ($C0..$C2 -> offset 128..130): dark night blue */
    table[128] = 16;
    table[129] = 20;
    table[130] = 36;
    table[131] = ctrl;
}

static void test_detection_and_zero_write_guards(void) {
    uint8_t table132[132];
    uint8_t table68[68];
    build_two_set_table(table132, LAMPLIT_LIVE_CTRL_ON_TWO);
    memset(table68, 0, sizeof(table68));
    table68[67] = LAMPLIT_LIVE_CTRL_ON_ONE;

    SCRIPT_CTX ctx;
    memset(&ctx, 0, sizeof(ctx));

    /* Stock GBC ($FF/$FF): 0 writes, and $FF79 is not even read */
    mock_reset(0xFF, 0xFF, NULL);
    assert(lamplit_live_found() == 0);
    assert(g_read_addr_count == 1 && g_read_data_count == 0);
    assert(lamplit_live_set_table(table132) == 0);
    assert(lamplit_live_set_one(table68) == 0);
    assert(lamplit_live_set_mark(0x80, 0x55) == 0);
    assert(lamplit_live_set_ambient(10, 20, 30) == 0);
    assert(lamplit_live_set_control(3) == 0);

    ctx.stack[0] = 99; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_found(&ctx);
    assert(ctx.stack[0] == 0);
    ctx.stack[0] = 10; ctx.stack[1] = 20; ctx.stack[2] = 30; ctx.stack_ptr = &ctx.stack[3];
    lamplit_live_vm_ambient(&ctx);
    ctx.stack[0] = 0x80; ctx.stack[1] = 0x55; ctx.stack_ptr = &ctx.stack[2];
    lamplit_live_vm_mark(&ctx);
    ctx.stack[0] = 3; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_control(&ctx);
    assert(g_write_count == 0);

    /* Unsupported format ($4C/$02): 0 writes */
    mock_reset(0x4C, 0x02, NULL);
    assert(lamplit_live_found() == 0);
    assert(g_read_addr_count == 1 && g_read_data_count == 1);
    assert(lamplit_live_set_table(table132) == 0);
    assert(lamplit_live_set_one(table68) == 0);
    assert(lamplit_live_set_mark(0x80, 0x55) == 0);
    assert(lamplit_live_set_ambient(10, 20, 30) == 0);
    assert(lamplit_live_set_control(1) == 0);
    ctx.stack[0] = 99; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_found(&ctx);
    assert(ctx.stack[0] == 0);
    assert(g_write_count == 0);

    /* Unsupported format ($4C/$00): 0 writes */
    mock_reset(0x4C, 0x00, NULL);
    assert(lamplit_live_found() == 0);
    assert(g_write_count == 0);

    /* Null pointer guards */
    mock_reset(0x4C, 0x01, NULL);
    assert(lamplit_live_found() == 1);
    assert(lamplit_live_set_table(NULL) == 0);
    assert(lamplit_live_set_one(NULL) == 0);
    assert(g_write_count == 0);

    /* VM wrapper positive path + clamping + bounds rejection */
    ctx.stack[0] = 0; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_found(&ctx);
    assert(ctx.stack[0] == 1);

    mock_reset(0x4C, 0x01, NULL);
    ctx.stack[0] = -10; ctx.stack[1] = 300; ctx.stack[2] = 42; ctx.stack_ptr = &ctx.stack[3];
    lamplit_live_vm_ambient(&ctx);
    assert(g_write_count == 4);
    assert(g_writes[0].reg == 0 && g_writes[0].val == 0xC0);
    assert(g_writes[1].reg == 1 && g_writes[1].val == 0);
    assert(g_writes[2].reg == 1 && g_writes[2].val == 255);
    assert(g_writes[3].reg == 1 && g_writes[3].val == 42);

    mock_reset(0x4C, 0x01, NULL);
    assert(lamplit_live_set_mark(0x3F, 0x11) == 0);
    assert(lamplit_live_set_mark(0xC0, 0x11) == 0);
    ctx.stack[0] = 0x3F; ctx.stack[1] = 0x11; ctx.stack_ptr = &ctx.stack[2];
    lamplit_live_vm_mark(&ctx);
    ctx.stack[0] = 0xC0; ctx.stack[1] = 0x11; ctx.stack_ptr = &ctx.stack[2];
    lamplit_live_vm_mark(&ctx);
    ctx.stack[0] = -1; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_control(&ctx);
    ctx.stack[0] = 4; ctx.stack_ptr = &ctx.stack[1];
    lamplit_live_vm_control(&ctx);
    assert(g_write_count == 0);

    mock_reset(0x4C, 0x01, NULL);
    ctx.stack[0] = 0x45; ctx.stack[1] = 500; ctx.stack_ptr = &ctx.stack[2];
    lamplit_live_vm_mark(&ctx);
    assert(g_write_count == 2);
    assert(g_writes[0].reg == 0 && g_writes[0].val == 0x45);
    assert(g_writes[1].reg == 1 && g_writes[1].val == 255);

    puts("ok: format-1 detection, zero-write stock/unsupported guards, bounds clamping");
}

static void test_staging_order(void) {
    uint8_t table132[132];
    uint8_t table68[68];
    build_two_set_table(table132, LAMPLIT_LIVE_CTRL_ON_TWO);

    /* Two-set table staging: $C3=0x02 first, then $40..$C2, then $C3=0x03 last */
    mock_reset(0x4C, 0x01, NULL);
    assert(lamplit_live_set_table(table132) == 1);
    assert(g_write_count == 135); /* ($C3=2) + (ADDR $40) + 131 data + ($C3=3) */
    assert(g_writes[0].reg == 0 && g_writes[0].val == 0xC3);
    assert(g_writes[1].reg == 1 && g_writes[1].val == 0x02);
    assert(g_writes[2].reg == 0 && g_writes[2].val == 0x40);
    for (unsigned i = 0; i < 131; i++) {
        assert(g_writes[3 + i].reg == 1);
        assert(g_writes[3 + i].table_addr == (uint8_t)(0x40 + i));
        assert(g_writes[3 + i].val == table132[i]);
    }
    assert(g_writes[134].reg == 1 && g_writes[134].table_addr == 0xC3 && g_writes[134].val == 0x03);

    /* One-set table staging: $C3=0x00 first, then $80..$C2, then $C3=0x01 last */
    memset(table68, 0, sizeof(table68));
    table68[5] = LAMPLIT_LIVE_GLOW(7);
    table68[64] = 20; table68[65] = 30; table68[66] = 40;
    table68[67] = 0x03; /* caller erroneously set bit 1; set_one keeps bit 1 clear */
    mock_reset(0x4C, 0x01, NULL);
    assert(lamplit_live_set_one(table68) == 1);
    assert(g_write_count == 71); /* ($C3=0) + (ADDR $80) + 67 data + ($C3=1) */
    assert(g_writes[0].reg == 0 && g_writes[0].val == 0xC3);
    assert(g_writes[1].reg == 1 && g_writes[1].val == 0x00);
    assert(g_writes[2].reg == 0 && g_writes[2].val == 0x80);
    for (unsigned i = 0; i < 67; i++) {
        assert(g_writes[3 + i].reg == 1);
        assert(g_writes[3 + i].table_addr == (uint8_t)(0x80 + i));
        assert(g_writes[3 + i].val == table68[i]);
    }
    assert(g_writes[70].reg == 1 && g_writes[70].table_addr == 0xC3 && g_writes[70].val == 0x01);

    puts("ok: clean $C3 staging for 132-byte and 68-byte tables");
}

static void test_emulator_lifecycle(void) {
    uint8_t table132[132];
    uint8_t table68[68];
    build_two_set_table(table132, LAMPLIT_LIVE_CTRL_ON_TWO);

    /* Uninterrupted two-set reference */
    light_t *ref = light_new();
    mock_reset(0x4C, 0x01, ref);
    assert(lamplit_live_set_table(table132) == 1);
    run_frames(ref, 6);

    /* Two-set pause ($02) -> resume ($03) */
    light_t *dut = light_new();
    mock_reset(0x4C, 0x01, dut);
    assert(lamplit_live_set_table(table132) == 1);
    run_frames(dut, 4);
    assert(lamplit_live_set_control(LAMPLIT_LIVE_CTRL_OFF_TWO) == 1);
    run_frames(dut, 1);
    assert(!light_is_lit(dut));
    assert(lamplit_live_set_control(LAMPLIT_LIVE_CTRL_ON_TWO) == 1);
    run_frames(dut, 6);
    assert(light_is_lit(dut));
    assert(memcmp(light_picture(ref), light_picture(dut), LIGHT_PIXELS * 3) == 0);

    /* Lamp (attr bit 4 set, Set 2 GLOW(10)) is strictly brighter than identical-RGB wall (Set 1 COVER(10)) */
    const uint8_t *pic = light_picture(dut);
    const unsigned lamp_at = (48u * LIGHT_WIDTH + 32u) * 3u;
    const unsigned wall_at = (48u * LIGHT_WIDTH + 88u) * 3u;
    assert(pic[lamp_at] > pic[wall_at]);

    /* Plain ($0F) caption pixels are completely invariant to ambient RGB and nearby light!
       (Note: while light is on, light.c maps v=1024 through bright_table[192]=258 with 2x2 dither,
       which differs by up to 1 LSB from stock RGB555->RGB666 conversion.) */
    light_t *alt = light_new();
    uint8_t alt_table[132];
    build_two_set_table(alt_table, LAMPLIT_LIVE_CTRL_ON_TWO);
    alt_table[5] = 0;            /* lamp off */
    alt_table[128] = 255;        /* full daylight ambient */
    alt_table[129] = 255;
    alt_table[130] = 255;
    mock_reset(0x4C, 0x01, alt);
    assert(lamplit_live_set_table(alt_table) == 1);
    run_frames(alt, 6);
    const uint8_t *alt_pic = light_picture(alt);
    for (unsigned y = 120; y < 132; y++) {
        for (unsigned x = 20; x < 100; x++) {
            const unsigned at = (y * LIGHT_WIDTH + x) * 3u;
            assert(pic[at + 0] == alt_pic[at + 0]);
            assert(pic[at + 1] == alt_pic[at + 1]);
            assert(pic[at + 2] == alt_pic[at + 2]);
        }
    }
    /* Non-plain wall pixel changes dramatically between dark night and full daylight */
    assert(pic[wall_at] < alt_pic[wall_at]);
    light_free(alt);

    /* Negative control: clearing bit 1 ($00 -> $01) makes lamp lose Set 2 glow! */
    light_t *bug = light_new();
    mock_reset(0x4C, 0x01, bug);
    assert(lamplit_live_set_table(table132) == 1);
    run_frames(bug, 4);
    assert(lamplit_live_set_control(LAMPLIT_LIVE_CTRL_OFF_ONE) == 1);
    assert(lamplit_live_set_control(LAMPLIT_LIVE_CTRL_ON_ONE) == 1);
    run_frames(bug, 6);
    const uint8_t *bug_pic = light_picture(bug);
    assert(memcmp(light_picture(ref), bug_pic, LIGHT_PIXELS * 3) != 0);
    assert(bug_pic[lamp_at] == bug_pic[wall_at]);

    /* One-set mode via lamplit_live_set_one keeps bit 1 clear */
    memset(table68, 0, sizeof(table68));
    table68[5] = LAMPLIT_LIVE_COVER(10); /* Set 1 pal 1 col 1 */
    table68[64] = 16; table68[65] = 20; table68[66] = 36;
    table68[67] = LAMPLIT_LIVE_CTRL_ON_ONE;
    light_t *one = light_new();
    mock_reset(0x4C, 0x01, one);
    assert(lamplit_live_set_one(table68) == 1);
    run_frames(one, 6);
    const uint8_t *one_pic = light_picture(one);
    assert(one_pic[lamp_at] == one_pic[wall_at]);

    /* Stock GBC ($FF/$FF): 0 writes and exact unmodified output */
    light_t *stock = light_new();
    mock_reset(0xFF, 0xFF, stock);
    assert(lamplit_live_set_table(table132) == 0);
    assert(g_write_count == 0);
    run_frames(stock, 2);
    assert(!light_is_lit(stock));
    uint8_t want_wall[3];
    stock_rgb666(pack_rgb15(31, 24, 12), want_wall);
    assert(memcmp(light_picture(stock) + wall_at, want_wall, 3) == 0);

    light_free(ref);
    light_free(dut);
    light_free(bug);
    light_free(one);
    light_free(stock);
    puts("ok: emulator/core/light.c two-set pause/resume, negative control, plain $0F, one-set, stock fallback");
}

int main(void) {
    test_detection_and_zero_write_guards();
    test_staging_order();
    test_emulator_lifecycle();
    puts("all C/emulator checks passed");
    return 0;
}
`;
    fs.writeFileSync(path.join(tmp, 'host_test.c'), hostTest);

    const outBin = path.join(tmp, 'host_test');
    const cFlags = [
      '-O2',
      '-std=c99',
      '-Wall',
      '-Wextra',
      '-Werror',
      '-fsanitize=address,undefined',
      '-fno-sanitize-recover=all',
      '-DLAMPLIT_LIVE_HOST',
      `-I${tmp}`,
      `-I${path.join(PLUGIN_DIR, 'engine', 'include')}`,
      `-I${path.join(REPO_ROOT, 'emulator', 'core')}`,
    ];

    // First verify the UNMODIFIED real lamplit_live.c compiles cleanly under strict -Wall -Wextra -Werror!
    const rawHostHeader = `/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
#ifndef LAMPLIT_LIVE_HOST_MOCK_H
#define LAMPLIT_LIVE_HOST_MOCK_H
#include <stdint.h>
typedef struct { int16_t stack[8]; int16_t *stack_ptr; } SCRIPT_CTX;
#define FN_ARG0 (-1)
#define FN_ARG1 (-2)
#define FN_ARG2 (-3)
#define VM_REF_TO_PTR(idx) ((void *)(THIS->stack_ptr + (idx)))
static volatile uint8_t host_raw_addr, host_raw_data;
#define LAMPLIT_LIVE_ADDR host_raw_addr
#define LAMPLIT_LIVE_DATA host_raw_data
#endif
`;
    const rawDir = path.join(tmp, 'raw');
    fs.mkdirSync(rawDir);
    fs.writeFileSync(path.join(rawDir, 'lamplit_live_host_mock.h'), rawHostHeader);
    execFileSync(
      'gcc',
      [
        '-O2',
        '-std=c99',
        '-Wall',
        '-Wextra',
        '-Werror',
        '-DLAMPLIT_LIVE_HOST',
        `-I${rawDir}`,
        `-I${path.join(PLUGIN_DIR, 'engine', 'include')}`,
        '-c',
        path.join(PLUGIN_DIR, 'engine', 'src', 'lamplit_live.c'),
        '-o',
        path.join(rawDir, 'lamplit_live.o'),
      ],
      { stdio: 'inherit' }
    );
    console.log('ok: unmodified engine/src/lamplit_live.c compiles cleanly (-std=c99 -Wall -Wextra -Werror)');

    // Now compile and run the instrumented MMIO contract test against real emulator/core/light.c.
    execFileSync(
      'gcc',
      [
        ...cFlags,
        path.join(tmp, 'host_test.c'),
        path.join(tmp, 'lamplit_live_inst.c'),
        path.join(REPO_ROOT, 'emulator', 'core', 'light.c'),
        '-lm',
        '-o',
        outBin,
      ],
      { stdio: 'inherit' }
    );
    execFileSync(outBin, [], { stdio: 'inherit' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

validateManifest();
testEvents();
testCDriverWithEmulator();
console.log('all gb-studio-live checks passed');
