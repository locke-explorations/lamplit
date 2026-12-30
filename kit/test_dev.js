// test_dev.js: "lamplit.js dev", starting from a scene, build.bat and the setup check.
// Runs without GBDK or RGBDS, on a stand-in scene in a temporary folder. With them it also builds real projects:
//   RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_dev.js
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const lamplit = require('./lamplit.js');

const KIT = __dirname, CLI = path.join(KIT, 'lamplit.js');
const ROM = path.join(KIT, 'example/rgbds/garden.gbc');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lamplit dev '))); // a space in the path, on purpose
const open = new Set();
let passed = 0;
const check = async (name, fn) => { const say = await fn(); passed++; console.log(`  ok  ${name}${say ? ': ' + say : ''}`); };
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const cli = (args, env = {}) => spawnSync(process.execPath, [CLI, ...args], { cwd: tmp, encoding: 'utf8', env: { ...process.env, ...env } });

function ask(port, { method = 'GET', at = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: at, headers }, (res) => {
      const parts = []; res.on('data', (d) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
      res.on('error', reject);
    });
    req.on('error', reject); req.end(body);
  });
}
function listen(port) { // server-sent events, one at a time
  const got = [], waiting = [];
  const req = http.get({ host: '127.0.0.1', port, path: '/dev/events' }, (res) => {
    let text = ''; res.setEncoding('utf8');
    res.on('data', (d) => {
      text += d; let i;
      while ((i = text.indexOf('\n\n')) >= 0) {
        const block = text.slice(0, i); text = text.slice(i + 2);
        const m = /^event: (.+)\ndata: (.+)$/.exec(block); if (!m) continue;
        const e = { event: m[1], data: JSON.parse(m[2]) }; if (waiting.length) waiting.shift()(e); else got.push(e);
      }
    });
    res.on('error', () => {});
  });
  req.on('error', () => {});
  return {
    got, stop: () => req.destroy(),
    next: () => got.length ? Promise.resolve(got.shift()) : new Promise((go, no) => {
      const late = setTimeout(() => no(new Error('no event within 8 seconds')), 8000);
      waiting.push((e) => { clearTimeout(late); go(e); });
    }),
  };
}
const wait = (ms) => new Promise((go) => setTimeout(go, ms));
const dev = async (target, options = {}) => { const d = await lamplit.startDev(target, { interval: 60, ...options }); open.add(d); return d; };

