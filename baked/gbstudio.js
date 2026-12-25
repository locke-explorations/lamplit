// gbstudio.js: a baked scene as a plugin for GB Studio 4.3: its data, a block for scripts, and a picture for the editor.
// SPDX-License-Identifier: MIT
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./glow.js'), require('./licenses.js')); else root.GbStudio = make(root.Glow, root.Licenses); })(this, function (Glow, Licenses) {
'use strict';
const VERSION = '4.3.0-e1', SHADES = [[7, 24, 33], [48, 104, 80], [134, 192, 108], [224, 248, 207]], BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bytes = d => { let t = ''; for (let i = 0; i < d.length; i += 16) t += '\t.db ' + Array.from(d.subarray(i, i + 16)).join(',') + '\n'; return t; };
const head = (module, names) => `;; made by Lamplit's maker\n\t.module ${module}\n\t.globl ${names.join(', ')}\n`;

// The picture that GB Studio itself knows: 4 shades and at most 192 different tiles. It is what you see in the editor, and what
// a Game Boy without color shows. picture: 160x144x3 numbers from 0 to 1
function plain(picture) {
  const light = new Float32Array(23040); let low = 1, high = 0;
  for (let i = 0; i < 23040; i++) light[i] = 0.3 * picture[i * 3] + 0.59 * picture[i * 3 + 1] + 0.11 * picture[i * 3 + 2];
  const order = Float32Array.from(light).sort(); low = order[460]; high = Math.max(low + 0.1, order[22579]);
  let sets = []; for (let c = 0; c < 360; c++) { const t = new Float32Array(64); for (let i = 0; i < 64; i++) t[i] = Math.min(1, Math.max(0, (light[((c / 20 | 0) * 8 + (i >> 3)) * 160 + c % 20 * 8 + (i & 7)] - low) / (high - low))); sets.push({ t, cells: [c] }); }
  // the two most similar tiles become one, until 192 are left
  const cost = (a, b) => { let d = 0; for (let i = 0; i < 64; i++) { const e = a.t[i] - b.t[i]; d += e * e; } return d * a.cells.length * b.cells.length / (a.cells.length + b.cells.length); };
  const near = sets.map(() => null), find = i => { let best = null; for (let j = 0; j < sets.length; j++) if (j !== i && sets[j]) { const d = cost(sets[i], sets[j]); if (!best || d < best.d) best = { d, j }; } near[i] = best; };
  sets.forEach((_, i) => find(i));
  for (let left = 360; left > 192; left--) {
    let i = -1; near.forEach((n, k) => { if (sets[k] && n && (i < 0 || n.d < near[i].d)) i = k; }); const j = near[i].j, a = sets[i], b = sets[j], n = a.cells.length, m = b.cells.length;
    a.t = a.t.map((v, k) => (v * n + b.t[k] * m) / (n + m)); a.cells = a.cells.concat(b.cells); sets[j] = null; near[j] = null; sets.forEach((s, k) => { if (s && (k === i || near[k].j === i || near[k].j === j)) find(k); });
  }
  const rgb = new Uint8Array(69120);
  sets.forEach(s => s && s.cells.forEach(c => { for (let i = 0; i < 64; i++) { const x = i & 7, y = i >> 3, v = Math.min(3, Math.floor(s.t[i] * 3 + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16)); rgb.set(SHADES[v], (((c / 20 | 0) * 8 + y) * 160 + c % 20 * 8 + x) * 3); } }));
  return rgb;
}

function block(id, title, count, scene) {
  const lamps = scene ? scene.lamps.map((l, i) => ({ key: 'lamp' + i, label: l.name || 'lamp ' + (i + 1), on: scene.on ? !!scene.on[i] : i === 0 })) : null, top = scene ? scene.levels.length - 1 : count - 1;
  const field = (key, label, value, description) => ({ key, label, description, type: 'value', min: 0, max: top, width: '50%', defaultValue: { type: 'number', value } });
  const fields = lamps ? lamps.map(l => field(l.key, l.label, l.on ? top : 0, `0 is off, ${top} is the brightest`)) : [field('picture', `Picture (0 to ${top})`, 0, 'Which of the pictures to show')];
  return `// made by Lamplit's maker
const TOP = ${top};
const KEYS = ${JSON.stringify(fields.map(f => f.key))};

const id = "EVENT_LAMPLIT_${id.toUpperCase()}";
const name = ${JSON.stringify('Lamplit: ' + title)};
const groups = ["EVENT_GROUP_SCENE", "EVENT_GROUP_COLOR"];

const autoLabel = (fetchArg) => ${JSON.stringify(title + ': ')} + KEYS.map((key) => ${lamps ? `key.replace(/lamp(\\d)/, (_, i) => ${JSON.stringify(lamps.map(l => l.label))}[i]) + "${lamps.some(l => /\d$/.test(l.label)) ? ':' : ''} " + fetchArg(key)` : 'fetchArg(key)'}).join(", ");

const fields = [
  { label: ${JSON.stringify(`Shows the glowing scene "${title}". Put it into the scene's "On Init" script first. Use it again anywhere to ${lamps ? 'change the lamps' : 'show another picture'}.`)} },
${fields.map(f => '  ' + JSON.stringify(f)).join(',\n')},
];

