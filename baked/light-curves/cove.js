// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
'use strict';

// Small original picture for the tests. Draw the unlit surfaces once.
// Four lighting tracks let the first stars come out after the lamps come on.
const { W, H, N } = require('../glow.js');
const { lightCurves } = require('./index.js');

function cove() {
  const art = new Uint8Array(N * 3);
  const sun = new Float32Array(N), room = new Float32Array(N), water = new Float32Array(N);
  function dot(x, y, c, glow = 0, light = 0, reflection = 0) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    art[3 * i] = c >> 16;
    art[3 * i + 1] = c >> 8;
    art[3 * i + 2] = c;
    sun[i] = glow;
    room[i] = light;
    water[i] = reflection;
  }
  function box(x, y, w, h, c, lamp) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dot(i, j, c, 0, lamp);
  }
  const ink = 0x252036;
  function pine(x, y, h, c) {
    box(x, y - h, 2, h, c);
    for (let j = 1; j < h - 2; j++) {
      const tier = j % 7, half = Math.floor(j * (0.10 + tier / 54));
      box(x - half, y - h + j, half * 2 + 1, 1, c);
    }
  }
  for (let x = 0; x < W; x++) {
    const high = 54 + Math.floor(5 * Math.sin(x / 11) - 5 * Math.cos(x / 7));
    const low = 65 + Math.floor(4 * Math.sin(x / 15 - 1) + 2 * Math.cos(x / 5));
    for (let y = 0; y < H; y++) {
      const d = Math.hypot(x - 44, y - 43);
      const run = Math.abs(x - 45 + Math.round(6 * Math.sin(y * 1.7)));
      const shine = (y % 5 === 1 || y % 7 === 0) && run < (y - 50) / 5 &&
        Math.sin(x * 0.41 + y) + Math.cos(y + x * 0.09) < 1.25;
      const lamp = y > 90 && y < 127 && y % 3 === 1 &&
        Math.abs(x - 120 + Math.round(5 * Math.sin(y))) < 9 + 4 * Math.sin(5 * y);
      if (y < high) dot(x, y, 0xfdfbfa, d < 10 ? 1.45 : 0.24 * Math.max(0, 1 - d / 36));
      else if (y < low) dot(x, y, 0x847c9d, 0.04);
      else if (y < 74) dot(x, y, 0x424867);
      else if (shine) dot(x, y, 0xaaa8a5, 0.81 - (y - 74) / 140);
      else if (lamp) dot(x, y, 0x819ab1, 0, 0, 0.67 + 0.3 * Math.cos(y * x / 214));
      else dot(x, y, (y + Math.floor(x / 17)) % 9 === 0 ? 0x858cba : 0x707ea9, run < 22 ? 0.12 : 0);
    }
  }
  for (const [x, y, w] of [[5, 20, 30], [16, 18, 12], [64, 28, 26], [69, 26, 10],
    [35, 46, 28], [55, 34, 6], [87, 22, 13]]) box(x, y, w, 2, 0xdbbfc6);
  for (let x = 0; x < W; x += 5) {
    if (x < 23 || x > 68) pine(x, 71, 6 + ((x * 11) % 13), 0x424867);
  }
  for (const [x, h] of [[8, 56], [17, 37], [30, 21], [91, 35], [100, 42], [152, 52], [160, 64]]) {
    pine(x, 80, h, 0x273149);
  }
  box(0, 75, 25, 6, 0x273149);
  box(0, 80, 34, 2, 0x273149);
  box(0, 85, 18, 1, 0x394465);
  // Landing, posts and boathouse
  for (const x of [76, 88, 105, 134, 148]) box(x, 82, 3, 14, ink);
  box(72, 84, 88, 5, ink);
  box(72, 84, 88, 1, 0xc3977b, 0.2);
  box(95, 61, 56, 3, ink);
  box(96, 59, 53, 25, ink);
  box(98, 61, 30, 22, 0x905951, 0.04);
  box(128, 61, 19, 22, 0x5c3a49);
  box(136, 36, 6, 16, ink);
  box(135, 36, 8, 3, 0x704653);
  for (let i = 0; i < 24; i++) {
    box(114 - i, 39 + i, 19 + 2 * i, 1, ink);
    if (i > 0 && i < 21) box(117 + i, 39 + i, 14, 1, i % 4 ? 0x39455f : 0x53617a);
    if (i > 3) box(115 - i, 40 + i, 2 * i - 2, 1, 0x905951, 0.06);
  }
  for (const [x, y, w, h] of [[101, 65, 9, 10], [114, 65, 9, 10], [134, 65, 7, 9], [111, 51, 6, 6]]) {
    box(x - 1, y - 1, w + 2, h + 2, ink);
    box(x, y, w, h, 0x938d83, 1);
    box(x + (w >> 1), y, 1, h, ink);
    box(x, y + 4, w, 1, ink);
  }
  for (let x = 0; x < W; x++) {
    const h = Math.floor(Math.max(0, 26 - 0.55 * x, 0.82 * (x - 125)) + 2 * Math.sin(x / 8));
    box(x, H - h, 1, h, ink);
    if (x % 3 === 0 && h > 12) {
      const tip = H - h - (x * 7 % 12);
      box(x, tip, 1, H - tip, ink);
      box(x - 1, tip - 2, 2, 4, ink);
    }
  }
  // Reeds on the near bank, with a few bent stems.
  for (const [x, y, h] of [[6, 122, 13], [12, 121, 24], [23, 126, 17],
    [32, 134, 21], [146, 138, 18], [151, 138, 29], [157, 134, 24]]) {
    for (let j = 0; j < h; j++) box(x + Math.floor(j * j / (6 * h)), y - j, 1, 2, ink);
    box(x + Math.floor(h / 6) - 1, y - h - 5, 2, 7, ink);
  }
  const stars = new Float32Array(N);
  for (const [x, y] of [[15, 12], [33, 26], [54, 15], [75, 8], [87, 11],
    [79, 19], [106, 29], [114, 8], [130, 13], [143, 24], [146, 7]]) {
    stars[y * W + x] = 1;
  }
  const scene = {art, haze: 0.01, lamps: [
    {spots: [], field: sun, color: '#ffd26c', power: 0.34},
    {spots: [], field: room, color: '#ffb04a', power: 0.56},
    {spots: [], field: water, color: '#ffc06a', power: 0.46},
    {spots: [], field: stars, color: '#ffe8cb', power: 0.11}
  ]};
  const curves = lightCurves({
    ambient: [
      {y: 0, keys: [[0, '#779dda'], [3, '#714782'], [7, '#191b43']]},
      {y: 45, keys: [[0, '#ffdeb8'], [3, '#ff8a54'], [7, '#4c4a87']]},
      {y: 61, keys: [[0, '#ffe6ce'], [4, '#fd9472'], [7, '#778bcc']]},
      {y: 94, keys: [[0, '#efdddf'], [4, '#9580a7'], [7, '#414779']]},
      {y: 143, keys: [[0, '#a5bbc5'], [3, '#63517c'], [7, '#242443']]}
    ],
    lamps: [
      [[0, 0.6], [3, 0.85], [4, 0.28], [5, 0]],
      [[2, 0], [3, 0.4], [5, 1]],
      [[3, 0], [5, 0.6], [7, 0.9]],
      [[5, 0], [7, 1]]
    ]
  });
  return {scene, curves};
}

function bakeCove() {
  const Glow = require('../glow.js');
  const {scene, curves} = cove();
  const picture = curves.render(scene);
  const looks = Array.from({length: 8}, (_, i) => picture(i));
  return Glow.bake(looks, {tries: 1, rounds: 16, touch: 3, seed: 137});
}

module.exports = { cove, bakeCove };

if (require.main === module) {
  const Glow = require('../glow.js');
  const png = require('../png.js');
  const file = process.argv[2];
  if (!file || process.argv.length !== 3) throw new Error('usage: node cove.js output.png');
  const baked = bakeCove(), sheet = new Uint8Array(N * 3 * 8);
  for (let t = 0; t < 8; t++) {
    const frame = Glow.show(baked, t);
    for (let y = 0; y < H; y++) {
      const pos = (Math.floor(t / 4) * H + y) * W * 4 + (t % 4) * W;
      sheet.set(frame.subarray(3 * y * W, 3 * (y + 1) * W), 3 * pos);
    }
  }
  require('node:fs').writeFileSync(file, png.write(4 * W, 2 * H, sheet), {flag: 'wx'});
}