/* a stand-in for kit/scenes: it uses everything a scene may use */
const scenes = path.join(tmp, 'scenes');
const table = (kit, name, ambient = 9) => { const b = new Uint8Array(132); b[65] = 0x80; b[66] = 0x0A; b.set([ambient, 12, 26, 3], 128); return lamplit.formatTable(b, kit, { name }); };
function standIn() {
  put(path.join(scenes, 'scenes.json'), JSON.stringify([{ id: 'small-fire', title: 'Small fire', line: 'One lamp that flickers.', controls: 'A: nothing' }, { id: '../evil' }]));
  const at = path.join(scenes, 'small-fire');
  fs.mkdirSync(path.join(at, 'art'), { recursive: true });
  const row = [0, 0, 0x3C, 0, 0x7E, 0, 0x7E, 0, 0x7E, 0, 0x7E, 0, 0x3C, 0, 0, 0];
  fs.writeFileSync(path.join(at, 'art/tiles.bin'), Buffer.from([...new Array(16).fill(0), ...row]));
  put(path.join(at, 'gbdk/small_fire_light.h'), table('gbdk', 'small_fire_light'));
  put(path.join(at, 'gbdk/main.c'), `// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include "light.h"
#include "effects.h"
#include "small_fire_light.h"
INCBIN(tiles, "../art/tiles.bin")
INCBIN_EXTERN(tiles)
static const palette_color_t colors[4] = {RGB(6, 7, 10), RGB(31, 24, 10), RGB(16, 16, 18), RGB(28, 28, 30)};
void main(void) {
    uint8_t clock = 0;
    DISPLAY_OFF; set_bkg_data(0, 2, tiles); set_bkg_palette(0, 1, colors);
    fill_bkg_rect(0, 0, 20, 18, 0); set_bkg_tile_xy(9, 8, 1);
    light_set(&small_fire_light); SHOW_BKG; DISPLAY_ON;
    while (1) { vsync(); light_mark(LIGHT_BKG(0, 1), light_wave(LIGHT_FIRE, clock++, small_fire_light.first[0][1])); }
}
`);
  put(path.join(at, 'gbdk/Makefile'), 'x.gbc: main.c\n\tlcc -Wm-yC -Wm-yn"X" -Wl-yt0x19 -o $@ main.c ../../../gbdk/light.c ../../../gbdk/effects.c\n');
  put(path.join(at, 'gbdk/x.gbc'), 'left over');
  put(path.join(at, 'rgbds/small_fire_light.inc'), table('rgbds', 'small_fire_light'));
  put(path.join(at, 'rgbds/main.asm'), `; SPDX-License-Identifier: MIT
INCLUDE "hardware.inc"
INCLUDE "light.inc"
INCLUDE "effects.inc"
INCLUDE "small_fire_light.inc"
SECTION "Header", ROM0[$100]
    nop
    jp Start
    ds $150 - @, 0
Start:
    di
.wait
    ldh a, [rLY]
    cp 144
    jr nz, .wait
    xor a
    ldh [rLCDC], a
    ld hl, small_fire_light
    call LightSet
    ld b, LIGHT_FIRE
    ld c, LIGHT_GLOW*9
    call LightWave
.stop
    jr .stop
Tiles: INCBIN "tiles.bin"
Again: INCBIN "../art/tiles.bin"
`);
  put(path.join(at, 'rgbds/Makefile'), 'x.gbc: main.asm\n\trgbasm -o light.o ../../../rgbds/light.asm\n\trgbasm -o effects.o ../../../rgbds/effects.asm\n');
}

/* a project that "builds" by copying a game, so that no toolchain is needed */
function pretend(name) {
  const at = path.join(tmp, name);
  fs.mkdirSync(at);
  fs.copyFileSync(ROM, path.join(at, 'base.bin'));
  put(path.join(at, 'main.c'), '1\n');
  put(path.join(at, `${name}_light.h`), table('gbdk', `${name}_light`));
  put(path.join(at, 'Makefile'), `ROM = ${name}.gbc\n$(ROM): main.c ${name}_light.h base.bin\n\t@if grep -q BROKEN main.c; then echo "main.c:1: something is wrong"; exit 1; fi\n\t@cat base.bin main.c ${name}_light.h > $@\n`);
  return at;
}