const number = (value) => ({ type: "number", value });

const compile = (input, helpers) => {
  const { _addComment, _stackPushScriptValue, _stackPushConst, _callNative, _stackPop } = helpers;
  // which of the baked pictures: ${lamps ? lamps.map((l, i) => l.label + (i ? ' * ' + Math.pow(top + 1, i) : '')).join(' + ') : 'its number'}
  let look = number(0);
  KEYS.forEach((key, i) => {
    const level = { type: "min", valueA: { type: "max", valueA: input[key] || number(0), valueB: number(0) }, valueB: number(TOP) };
    look = i === 0 ? level : { type: "add", valueA: look, valueB: { type: "mul", valueA: level, valueB: number((TOP + 1) ** i) } };
  });
  _addComment(${JSON.stringify('Lamplit: ' + title)});
  _stackPushScriptValue(look);
  _stackPushConst("___bank_lamplit_${id}");
  _stackPushConst("_lamplit_${id}");
  _callNative("glow_show");
  _stackPop(3);
};

module.exports = { id, name, description: ${JSON.stringify(`The glowing scene "${title}", made with Lamplit`)}, autoLabel, groups, fields, compile, allowedBeforeInitFade: true, waitUntilAfterInitFade: false };
`;
}

// png: function (width, height, rgb) that returns the bytes of a PNG file. Gives back { path: text or bytes }, to go into the
// "plugins" folder of a GB Studio project.
function files(id, baked, pictures, scene, png) {
  if (baked.every !== 4) throw new Error('GB Studio needs a scene that was baked with half the colors');
  const low = id.toLowerCase(), n = baked.colors.length, size = Glow.steps(4) * 32, per = Math.floor(0x4000 / size), parts = Math.ceil(n / per), dir = `lamplit_${low}/`, title = scene && scene.name ? scene.name[0].toUpperCase() + scene.name.slice(1).toLowerCase() : id, out = {};
  const tiles = Uint8Array.from(Glow.tiles(baked)); for (let c = 192; c < 360; c++) tiles[5760 + c] |= 8; // the last 168 tiles live in the other half of video memory
  const looks = i => `lamplit_${low}_looks${i}`, bank = (label, asm) => `___bank_${label} == 255\n\t.area _CODE_255\n_${label}::\n${asm}`;
  out[dir + 'plugin.json'] = JSON.stringify({ id: `lamplit_${low}`, type: 'enginePlugin', name: `Lamplit: ${title}`, author: '', description: `The glowing scene "${title}". It needs the plugin "lamplit" beside it.`, version: '1.0.0', gbsVersion: '>=4.3.0', license: 'MIT', url: Licenses.HOME }, null, 2) + '\n';
  out[dir + 'LICENSE'] = Licenses.scene;
  out[dir + 'engine/engine.json'] = JSON.stringify({ version: VERSION }) + '\n';
  let t = head(`lamplit_${low}`, [`_lamplit_${low}`, `___bank_lamplit_${low}`].concat(Array.from({ length: parts }, (_, i) => `_${looks(i)}, ___bank_${looks(i)}`))) + bank(`lamplit_${low}`, `\t.db ___bank_lamplit_${low}\n\t.dw 1$\n\t.dw ${n}\n`);
  for (let i = 0; i < n; i++) t += `\t.db ___bank_${looks(Math.floor(i / per))}\n\t.dw _${looks(Math.floor(i / per))}+${i % per * size}\n`;
  out[dir + `engine/src/lamplit/lamplit_${low}.s`] = t + '1$:\n' + bytes(tiles);
  for (let p = 0; p < parts; p++) { let d = ''; for (let i = p * per; i < Math.min(n, p * per + per); i++) d += bytes(Uint8Array.from(Glow.colors(baked, i))); out[dir + `engine/src/lamplit/${looks(p)}.s`] = head(looks(p), [`_${looks(p)}`, `___bank_${looks(p)}`]) + bank(looks(p), d); }
  out[dir + `events/event_lamplit_${low}.js`] = block(low, title, n, scene);
  const start = scene ? scene.lamps.reduce((a, _, i) => a + ((scene.on ? scene.on[i] : i === 0) ? (scene.levels.length - 1) * Math.pow(scene.levels.length, i) : 0), 0) : 0;
  // the same id every time, so that a scene keeps its background when you bake it again
  let h = 2166136261; const hex = k => { let o = ''; while (o.length < k) { for (const c of `lamplit_${low}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; o += h.toString(16).padStart(8, '0'); } return o.slice(0, k); };
  out[dir + `backgrounds/${low}.png`] = png(160, 144, plain(pictures[start]));
  out[dir + `backgrounds/${low}.png.gbsres`] = JSON.stringify({ _resourceType: 'background', id: `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`, name: low, symbol: `bg_lamplit_${low}`, tileColors: '', filename: `${low}.png`, width: 20, height: 18, imageWidth: 160, imageHeight: 144, autoColor: false }, null, 2);
  return out;
}
return { files, plain, VERSION };
});
