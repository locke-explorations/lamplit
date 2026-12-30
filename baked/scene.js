// scene.js: lights a flat drawing with lamps, so that glow.js can bake it. No dependencies, runs in Node and in a browser.
// SPDX-License-Identifier: MIT
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Scene = make(); })(this, function () {
'use strict';
const W = 160, H = 144, N = W * H, linear = v => Math.pow(v, 2.2), shown = v => Math.pow(v, 1 / 2.2);
const color = c => (typeof c === 'string' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c).map(v => linear(v / 255));

// How much of a lamp's light reaches every pixel, 0 to 1. walls: 0 (open) to 255 (solid) for every pixel.
// A lamp is one or more spots { x, y, r, power, through }. r is its size: a bigger lamp has softer shadows.
function reach(lamp, walls) {
  const out = new Float32Array(N), pass = Float32Array.from(walls || new Uint8Array(N), v => Math.pow(1 - v / 255, 1.2));
  for (const s of lamp.spots) {
    const r = Math.max(1, s.r || 2), power = s.power === undefined ? 1 : s.power, points = [];
    for (let k = 0; k < 12; k++) { const a = k * 2.399963, d = r * Math.sqrt((k + 0.5) / 12); points.push([s.x + Math.cos(a) * d, s.y + Math.sin(a) * d]); }
    // the lamp's own dots don't stop its light. That is the same for every ray, so it goes into the table once
    const open = pass.map((v, i) => Math.hypot(i % W - s.x, Math.floor(i / W) - s.y) > r + 1 ? v : 1);
    const half = new Float32Array((W / 2 + 2) * (H / 2 + 2)), HW = W / 2 + 2;
    for (let cy = 0; cy < H / 2 + 2; cy++) for (let cx = 0; cx < HW; cx++) {
      const x = cx * 2 - 1, y = cy * 2 - 1; let light = 0;
      for (const [px, py] of points) {
        const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), n = Math.floor(d - 3); let t = 1; // the last 3 pixels don't count: the face of a wall is lit
        if (!s.through) for (let i = 1; i <= n && t > 0.004; i++) { const u = i / d, ix = Math.round(px + dx * u), iy = Math.round(py + dy * u); if (ix >= 0 && iy >= 0 && ix < W && iy < H) t *= open[iy * W + ix]; }
        light += t;
      }
      const d = Math.hypot(x - s.x, y - s.y); half[cy * HW + cx] = light / points.length * power * (d <= r ? 1 : Math.asin(r / d) * 2 / Math.PI);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const fx = (x + 1) / 2, fy = (y + 1) / 2, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, o = iy * HW + ix; out[y * W + x] += (half[o] * (1 - u) + half[o + 1] * u) * (1 - v) + (half[o + HW] * (1 - u) + half[o + HW + 1] * u) * v; }
  }
  return out;
}
// The light that is everywhere: one color, or stops from top to bottom [{ y, color }]
function around(ambient) {
  const stops = Array.isArray(ambient) && typeof ambient[0] === 'object' && !Array.isArray(ambient[0]) ? ambient.map(s => [s.y, color(s.color)]) : [[0, color(ambient || '#404040')]], o = new Float32Array(H * 3);
  for (let y = 0; y < H; y++) { let i = 0; while (i < stops.length - 1 && stops[i + 1][0] <= y) i++; const a = stops[i], b = stops[Math.min(i + 1, stops.length - 1)], f = b[0] > a[0] ? Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))) : 0; for (let q = 0; q < 3; q++) o[y * 3 + q] = a[1][q] * (1 - f) + b[1][q] * f; }
  return o;
}
// scene.lamps[i].field: the result of reach(), if you have it already
// scene: { art: Uint8 rgb, walls: Uint8 or null, ambient, haze, lamps: [{ color, power, spots }] }
function light(scene) {
  const art = Float32Array.from(scene.art, v => linear(v / 255)), air = around(scene.ambient), fields = scene.lamps.map(l => l.field || reach(l, scene.walls)), tint = scene.lamps.map(l => color(l.color).map(v => v * (l.power === undefined ? 1 : l.power) * 8)), haze = scene.haze === undefined ? 0.03 : scene.haze;
  const bulbs = scene.lamps.map(l => { const o = []; for (const s of l.spots) if (s.bulb !== false) for (let y = Math.floor(s.y - s.r); y <= s.y + s.r; y++) for (let x = Math.floor(s.x - s.r); x <= s.x + s.r; x++) if (x >= 0 && y >= 0 && x < W && y < H && Math.hypot(x - s.x, y - s.y) <= s.r + 0.2) o.push([y * W + x, s.power === undefined ? 1 : s.power]); return o; });
  const mind = new Float32Array(N); for (const l of scene.lamps) for (const s of l.spots) if (s.bulb !== false) for (let n = 0; n < N; n++) { const d = Math.hypot(n % W - s.x, Math.floor(n / W) - s.y) - s.r; if (d < 5) mind[n] = Math.max(mind[n], d < 2 ? 0.8 : 0.35); }
  return {
    mind, // the lamps themselves should stay crisp
    // levels: how bright each lamp is, 0 to 1. Gives a picture, 0 to 1 as shown on the screen
    picture(levels) {
      const o = new Float32Array(N * 3), glow = new Float32Array(N); bulbs.forEach((b, l) => b.forEach(([n, p]) => { glow[n] = Math.max(glow[n], levels[l] * p); }));
      for (let n = 0; n < N; n++) { const y = Math.floor(n / W); for (let q = 0; q < 3; q++) { let v = air[y * 3 + q] + glow[n]; let h = 0; for (let l = 0; l < fields.length; l++) { const z = levels[l] * fields[l][n] * tint[l][q]; v += z; h += z; } o[n * 3 + q] = Math.min(1, shown(art[n * 3 + q] * Math.min(5, v) + haze * h)); } }
      return o;
    },
    at(levels, x, y) { const ix = Math.max(0, Math.min(W - 1, Math.round(x))), iy = Math.max(0, Math.min(H - 1, Math.round(y))), n = iy * W + ix; return [0, 1, 2].map(q => { let v = air[iy * 3 + q]; for (let l = 0; l < fields.length; l++) v += levels[l] * fields[l][n] * tint[l][q]; return v; }); }
  };
}
// every mix of lamp levels, first lamp fastest: mixes(3, 4) are 64
function mixes(lamps, levels) { const o = []; for (let i = 0; i < Math.pow(levels, lamps); i++) { const m = []; let v = i; for (let l = 0; l < lamps; l++) { m.push(v % levels); v = Math.floor(v / levels); } o.push(m); } return o; }
return { light, reach, mixes, linear, shown };
});
