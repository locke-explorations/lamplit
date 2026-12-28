// build.js: puts everything into one page, maker.html. node build.js
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';
const crypto = require('crypto'), fs = require('fs'), path = require('path'), Licenses = require('../licenses.js');
const at = f => fs.readFileSync(path.join(__dirname, f));
const safeScript = s => s.replace(/<\/script/gi, m => '<\\/' + m.slice(2));
const text = f => safeScript(at(f).toString('utf8'));
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const demo2 = at('../player/demo2.bin');
const demoLake = at('../player/demo-lake.bin');
if (demoLake.length < 0x4000) throw new Error(`demo-lake.bin is shorter than 16384 bytes (${demoLake.length})`);
// where the two programs come from, for the README.txt of a scene. New programs need a new release, so this stops until the line below names it
const SOURCE = { release: 'v1.0', programs: '82cc59429677b58ea90ab4a86a632655df49f6c68a382de10eec1eae9d62a9a5' };
const programs = crypto.createHash('sha256').update(demo2).update(demoLake).digest('hex');
if (programs !== SOURCE.programs) throw new Error(`The programs changed. Put the release that has their source into SOURCE in build.js, and programs: '${programs}'`);
if (at('../player/gbstudio/lamplit/LICENSE').toString('utf8') !== Licenses.engine) throw new Error('player/gbstudio/lamplit/LICENSE is not the text in licenses.js');

const png = f => fs.existsSync(path.join(__dirname, f)) ? at(f).toString('base64') : undefined;
const examples = ['lanterns', 'pond'].map(d => {
  const art = png(`../${d}/art.png`);
  if (!art) throw new Error(`Missing required example art baked/${d}/art.png`);
  return { scene: JSON.parse(at(`../${d}/scene.json`).toString('utf8')), art, walls: png(`../${d}/walls.png`), front: png(`../${d}/front.png`) };
});

const studio = {};
const studioBase = path.join(__dirname, '../player/gbstudio');
const walk = d => {
  const entries = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    const f = path.join(d, e.name);
    if (e.isSymbolicLink()) throw new Error(`Unexpected symlink in studio plugin: ${f}`);
    if (e.isDirectory()) walk(f);
    else if (e.isFile()) studio[path.relative(studioBase, f).split(path.sep).join('/')] = fs.readFileSync(f, 'utf8');
    else throw new Error(`Unexpected entry in studio plugin: ${f}`);
  }
};
walk(path.join(studioBase, 'lamplit'));

const replacements = {
  '/*MAKER*/': ['licenses.js', 'glow.js', 'gbstudio.js', 'scene.js', 'rom.js', 'lake.js', 'water.js', 'lake-rom.js'].map(f => text('../' + f)).join('\n'),
  '/*LIGHTCORE*/': text('../../emulator/core/lightcore.js'),
  '/*LICENSE*/': text('licenses.txt').replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  '/*EXAMPLES*/null': safeScript(JSON.stringify(examples)),
  '/*PROGRAM*/null': JSON.stringify(demo2.toString('base64')),
  '/*WATER*/null': JSON.stringify(demoLake.subarray(0, 0x4000).toString('base64')),
  '/*LAKE*/null': safeScript(JSON.stringify(at('../player/lake.asm').toString('utf8'))),
  '/*PLAYER*/null': safeScript(JSON.stringify(at('../player/glow.asm').toString('utf8'))),
  '/*SOURCE*/null': safeScript(JSON.stringify(`${Licenses.HOME}/tree/${SOURCE.release}/baked/player`)),
  '/*STUDIO*/null': safeScript(JSON.stringify(studio)),
};

const template = at('template.html').toString('utf8');
for (const marker of Object.keys(replacements)) {
  if (template.split(marker).length - 1 !== 1) throw new Error(`template.html must contain ${marker} exactly once`);
}
const pattern = new RegExp(Object.keys(replacements).map(escapeRe).join('|'), 'g');
const page = template.replace(pattern, m => replacements[m]);

const out = path.join(__dirname, '../../maker.html');
const tmp = path.join(path.dirname(out), `.${path.basename(out)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
try {
  fs.writeFileSync(tmp, page, { encoding: 'utf8', mode: 0o644, flag: 'wx' });
  fs.renameSync(tmp, out);
} catch (err) {
  try { fs.unlinkSync(tmp); } catch {}
  throw err;
}
console.log('maker.html', page.length, 'bytes');
