// test_lamplit.js: automated test suite for kit/lamplit.js.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('assert');
const { spawnSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lamplit = require('./lamplit.js');
const png = require('../baked/png.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(__dirname, 'lamplit.js');
const GLOW_ROM = path.join(REPO_ROOT, 'scenes/test-garden/glow.gbc');
const LAKESIDE_ROM = path.join(REPO_ROOT, 'scenes/lakeside-night/lakeside.gbc');
const UCITY_TABLE = path.join(REPO_ROOT, 'emulator/web/ucity-night.table');
const GARDEN_H = path.join(REPO_ROOT, 'kit/example/gbdk/garden_light.h');
const GARDEN_INC = path.join(REPO_ROOT, 'kit/example/rgbds/garden_light.inc');

function runCli(args, expectFail = false) {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  const { status, stdout, stderr, signal } = result;
  if (signal || status == null) throw new Error(`CLI stopped without an exit status (${signal})`);
  if (expectFail && status === 0) throw new Error(`Expected failure for args: ${args.join(' ')}`);
  if (!expectFail && status !== 0) throw new Error(`CLI failed (${args.join(' ')}):\n${stdout}\n${stderr}`);
  return { status, stdout, stderr };
}

function makeSyntheticRom({ title = 'TESTROM', cgb = 0x00, fixChecksum = true } = {}) {
  const rom = Buffer.alloc(0x8000, 0x00);
  rom.write(title.slice(0, 15), 0x134, 'ascii');
  rom[0x143] = cgb;
  rom[0x147] = 0x00; // ROM ONLY
  rom[0x148] = 0x00; // 32 KiB
  rom[0x149] = 0x00; // no RAM
  let hdr = 0;
  for (let i = 0x134; i <= 0x14C; i++) hdr = (hdr - rom[i] - 1) & 0xFF;
  rom[0x14D] = fixChecksum ? hdr : (hdr ^ 0x55);
  let glob = 0;
  for (let i = 0; i < rom.length; i++) {
    if (i === 0x14E || i === 0x14F) continue;
    glob = (glob + rom[i]) & 0xFFFF;
  }
  rom.writeUInt16BE(glob, 0x14E);
  return rom;
}

function meanRgbDiff(rgbA, rgbB) {
  let sum = 0;
  for (let i = 0; i < rgbA.length; i++) sum += Math.abs(rgbA[i] - rgbB[i]);
  return sum / rgbA.length;
}

function regionRgbDiff(rgbA, rgbB, xStart, xEnd, w, h) {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const o = (y * w + x) * 3;
      sum += Math.abs(rgbA[o] - rgbB[o]) + Math.abs(rgbA[o + 1] - rgbB[o + 1]) + Math.abs(rgbA[o + 2] - rgbB[o + 2]);
      count += 3;
    }
  }
  return sum / count;
}