(async () => {
  try {
    standIn();

    await check('init from a scene: a project of its own, for both toolkits', async () => {
      for (const kit of ['gbdk', 'rgbds']) {
        const at = path.join(tmp, `my ${kit}`), ext = kit == 'gbdk' ? 'h' : 'inc', main = kit == 'gbdk' ? 'main.c' : 'main.asm';
        const res = cli(['init', at, '--scene', 'small-fire', '--kit', kit, '--name', 'glow_run'], { LAMPLIT_SCENES: scenes });
        assert.equal(res.status, 0, res.stderr);
        assert.match(res.stdout, /Next:\n {2}cd "my \w+"\n {2}(make|build\.bat)\n {2}(make dev|node ".*lamplit\.js" dev \. --open)/);
        const files = fs.readdirSync(at).sort();
        for (const f of [main, `glow_run_light.${ext}`, 'Makefile', 'build.bat', '.gitignore', 'README.md', 'art', ...kit == 'gbdk' ? ['light.c', 'light.h', 'effects.c', 'effects.h'] : ['light.asm', 'light.inc', 'effects.asm', 'effects.inc', 'hardware.inc']]) assert.ok(files.includes(f), `${kit}: no ${f} in ${files}`);
        assert.ok(!files.includes('x.gbc'), 'took a built file along');
        assert.equal(lamplit.readTableFile(path.join(at, `glow_run_light.${ext}`)).name, 'glow_run_light');
        assert.doesNotMatch(read(at, main), /\.\.\/|small_fire_light/);
        assert.match(read(at, 'README.md'), /Small fire/);
        const mk = read(at, 'Makefile'), bat = read(at, 'build.bat');
        assert.match(mk, /effects\.(c|asm)/); if (kit == 'gbdk') assert.match(mk, /-Wl-yt0x19/);
        assert.ok(bat.split('\n').slice(0, -1).every((l) => l.endsWith('\r')), 'build.bat needs CRLF');
        assert.match(bat, kit == 'gbdk' ? /"%LCC%" -Wm-yC .* -o "glow_run\.gbc" main\.c/ : /"%TOOLS%rgbfix" -v -C/);
      }
      assert.match(cli(['init', '--list'], { LAMPLIT_SCENES: scenes }).stdout, /^small-fire +Small fire: One lamp/);
      const bad = cli(['init', 'nope', '--scene', 'volcano'], { LAMPLIT_SCENES: scenes });
      assert.equal(bad.status, 1); assert.match(bad.stderr, /no scene "volcano"\. Choose from: small-fire\n/);
      assert.match(cli(['init', 'nope', '--scene', '../evil'], { LAMPLIT_SCENES: scenes }).stderr, /There is no scene/);
      assert.ok(!fs.existsSync(path.join(tmp, 'nope')), 'a mistake left a folder behind');
      assert.equal(cli(['init', 'blank', '--blank'], { LAMPLIT_SCENES: scenes }).status, 0);
      assert.match(read(tmp, 'blank/main.c'), /Starter live-light/);
    });

    await check('a missing toolchain says where to get it', async () => {
      const PATH = path.join(tmp, 'bin'); fs.mkdirSync(PATH);
      for (const f of ['sh', 'make', 'echo']) { const w = spawnSync('sh', ['-c', `command -v ${f}`], { encoding: 'utf8' }).stdout.trim(); if (w.startsWith('/')) fs.symlinkSync(w, path.join(PATH, f)); }
      for (const [kit, url] of [['gbdk', 'gbdk-2020/releases'], ['rgbds', 'rgbds.gbdev.io/install']]) {
        const res = spawnSync('make', [], { cwd: path.join(tmp, `my ${kit}`), encoding: 'utf8', env: { PATH } });
        assert.notEqual(res.status, 0); assert.ok(res.stdout.includes(url), res.stdout + res.stderr);
        assert.ok(res.stdout.includes(kit == 'gbdk' ? 'export GBDK_HOME=' : 'export RGBDS='));
      }
      const doctor = cli(['doctor'], { PATH, GBDK_HOME: '', RGBDS: '', LCC: '' });
      assert.equal(doctor.status, 1); assert.match(doctor.stdout, /missing {2}GBDK[^]*missing {2}RGBDS[^]*Not ready yet/);
      assert.match(cli(['inspect', 'nothing.gbc']).stderr, /Can't find "nothing\.gbc"/);
      assert.equal(cli(['--version']).stdout, '2.0.0\n');
    });

    const at = pretend('firefly'), d = await dev(at), P = d.port, H = `127.0.0.1:${P}`;
    const events = listen(P);
    await check('dev: the editor, the game and what it is called', async () => {
      assert.equal(d.url, `http://${H}/editor.html#dev`);
      const page = await ask(P, { at: '/editor.html' });
      assert.equal(page.status, 200); assert.deepEqual(page.body, fs.readFileSync(path.join(KIT, 'editor.html')));
      while (!JSON.parse((await ask(P, { at: '/dev/info' })).body).ready) await wait(50);
      await wait(300); events.got.length = 0; // the first build may end before or after this page listens
      const game = await ask(P, { at: '/dev/game.gbc' });
      assert.deepEqual(game.body, fs.readFileSync(path.join(at, 'firefly.gbc')));
      const info = await ask(P, { at: '/dev/info', headers: { Host: `localhost:${P}` } });
      assert.deepEqual(JSON.parse(info.body), { name: 'firefly', light: 'firefly_light', game: 'firefly.gbc', ready: true, kit: 'gbdk', file: 'firefly_light.h', version: '2.0.0', token: d.token });
      assert.equal(info.headers['access-control-allow-origin'], undefined);
      for (const where of ['/', '/editor.html', '/dev/info']) assert.equal((await ask(P, { at: where })).headers['x-frame-options'], 'DENY', where);
    });

    await check('dev: saving a source builds again, and a mistake shows', async () => {
      put(path.join(at, 'main.c'), 'BROKEN\n');
      let e = await events.next();
      assert.equal(e.event, 'build-failed'); assert.match(e.data.text, /something is wrong/);
      const late = listen(P); assert.equal((await late.next()).event, 'build-failed', 'a page opened later has to see it too'); late.stop();
      put(path.join(at, 'main.c'), '22\n');
      e = await events.next(); assert.equal(e.event, 'changed');
      assert.match(String((await ask(P, { at: '/dev/game.gbc' })).body.subarray(32768)), /^22\n/);
    });

    const good = { 'X-Lamplit-Token': d.token, Origin: `http://${H}` };
    const post = (headers, body, at = '/dev/table') => ask(P, { method: 'POST', at, headers, body });
    const file = path.join(at, 'firefly_light.h');
    await check('dev: a table goes into the project, the old one stays beside it, and the game is built again', async () => {
      const old = read(file), text = table('gbdk', 'firefly_light', 77);
      const res = await post(good, text);
      assert.equal(res.status, 200, String(res.body));
      assert.deepEqual(JSON.parse(res.body), { file: 'firefly_light.h', backup: 'firefly_light.h.bak', unused: true });
      assert.equal(read(file), text); assert.equal(read(file + '.bak'), old);
      assert.equal((await events.next()).event, 'changed');
      assert.equal(JSON.parse((await post(good, text)).body).backup, null);
      assert.equal(read(file + '.bak'), old, 'the same table again must not push the old one out');
    });

    await check('dev: refuses strangers and bad tables, and writes nothing then', async () => {
      const before = read(file), names = fs.readdirSync(at).sort(), text = table('gbdk', 'firefly_light', 200);
      for (const [say, headers, body, status, where] of [
        ['foreign Host', { ...good, Host: 'evil.example' }, text, 403],
        ['another port in Host', { ...good, Host: '127.0.0.1:1' }, text, 403],
        ['foreign Origin', { ...good, Origin: 'https://evil.example' }, text, 403],
        ['https Origin', { ...good, Origin: `https://${H}` }, text, 403],
        ['Origin null', { ...good, Origin: 'null' }, text, 403],
        ['no Origin', { 'X-Lamplit-Token': d.token }, text, 403],
        ['no token', { Origin: `http://${H}` }, text, 403],
        ['wrong token', { ...good, 'X-Lamplit-Token': '0'.repeat(48) }, text, 403],
        ['too big', good, 'x'.repeat(300000), 413],
        ['not a table', good, 'int main;', 400],
        ['another name', good, table('gbdk', 'other_light'), 400],
        ['the other toolkit', good, text, 409, '/dev/table?kit=rgbds'],
      ]) { const res = await post(headers, body, where); assert.equal(res.status, status, `${say}: ${res.status} ${res.body}`); }
      // Without a length in the header, it has to count for itself
      const chunked = await new Promise((resolve) => {
        const req = http.request({ host: '127.0.0.1', port: P, method: 'POST', path: '/dev/table', headers: { ...good, 'Transfer-Encoding': 'chunked' } }, (res) => { resolve(res.statusCode); res.resume(); });
        req.on('error', () => {}); for (let i = 0; i < 6; i++) req.write('x'.repeat(60000)); req.end();
      });
      assert.equal(chunked, 413);
      for (const h of [{ Host: 'evil.example' }, { Origin: 'https://evil.example' }]) assert.equal((await ask(P, { at: '/dev/info', headers: h })).status, 403);
      assert.equal(read(file), before); assert.deepEqual(fs.readdirSync(at).sort(), names);
      assert.equal(events.got.length, 0);
    });

    await check('dev: serves the editor and the scenes, and nothing else', async () => {
      const s = await dev(at, { scenesDir: scenes, make: false });
      fs.symlinkSync(path.join(at, 'main.c'), path.join(scenes, 'link.c'));
      put(path.join(tmp, 'scenes-secret/a.json'), '{}');
      const raw = (line) => new Promise((go, no) => { // http.get would tidy the path
        const c = net.connect(s.port, '127.0.0.1', () => c.end(`GET ${line} HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nConnection: close\r\n\r\n`));
        let t = ''; c.on('data', (b) => { t += b; }); c.on('end', () => go(+t.split(' ')[1])); c.on('error', no);
      });
      assert.equal(await raw('/scenes/scenes.json'), 200);
      assert.equal(await raw('/scenes/small-fire/gbdk/main.c'), 200);
      for (const p of ['/lamplit.js', '/main.c', '/scenes', '/scenes/', '/scenes/small-fire', '/scenes/../lamplit.js', '/scenes/..%2f..%2flamplit.js', '/scenes/%2e%2e/firefly/main.c',
        '/scenes/..%5cfirefly%5cmain.c', '/scenes//etc/passwd', '/scenes/link.c', '/scenes/../scenes-secret/a.json', '/scenes/small-fire/gbdk/Makefile', '/scenes/a%00.json', '/scenes/%zz', '/dev/', '/editor.html/../lamplit.js', '/../../etc/passwd'])
        assert.equal(await raw(p), 404, p);
      assert.equal((await ask(s.port, { method: 'DELETE', at: '/editor.html' })).status, 405);
      const outside = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
      if (outside) await assert.rejects(new Promise((go, no) => { const c = net.connect(s.port, outside.address, () => { c.destroy(); go(); }); c.on('error', no); }), 'reachable from the network');
      return outside ? 'and not from the network' : '';
    });
    events.stop();

    await check('dev: a game without a Makefile, built somewhere else', async () => {
      const lone = path.join(tmp, 'lone'); fs.mkdirSync(lone); fs.copyFileSync(ROM, path.join(lone, 'cave.gbc'));
      const s = await dev(path.join(lone, 'cave.gbc')), e = listen(s.port);
      const info = JSON.parse((await ask(s.port, { at: '/dev/info' })).body);
      assert.equal(info.kit, null); assert.equal(s.builds, false);
      const rom = fs.readFileSync(ROM), h = fs.openSync(path.join(lone, 'cave.gbc'), 'w');
      for (let i = 0; i < 4; i++) { fs.writeSync(h, rom, i * 8192, 8192); await wait(40); }
      fs.writeSync(h, '!'); fs.closeSync(h);
      assert.equal((await e.next()).event, 'changed');
      assert.equal((await ask(s.port, { at: '/dev/game.gbc' })).body.length, rom.length + 1, 'told before the file was finished');
      const own = { 'X-Lamplit-Token': s.token, Origin: `http://127.0.0.1:${s.port}` };
      assert.equal((await ask(s.port, { method: 'POST', at: '/dev/table', headers: own, body: table('rgbds', 'cave_light') })).status, 400);
      assert.equal((await ask(s.port, { method: 'POST', at: '/dev/table?kit=rgbds', headers: own, body: table('rgbds', 'cave_light') })).status, 200);
      assert.ok(fs.existsSync(path.join(lone, 'cave_light.inc'))); e.stop();
      const again = async () => JSON.parse((await ask(s.port, { method: 'POST', at: '/dev/table?kit=rgbds', headers: own, body: table('rgbds', 'cave_light') })).body).unused;
      assert.equal(await again(), undefined, 'no sources here, so nothing to say');
      put(path.join(lone, 'main.asm'), 'INCLUDE "my_light.inc"\n');
      assert.equal(await again(), true, 'the game includes another file, and nobody says so');
      put(path.join(lone, 'main.asm'), 'INCLUDE "cave_light.inc"\n');
      assert.equal(await again(), undefined);
      fs.copyFileSync(ROM, path.join(lone, 'b.gbc'));
      await assert.rejects(lamplit.startDev(lone), /more than one game/);
      await assert.rejects(lamplit.startDev(lone + '/cave.gbc', { port: s.port }), { code: 'EADDRINUSE' });
    });

    if (process.platform !== 'win32') await check('dev: a light file that is a link is left alone, and so is where it leads', async () => {
      const cave = path.join(tmp, 'linked'), outside = path.join(tmp, 'outside.inc');
      put(outside, 'keep me\n'); put(path.join(cave, 'cave.gbc'), fs.readFileSync(ROM));
      const light = path.join(cave, 'cave_light.inc'), text = table('rgbds', 'cave_light');
      const s = await lamplit.startDev(cave, { interval: 30, scenesDir: scenes }); open.add(s);
      const save = () => ask(s.port, { method: 'POST', at: '/dev/table?kit=rgbds', headers: { 'X-Lamplit-Token': s.token, Origin: `http://127.0.0.1:${s.port}` }, body: text });
      for (const link of [light, light + '.bak']) for (const to of [outside, path.join(tmp, 'nowhere.inc')]) {
        if (link !== light) put(light, 'old\n');
        fs.symlinkSync(to, link);
        const res = await save(); assert.equal(res.status, 409, String(res.body)); assert.match(String(res.body), /is a link/);
        assert.equal(fs.readlinkSync(link), to); fs.unlinkSync(link);
        assert.equal(read(outside), 'keep me\n'); assert.ok(!fs.existsSync(path.join(tmp, 'nowhere.inc')));
      }
      assert.equal(read(light), 'old\n');
      assert.equal((await save()).status, 200); assert.equal(read(light), text);
    });

    await check('dev: a build that changes its own sources does not go round for ever', async () => {
      const loop = pretend('loop'); fs.appendFileSync(path.join(loop, 'Makefile'), '\t@date +%N >> made.inc\n'); fs.writeFileSync(path.join(loop, 'Makefile'), read(loop, 'Makefile').replace('$(ROM):', '.PHONY: loop.gbc\n$(ROM):'));
      await dev(loop); await wait(1500);
      const n = read(loop, 'made.inc').split('\n').length - 1; assert.ok(n >= 1 && n <= 3, `${n} builds`);
      return `${n} builds`;
    });

    await check('the command itself prints the address and stops on Ctrl+C', async () => {
      const child = spawn(process.execPath, [CLI, 'dev', at], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; child.stdout.on('data', (b) => { out += b; });
      for (let i = 0; i < 60 && !/Ctrl\+C/.test(out); i++) await wait(100);
      assert.match(out, /http:\/\/127\.0\.0\.1:\d+\/editor\.html#dev/);
      const code = await new Promise((go) => { child.on('exit', go); child.kill('SIGINT'); }); assert.equal(code, 0);
    });

    const { GBDK_HOME, RGBDS } = process.env;
    for (const [kit, given] of [['gbdk', GBDK_HOME], ['rgbds', RGBDS]]) {
      if (!given) { console.log(`  --  real ${kit} builds skipped: ${kit == 'gbdk' ? 'GBDK_HOME' : 'RGBDS'} isn't set`); continue; }
      await check(`real ${kit} builds: from the scene, and blank`, async () => {
        const blank = path.join(tmp, `blank ${kit}`); assert.equal(cli(['init', blank, '--blank', '--kit', kit, '--name', 'plain']).status, 0);
        for (const [at, name] of [[path.join(tmp, `my ${kit}`), 'glow_run'], [blank, 'plain']]) {
          // RGBDS with and without the slash at its end
          const built = spawnSync('make', at == blank && kit == 'rgbds' ? [`RGBDS=${given.replace(/\/$/, '')}`] : [], { cwd: at, encoding: 'utf8' });
          assert.equal(built.status, 0, built.stdout + built.stderr);
          const info = await lamplit.inspectRom(path.join(at, name + '.gbc'), { frames: 120 });
          assert.match(lamplit.formatInspectReport(info), /Lit: +yes/);
          assert.equal(spawnSync('make', ['preview', 'bundle', 'clean'], { cwd: at }).status, 0);
          if (kit == 'gbdk' && process.platform !== 'win32') { // GBDK only on the PATH: lcc has to be called by its whole path to find its parts
            const env = { ...process.env, PATH: `${path.join(given, 'bin')}:${process.env.PATH}` }; delete env.GBDK_HOME;
            const found = spawnSync('make', [], { cwd: at, encoding: 'utf8', env });
            assert.equal(found.status, 0, found.stdout + found.stderr);
          }
        }
      });
    }
    console.log(`\n${passed} passed.`);
  } finally {
    for (const d of open) await d.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
