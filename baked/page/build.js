// build.js: puts everything into one page, maker.html. node build.js
// SPDX-License-Identifier: MIT
'use strict';
const fs = require('fs'), path = require('path'), Licenses = require('../licenses.js'), at = f => fs.readFileSync(path.join(__dirname, f)), text = f => at(f).toString().replace(/<\/script/g, '<\\/script');
const fill = { MAKER: ['licenses.js', 'glow.js', 'gbstudio.js', 'scene.js', 'rom.js', 'lake.js', 'water.js', 'lake-rom.js'].map(f => text('../' + f)).join('\n'), LIGHTCORE: text('../../emulator/core/lightcore.js'), LICENSE: text('licenses.txt').replace(/&/g, '&amp;').replace(/</g, '&lt;') };
let page = at('template.html').toString(); for (const k in fill) page = page.replace(`/*${k}*/`, () => fill[k]);
const png = f => fs.existsSync(path.join(__dirname, f)) ? at(f).toString('base64') : undefined, examples = ['lanterns', 'pond'].map(d => ({ scene: JSON.parse(at(`../${d}/scene.json`)), art: png(`../${d}/art.png`), walls: png(`../${d}/walls.png`), front: png(`../${d}/front.png`) }));
page = page.replace('/*EXAMPLES*/null', () => JSON.stringify(examples)).replace('/*PROGRAM*/null', () => JSON.stringify(at('../player/demo2.bin').toString('base64'))).replace('/*WATER*/null', () => JSON.stringify(at('../player/demo-lake.bin').subarray(0, 0x4000).toString('base64'))).replace('/*LAKE*/null', () => JSON.stringify(at('../player/lake.asm').toString())).replace('/*PLAYER*/null', () => JSON.stringify(at('../player/glow.asm').toString()));
// where the two programs come from, for the README.txt of a scene. New programs need a new release, so this stops until the line below names it
const SOURCE = { release: 'v1.0', programs: '82cc59429677b58ea90ab4a86a632655df49f6c68a382de10eec1eae9d62a9a5' }, programs = require('crypto').createHash('sha256').update(at('../player/demo2.bin')).update(at('../player/demo-lake.bin')).digest('hex');
if (programs !== SOURCE.programs) throw new Error(`The programs changed. Put the release that has their source into SOURCE in build.js, and programs: '${programs}'`);
page = page.replace('/*SOURCE*/null', () => JSON.stringify(`${Licenses.HOME}/tree/${SOURCE.release}/baked/player`));
if (at('../player/gbstudio/lamplit/LICENSE').toString() !== Licenses.engine) throw new Error('player/gbstudio/lamplit/LICENSE is not the text in licenses.js');
const studio = {}, walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else studio[path.relative(path.join(__dirname, '../player/gbstudio'), f).split(path.sep).join('/')] = fs.readFileSync(f, 'utf8'); });
walk(path.join(__dirname, '../player/gbstudio/lamplit')); page = page.replace('/*STUDIO*/null', () => JSON.stringify(studio).replace(/<\/script/g, '<\\/script'));
fs.writeFileSync(path.join(__dirname, '../../maker.html'), page); console.log('maker.html', page.length, 'bytes');