async function runTests() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lamplit-cli-test-'));
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  };

  try {
    await check('help prints usage', async () => {
      const res = runCli(['--help']);
      assert.match(res.stdout, /inspect/);
      assert.match(res.stdout, /table/);
      assert.match(res.stdout, /preview/);
      assert.match(res.stdout, /bundle/);
      assert.match(res.stdout, /init/);
      for (const [, f] of res.stdout.matchAll(/(kit\/[\w./-]+\.(?:js|gbc|table))/g)) {
        assert.ok(fs.existsSync(path.join(REPO_ROOT, f)), `the help names ${f}, which isn't in the kit`);
      }
      assert.throws(() => runCli(['--help'], true), /Expected failure/);
    });

    await check('inspect glow.gbc reports live lighting state', async () => {
      const res = runCli(['inspect', GLOW_ROM, '--frames', '60', '--json']);
      const info = JSON.parse(res.stdout);
      assert.strictEqual(info.header.isCgb, true);
      assert.strictEqual(info.header.headerChecksumValid, true);
      assert.strictEqual(info.header.romSizeMatch, true);
      assert.strictEqual(info.header.warnings.length, 0);
      assert.ok(info.hints.total > 0, 'expected Lamplit register hints in glow.gbc');
      assert.strictEqual(info.runtime.isLit, true);
      assert.ok(info.runtime.active.glowing > 0, 'expected glowing marks in glow.gbc');
      assert.deepStrictEqual(info.runtime.ambient, [9, 12, 26]);
    });

    await check('inspect lakeside.gbc reports second set and live lighting', async () => {
      const res = runCli(['inspect', LAKESIDE_ROM, '--frames', '60']);
      assert.match(res.stdout, /Lit:\s+yes/);
      assert.match(res.stdout, /Second Set:\s+enabled/);
      assert.match(res.stdout, /Header Checksum:.*valid/);
    });

    await check('preview warns about a game without the Color flag', async () => {
      const rom = Buffer.from(fs.readFileSync(GLOW_ROM));
      rom[0x143] = 0;
      const gray = path.join(tmp, 'gray.gbc');
      fs.writeFileSync(gray, rom);
      assert.match(runCli(['preview', gray, '-o', path.join(tmp, 'gray.png')]).stdout, /WARNING: .*NOT marked CGB-compatible/);
      assert.doesNotMatch(runCli(['preview', GLOW_ROM, '-o', path.join(tmp, 'color.png')]).stdout, /WARNING/);
    });

    await check('inspect synthetic non-CGB bad-header ROM warns clearly', async () => {
      const badRom = path.join(tmp, 'bad.gbc');
      fs.writeFileSync(badRom, makeSyntheticRom({ title: 'OLDGAME', cgb: 0x00, fixChecksum: false }));
      const res = runCli(['inspect', badRom, '--frames', '0']);
      assert.match(res.stdout, /NOT marked CGB-compatible/);
      assert.match(res.stdout, /Header Checksum:.*INVALID/);
      assert.match(res.stdout, /-C/);
      assert.match(res.stdout, /-Wm-yC/);

      const tiny = path.join(tmp, 'tiny.gbc');
      fs.writeFileSync(tiny, Buffer.alloc(100));
      assert.match(runCli(['inspect', tiny], true).stderr, /ROM is too small/);
    });

    await check('table parses repo fixtures and converts losslessly across all formats', async () => {
      const gardenH = lamplit.readTableFile(GARDEN_H);
      const gardenInc = lamplit.readTableFile(GARDEN_INC);
      assert.deepStrictEqual(Buffer.from(gardenH.bytes), Buffer.from(gardenInc.bytes));

      // Write full 132-byte .table
      const fullPath = path.join(tmp, 'garden.table');
      runCli(['table', GARDEN_H, '--to', 'table', '-o', fullPath]);
      assert.strictEqual(fs.statSync(fullPath).size, 132);

      // .table -> .h -> .table
      const hPath = path.join(tmp, 'rt.h');
      const rtFromH = path.join(tmp, 'rt_h.table');
      runCli(['table', fullPath, '--to', 'gbdk', '--name', 'rt_light', '-o', hPath]);
      runCli(['table', hPath, '--to', 'table', '-o', rtFromH]);
      assert.deepStrictEqual(fs.readFileSync(rtFromH), fs.readFileSync(fullPath));

      // .table -> .inc -> .table
      const incPath = path.join(tmp, 'rt.inc');
      const rtFromInc = path.join(tmp, 'rt_inc.table');
      runCli(['table', fullPath, '--to', 'rgbds', '--name', 'rt_light', '-o', incPath]);
      runCli(['table', incPath, '--to', 'table', '-o', rtFromInc]);
      assert.deepStrictEqual(fs.readFileSync(rtFromInc), fs.readFileSync(fullPath));

      // .table -> .json -> .table
      const jsonPath = path.join(tmp, 'rt.json');
      const rtFromJson = path.join(tmp, 'rt_json.table');
      runCli(['table', fullPath, '--to', 'json', '--name', 'rt_light', '-o', jsonPath]);
      runCli(['table', jsonPath, '--to', 'table', '-o', rtFromJson]);
      assert.deepStrictEqual(fs.readFileSync(rtFromJson), fs.readFileSync(fullPath));

      // garden uses second set -> must refuse --to short
      assert.match(runCli(['table', fullPath, '--to', 'short', '-o', path.join(tmp, 'nope.table')], true).stderr, /Cannot convert to 68-byte/);
    });

    await check('table handles 68-byte short expansion and symbolic expressions', async () => {
      const expandedPath = path.join(tmp, 'ucity_full.table');
      const shortenedPath = path.join(tmp, 'ucity_short.table');
      runCli(['table', UCITY_TABLE, '--to', 'table', '-o', expandedPath]);
      const full = fs.readFileSync(expandedPath);
      assert.strictEqual(full.length, 132);
      assert.ok(full.subarray(0, 64).every((b) => b === 0));
      assert.deepStrictEqual(full.subarray(64), fs.readFileSync(UCITY_TABLE));

      runCli(['table', expandedPath, '--to', 'short', '-o', shortenedPath]);
      assert.deepStrictEqual(fs.readFileSync(shortenedPath), fs.readFileSync(UCITY_TABLE));

      // Summary CLI
      const summary = runCli(['table', UCITY_TABLE]);
      assert.match(summary.stdout, /Source Size:\s+68 bytes/);
      assert.match(summary.stdout, /Short 68B OK:\s+yes/);

      // Symbolic GBDK and RGBDS expressions
      const symH = path.join(tmp, 'sym.h');
      const linesH = [];
      for (let i = 0; i < 64; i++) linesH.push('0x00');
      linesH[0] = 'LIGHT_PLAIN';
      const firstH = Array(64).fill('0');
      firstH[1] = 'LIGHT_GLOW(8) + LIGHT_BLOCK(2)';
      fs.writeFileSync(
        symH,
        `const light_table_t sym_light = { {${linesH.join(',')}}, {${firstH.join(',')}}, {1,2,3}, LIGHT_ON };\n`
      );
      const parsedSymH = lamplit.readTableFile(symH);
      assert.strictEqual(parsedSymH.bytes[0], 0x0F);
      assert.strictEqual(parsedSymH.bytes[65], 0x82);
      assert.strictEqual(parsedSymH.bytes[131], 3);

      const symInc = path.join(tmp, 'sym.inc');
      const secondInc = Array(64).fill('$00');
      secondInc[2] = 'LIGHT_PLAIN';
      const firstInc = Array(64).fill('0');
      firstInc[3] = 'LIGHT_GLOW*5 + LIGHT_BLOCK*4';
      fs.writeFileSync(
        symInc,
        `sym_inc::\n  db ${secondInc.join(', ')}\n  db ${firstInc.join(', ')}\n  db 4, 5, 6\n  db LIGHT_ON\n`
      );
      const parsedSymInc = lamplit.readTableFile(symInc);
      assert.strictEqual(parsedSymInc.bytes[2], 0x0F);
      assert.strictEqual(parsedSymInc.bytes[67], 0x54);
      assert.deepStrictEqual([...parsedSymInc.bytes.subarray(128, 132)], [4, 5, 6, 3]);

      // Every name the kit gives a control byte, read from the kit's own files
      const control = (text, re) => [...text.matchAll(re)].map((m) => [m[1], Number(m[2])]);
      const inH = control(fs.readFileSync(path.join(__dirname, 'gbdk/light.h'), 'utf8'), /^#define (LIGHT_(?:ON|OFF)(?:_ONE|_TWO)?)\s+(\d+)/gm);
      const inInc = control(fs.readFileSync(path.join(__dirname, 'rgbds/light.inc'), 'utf8'), /^DEF (LIGHT_(?:ON|OFF)(?:_ONE|_TWO)?)\s+EQU (\d+)/gm);
      assert.strictEqual(inH.length, 5);
      assert.deepStrictEqual(inH, inInc);
      for (const [word, value] of inH) {
        fs.writeFileSync(symH, `const light_table_t t = { {${linesH.join(',')}}, {${firstH.join(',')}}, {1,2,3}, ${word} };\n`);
        assert.strictEqual(lamplit.readTableFile(symH).bytes[131], value, `${word} in C`);
        fs.writeFileSync(symInc, `t::\n  db ${secondInc.join(', ')}\n  db ${firstInc.join(', ')}\n  db 4, 5, 6, ${word}\n`);
        assert.strictEqual(lamplit.readTableFile(symInc).bytes[131], value, `${word} in assembly`);
      }
    });

    await check('table diff reports exact changes and rejects invalid sizes/control bytes', async () => {
      const aPath = path.join(tmp, 'a.table');
      const bPath = path.join(tmp, 'b.table');
      const a = lamplit.normalizeTable(fs.readFileSync(UCITY_TABLE));
      const b = new Uint8Array(a);
      b[64 + 2 * 4 + 1] = 0x90; // first bg pal 2 color 1
      b[128] = 20;
      b[131] = 3;
      fs.writeFileSync(aPath, a);
      fs.writeFileSync(bPath, b);

      const same = runCli(['table', 'diff', aPath, aPath]);
      assert.match(same.stdout, /identical/);

      const diffRes = runCli(['table', 'diff', aPath, bPath, '--json']);
      const diff = JSON.parse(diffRes.stdout);
      assert.strictEqual(diff.identical, false);
      assert.strictEqual(diff.marks.length, 1);
      assert.strictEqual(diff.marks[0].address, 0x89);
      assert.strictEqual(diff.marks[0].to, 0x90);
      assert.deepStrictEqual(diff.ambient.to, [20, 7, 15]);
      assert.deepStrictEqual(diff.control, { from: 1, to: 3 });

      const badSize = path.join(tmp, 'badsize.table');
      fs.writeFileSync(badSize, Buffer.alloc(70));
      assert.match(runCli(['table', badSize], true).stderr, /Invalid table size/);

      const badCtrl = path.join(tmp, 'badctrl.table');
      const bad = Buffer.alloc(132);
      bad[131] = 0x81; // reserved bit 7 set
      fs.writeFileSync(badCtrl, bad);
      assert.match(runCli(['table', badCtrl], true).stderr, /reserved bits/);
    });

    await check('preview renders valid 160x144 lit, plain, split, and external-table PNGs', async () => {
      const litPath = path.join(tmp, 'lit.png');
      const plainPath = path.join(tmp, 'plain.png');
      const splitPath = path.join(tmp, 'split.png');
      const extPath = path.join(tmp, 'ext.png');

      runCli(['preview', GLOW_ROM, '--frames', '40', '--mode', 'lit', '-o', litPath]);
      runCli(['preview', GLOW_ROM, '--frames', '40', '--mode', 'plain', '-o', plainPath]);
      runCli(['preview', GLOW_ROM, '--frames', '40', '--mode', 'split', '--split', '80', '--keys', '10:15:RIGHT', '-o', splitPath]);
      runCli(['preview', GLOW_ROM, '--frames', '40', '--table', UCITY_TABLE, '--mode', 'lit', '-o', extPath]);

      const lit = png.read(fs.readFileSync(litPath));
      const plain = png.read(fs.readFileSync(plainPath));
      const split = png.read(fs.readFileSync(splitPath));
      const ext = png.read(fs.readFileSync(extPath));

      for (const img of [lit, plain, split, ext]) {
        assert.strictEqual(img.width, 160);
        assert.strictEqual(img.height, 144);
      }
      assert.ok(meanRgbDiff(lit.rgb, plain.rgb) > 5, 'lit and plain previews must be visually distinct');
      assert.ok(meanRgbDiff(lit.rgb, ext.rgb) > 1, 'external table should visibly alter preview');

      // Verify split left matches plain and split right matches lit (for the same unmoved frame).
      const splitSamePath = path.join(tmp, 'split_same.png');
      runCli(['preview', GLOW_ROM, '--frames', '40', '--mode', 'split', '--split', '80', '-o', splitSamePath]);
      const splitSame = png.read(fs.readFileSync(splitSamePath));
      assert.strictEqual(regionRgbDiff(splitSame.rgb, plain.rgb, 0, 80, 160, 144), 0, 'left side of split must equal plain');
      assert.strictEqual(regionRgbDiff(splitSame.rgb, lit.rgb, 81, 160, 160, 144), 0, 'right side of split must equal lit');
      // Divider column at x=80 is pure white.
      assert.strictEqual(splitSame.rgb[80 * 3], 0xFF);
      assert.strictEqual(splitSame.rgb[80 * 3 + 1], 0xFF);
      assert.strictEqual(splitSame.rgb[80 * 3 + 2], 0xFF);

      // Invalid key name rejected
      assert.match(runCli(['preview', GLOW_ROM, '--keys', '1:2:TURBO', '-o', path.join(tmp, 'x.png')], true).stderr, /Unknown button/);
    });

    await check('4 and 8 MiB bundles with digit-leading editor labels verify', async () => {
      for (const sizeCode of [7, 8]) {
        const built = Buffer.alloc(32768 << sizeCode);
        fs.readFileSync(GLOW_ROM).copy(built);
        built[0x148] = sizeCode;
        let h = 0;
        for (let i = 0x134; i < 0x14d; i++) h = (h - built[i] - 1) & 255;
        built[0x14d] = h;
        built.writeUInt16BE(0, 0x14e);
        built.writeUInt16BE(built.reduce((sum, v) => sum + v, 0) & 65535, 0x14e);
        const file = path.join(tmp, 'size.gbc');
        fs.writeFileSync(file, built);
        const { bundle } = lamplit.createBundle(file, null, null, { name: '_2demo' });
        const verified = lamplit.verifyBundleObject(bundle);
        assert.ok(verified.valid, verified.errors.join(', '));
        assert.deepStrictEqual(verified.rom, built);
        built[0x14d] ^= 1;
        fs.writeFileSync(file, built);
        assert.throws(() => lamplit.createBundle(file), /valid Game Boy header/);
      }
    });

    await check('v1 ROM limits, header logo, and 16 MiB JSON file limit', async () => {
      const file = path.join(tmp, 'bounds.gbc');
      const game = fs.readFileSync(GLOW_ROM);
      for (const n of [0x7fff, 0x800001]) {
        const b = Buffer.alloc(n);
        game.copy(b);
        fs.writeFileSync(file, b);
        assert.throws(() => lamplit.createBundle(file), /between 32 KiB and 8 MiB/);
      }
      const wrongLogo = Buffer.from(game);
      wrongLogo[0x104] ^= 1;
      fs.writeFileSync(file, wrongLogo);
      assert.throws(() => lamplit.createBundle(file), /valid Game Boy header/);

      const target = path.join(tmp, 'bounds.lamplit');
      const { json } = lamplit.createBundle(GLOW_ROM);
      fs.writeFileSync(target, '\uFEFF' + json);
      assert.ok(lamplit.verifyBundleFile(target).valid, 'UTF-8 files with a byte order mark');
      const maxSize = 16 * 1024 * 1024;
      fs.writeFileSync(target, json + ' '.repeat(maxSize - Buffer.byteLength(json)));
      assert.ok(lamplit.verifyBundleFile(target).valid);
      fs.appendFileSync(target, ' ');
      assert.match(lamplit.verifyBundleFile(target).errors.join(' '), /16 MiB/);
    });

    await check('bundle create, verify, tamper rejection, path traversal rejection, and byte-exact unpack', async () => {
      const bundlePath = path.join(tmp, 'glow.lamplit');
      const unpackDir = path.join(tmp, 'unpacked');
      const expectedFullTable = lamplit.normalizeTable(fs.readFileSync(UCITY_TABLE));

      runCli(['bundle', GLOW_ROM, UCITY_TABLE, '--name', 'glow_demo', '-o', bundlePath]);
      const verifyOk = runCli(['bundle', 'verify', bundlePath, '--json']);
      const v = JSON.parse(verifyOk.stdout);
      assert.strictEqual(v.valid, true);
      assert.strictEqual(v.hasTable, true);
      assert.strictEqual(v.name, 'glow_demo');

      runCli(['bundle', 'unpack', bundlePath, '-o', unpackDir]);
      assert.deepStrictEqual(fs.readFileSync(path.join(unpackDir, 'glow_demo.gbc')), fs.readFileSync(GLOW_ROM));
      assert.deepStrictEqual(fs.readFileSync(path.join(unpackDir, 'glow_demo.table')), Buffer.from(expectedFullTable));

      // Verify schema matches shared v1 contract
      const rawObj = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
      assert.strictEqual(rawObj.format, 'lamplit-bundle');
      assert.strictEqual(rawObj.version, 1);
      assert.strictEqual(typeof rawObj.cgb, 'number');
      assert.strictEqual(rawObj.tableSize, 132);

      // Tampered ROM SHA-256 rejected
      const badSha = path.join(tmp, 'bad_sha.lamplit');
      fs.writeFileSync(badSha, JSON.stringify({ ...rawObj, romSha256: '0'.repeat(64) }));
      const failSha = runCli(['bundle', 'verify', badSha], true);
      assert.match(failSha.stderr, /SHA-256 mismatch/);

      // Tampered table SHA-256 rejected
      const badTableSha = path.join(tmp, 'bad_tsha.lamplit');
      fs.writeFileSync(badTableSha, JSON.stringify({ ...rawObj, tableSha256: 'f'.repeat(64) }));
      const failTSha = runCli(['bundle', 'verify', badTableSha], true);
      assert.match(failTSha.stderr, /Table SHA-256 mismatch/);

      // Path traversal name rejected
      const evilName = path.join(tmp, 'evil.lamplit');
      fs.writeFileSync(evilName, JSON.stringify({ ...rawObj, name: '../pwn' }));
      assert.match(runCli(['bundle', 'verify', evilName], true).stderr, /Unsafe bundle name/);
      assert.match(runCli(['bundle', 'unpack', evilName, '-o', path.join(tmp, 'evil_out')], true).stderr, /Unsafe bundle name/);

      // CGB mismatch rejected
      const badCgb = path.join(tmp, 'bad_cgb.lamplit');
      fs.writeFileSync(badCgb, JSON.stringify({ ...rawObj, cgb: 0x00 }));
      assert.match(runCli(['bundle', 'verify', badCgb], true).stderr, /CGB flag mismatch/);
    });

    for (const blank of [['--blank'], []]) await check(`init scaffolds gbdk and rgbds projects and refuses existing dir ${blank.length ? '(empty starter)' : '(from the first scene)'}`, async () => {
      const gbdkDir = path.join(tmp, 'proj-gbdk' + blank.length);
      const rgbdsDir = path.join(tmp, 'proj-rgbds' + blank.length);

      runCli(['init', gbdkDir, '--kit', 'gbdk', '--name', 'torch_quest', ...blank]);
      for (const f of ['light.c', 'light.h', 'torch_quest_light.h', 'main.c', 'Makefile']) {
        assert.ok(fs.existsSync(path.join(gbdkDir, f)), `missing ${f} in gbdk project`);
      }
      assert.deepStrictEqual(
        fs.readFileSync(path.join(gbdkDir, 'light.c')),
        fs.readFileSync(path.join(REPO_ROOT, 'kit/gbdk/light.c'))
      );
      // Generated table header parses cleanly back through our own parser!
      lamplit.readTableFile(path.join(gbdkDir, 'torch_quest_light.h'));
      const gbdkMk = fs.readFileSync(path.join(gbdkDir, 'Makefile'), 'utf8');
      assert.match(gbdkMk, /preview:/);
      assert.match(gbdkMk, /-Wm-yC/);

      runCli(['init', rgbdsDir, '--kit', 'rgbds', '--name', 'lantern_run', ...blank]);
      for (const f of ['light.asm', 'light.inc', 'light_table.inc', 'lantern_run_light.inc', 'main.asm', 'Makefile']) {
        assert.ok(fs.existsSync(path.join(rgbdsDir, f)), `missing ${f} in rgbds project`);
      }
      assert.deepStrictEqual(
        fs.readFileSync(path.join(rgbdsDir, 'light.asm')),
        fs.readFileSync(path.join(REPO_ROOT, 'kit/rgbds/light.asm'))
      );
      lamplit.readTableFile(path.join(rgbdsDir, 'lantern_run_light.inc'));
      const rgbdsMk = fs.readFileSync(path.join(rgbdsDir, 'Makefile'), 'utf8');
      assert.match(rgbdsMk, /preview:/);
      assert.match(rgbdsMk, /rgbfix.*-C/);

      const asm = fs.readFileSync(path.join(rgbdsDir, 'main.asm'), 'utf8');
      // The BC counter test overwrites A on every iteration.
      if (blank.length) assert.match(asm, /^\.clearMap\s+xor a\s+ld \[hl\+\], a/m);
      for (const mk of [gbdkMk, rgbdsMk]) {
        assert.match(mk, /^\.DELETE_ON_ERROR:$/m);
        assert.match(mk, /^LAMPLIT \?= node "\$\(LAMPLIT_CLI\)"$/m);
        assert.doesNotMatch(mk, /\brm\b.*\*/, 'clean must leave handwritten files alone');
      }

      for (const [dir, name, mk] of [[gbdkDir, 'torch_quest', gbdkMk], [rgbdsDir, 'lantern_run', rgbdsMk]]) {
        const guide = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
        const targets = `generated/preview.png generated/${name}.lamplit`;
        assert.ok(mk.includes('--mode split -o generated/preview.png'));
        assert.ok(mk.includes(`bundle $(ROM) -o generated/${name}.lamplit`));
        assert.ok(mk.includes(`$(ROM) ${targets}\n`));
        for (const file of targets.split(' ')) assert.ok(guide.includes(file));
      }

      // Refuse to overwrite existing dir
      assert.match(runCli(['init', gbdkDir, '--kit', 'gbdk'], true).stderr, /Directory already exists/);
    });

    console.log(`\n${passed} passed.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
