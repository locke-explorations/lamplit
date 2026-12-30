// lake.js: paints a lake that still looks right when waves shift every sliver of it up or down by a few lines (see water.js).
// No dependencies, runs in Node and in a browser.
// SPDX-License-Identifier: MIT
//
// One set of tiles serves many looks, only the colors differ. The dots are chosen by direct search under a soft blur (direct binary
// search halftoning, Analoui and Allebach 1992). New here: every dot is judged under several shifts and several looks at once, each
// time with the colors that are in force on the line where it shows then. Every second line is stored 4 pixels to the right.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Lake = make(); })(this, function () {
'use strict';
const W = 160, XW = 168, COLS = 21, EYE = [1, 1.35, 0.85], A = [0, 0, 0, 1, 1, 2], B = [1, 2, 3, 2, 3, 3], SHIFTS = [-6, -4, -2, 0, 2, 4, 6], S = SHIFTS.length;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], R = 3, KW = 2 * R + 1, EXACT = 0.12, GRAIN = 0.25, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const KERNEL = (() => { const k = new Float32Array(KW * KW); let t = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) t += k[(j + R) * KW + i + R] = Math.exp(-(i * i + j * j) / 4); return k.map(v => v / t); })();
const column = (r, x) => { x -= r & 1 ? 4 : 0; return x < 0 || x >= W ? -1 : x; };       // where a stored dot shows on the screen

// The calm lake: the picture above it, upside down, darker toward us and a little blue. pic: 160 x 144 x 3 values, 0 to 255.
// keep: 0 or 1 for each dot of the lake, 1 stays as it is in the picture (things in front of the water)
function mirror(pic, from, lines, keep) {
  const o = new Float32Array(lines * W * 3); let light = 0; for (const v of pic) light += v; const dim = Math.min(1.2, light / pic.length / 90);
  for (let r = 0; r < lines; r++) for (let x = 0; x < W; x++) {
    const n = (r * W + x) * 3; if (keep && keep[r * W + x]) { for (let q = 0; q < 3; q++) o[n + q] = pic[((from + r) * W + x) * 3 + q]; continue; }
    const m = (Math.max(0, from - 1 - r) * W + x) * 3, a = pic[m], b = pic[m + 1], c = pic[m + 2];
    const gold = clamp((Math.max(a, b, c) - 170) / 70, 0, 1) * clamp((a - c) / 110, 0, 1); let k = 0.96 - 0.16 * r / lines; k += (1.03 - k) * gold; // the sun's own mirror keeps its gold
    const deep = Math.max(0, 1 - k) * dim; o[n] = clamp(a * k * (0.97 + 0.03 * gold) + 14 * deep, 0, 255); o[n + 1] = clamp(b * k * (0.93 - 0.03 * gold) + 14 * deep, 0, 255); o[n + 2] = clamp(c * k * (0.97 - 0.02 * gold) + 40 * deep, 0, 255);
  }
  return o;
}
// The sparkling path below a light. The surface is made of small tilted facets, and Cox and Munk measured in 1954 how many of them lean which
// way in a given wind (Journal of the Optical Society of America 44, 838). A facet flashes if it mirrors the light into the eye.
// So the shape of the path is theirs, how bright it looks here was chosen by eye. o: what mirror() gave, changed in place.
// lights: [{ x, y, color: [r, g, b] 0 to 1, power }], x and y in dots of the picture, above the lake. wind: meters a second
function glitter(o, from, lines, lights, wind, keep) {
  const F = 154, s2 = 0.003 + 0.00512 * wind, limit = Math.sqrt(s2) / 2, lin = v => Math.pow(v / 255, 2.2); let seed = 77; const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 0x2C1B3C6D) + 0x9E3779B9 | 0; return ((seed ^ seed >>> 13) >>> 0) / 4294967296; };
  for (let r = 0; r < lines; r++) for (let x = -Math.floor(rnd() * 4); x < W;) { // one flash is a flat streak, wider toward us
    const n = 2 + Math.floor(rnd() * (2 + r * 0.12)), when = 0.05 + rnd() * 0.95, strong = 0.35 + 0.65 * rnd(), mid = x + n / 2 - 80, add = [0, 0, 0]; let all = 0;
    const down = (r + 0.5) / F, side = mid / F, v = Math.hypot(side, 1, down);
    for (const l of lights) {
      const lx = (l.x - 79.5) / F, up = Math.max(0.02, (from - 0.5 - l.y) / F), d = Math.hypot(lx, 1, up), nx = lx / d - side / v, ny = 1 / d - 1 / v, nz = up / d + down / v, sx = nx / nz, sy = ny / nz, tilt = 1 + sx * sx + sy * sy;
      const facing = (-nx * side - ny + nz * down) / v / Math.hypot(nx, ny, nz), mirror = 0.02 + 0.98 * Math.pow(1 - clamp(facing, 0, 1), 5), many = l.power * mirror * Math.exp(-(sx * sx + sy * sy) / 2 / s2) / (2 * Math.PI * s2) / 4 / Math.max(down / v, limit) * tilt * tilt;
      const on = clamp((many - when) / 0.15, 0, 1); all += on; for (let q = 0; q < 3; q++) add[q] += on * strong * l.color[q];
    }
    if (all > 0) for (let i = Math.max(0, x); i < Math.min(W, x + n); i++) if (!keep || !keep[r * W + i]) { const k = (r * W + i) * 3, m = Math.min(1, all) * 0.6; for (let q = 0; q < 3; q++) o[k + q] = Math.max(o[k + q], 255 * Math.pow(clamp(lin(o[k + q]) * (1 - m) + add[q], 0, 1), 1 / 2.2)); } // light never darkens
    x += n + (rnd() < 0.6 ? 1 : 0);
  }
  return o;
}
class Look { // one picture of the lake and the 16 colors that are swapped in every second line
  constructor(g, target, colors) {
    const G = g.lines, N = G * W; this.g = g; this.C = new Float32Array(colors.length * 3); colors.forEach((z, i) => { for (let q = 0; q < 3; q++) this.C[i * 3 + q] = (z >> 5 * q & 31) / 31 * EYE[q]; });
    const s = new Float32Array(N * 3); this.T = new Float32Array(N * 3); this.w = new Float32Array(N); this.v = new Float32Array(N); // the target, how much a dot counts (open water a lot, leaves little), its root
    for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) for (let q = 0; q < 3; q++) { let a = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) a += (2 - Math.abs(j)) * (2 - Math.abs(i)) * target[(clamp(y + j, 0, G - 1) * W + clamp(x + i, 0, W - 1)) * 3 + q]; s[(y * W + x) * 3 + q] = a / 16; }
    for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) {
      const n = y * W + x; let a = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const o = (clamp(y + j, 0, G - 1) * W + clamp(x + i, 0, W - 1)) * 3; for (let q = 0; q < 3; q++) { const d = s[o + q] - s[n * 3 + q]; a += d * d; } }
      const m = 1 / (1 + a / 75 / 49); this.w[n] = Math.max(0.2, m); this.v[n] = Math.sqrt(this.w[n]); for (let q = 0; q < 3; q++) this.T[n * 3 + q] = (target[n * 3 + q] * (1 - m) + s[n * 3 + q] * m) / 255 * EYE[q];
    }
  }
  snap() { const C = this.C; for (let i = 0; i < C.length; i++) { const e = EYE[i % 3]; C[i] = Math.round(C[i] / e * 31) / 31 * e; } }
  colors() { const C = this.C, o = new Uint16Array(C.length / 3); for (let i = 0; i < o.length; i++) for (let q = 0; q < 3; q++) o[i] |= Math.round(C[i * 3 + q] / EYE[q] * 31) << 5 * q; return o; }
}
class Fit {
  constructor(from, lines, seed, taken) {
    this.from = from; this.lines = lines; const G = lines; let s = (seed * 7919 + 17) >>> 0; this.rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    this.weight = new Float32Array(S * G); // how often a line is shifted that far: hardly at the far shore, more toward us
    for (let y = 0; y < G; y++) { let t = 0; const far = 0.9 + 2.3 * y / G; SHIFTS.forEach((d, k) => { const r = y + d; t += this.weight[k * G + y] = r < 0 || r >= G ? 0 : Math.exp(-0.5 * d * d / far / far) + 0.01; }); for (let k = 0; k < S; k++) this.weight[k * G + y] /= t; }
    this.step = new Uint8Array(G * 2); for (let y = 0; y < G; y++) for (let set = 0; set < 2; set++) { const b = (from + y) >> 1; this.step[y * 2 + set] = (set === (b & 1) ? b : b - 1) + 1; }
    this.first = from / 2 + 1; this.last = (from + G) / 2 - 1; this.steps = 73; // groups of colors that only the lake sees
    // the group before and the one after are shared with the picture. What it doesn't use there is free for the lake
    this.low = this.first - (taken ? 1 : 0); this.high = this.last + (taken ? 1 : 0);
    this.fixed = Uint8Array.from({ length: this.steps * 16 }, (_, c) => { const b = c >> 4; return b >= this.first && b <= this.last ? 0 : b >= this.low && b <= this.high ? taken[c] : 1; });
    this.dots = new Uint8Array(G * XW); this.tile = new Uint8Array(G / 8 * COLS); this.pair = new Uint8Array(G * XW); this.mix = new Float32Array(G * XW); this.used = new Uint32Array(this.steps * 4); this.looks = []; this.BW = W + 2 * R; this.size = this.BW * (G + 2 * R) * 3; this.mask = new Float32Array(this.size / 3 * S);
  }
  color(y, a) { return this.step[y * 2 + (a >> 2)] * 16 + (a & 3) * 4; }
  seed(b, s) { // four colors that lie far apart, the same four places for every look
    const G = this.lines, rnd = this.rnd, y = clamp((b - 1) * 2 - this.from + Math.floor(rnd() * 4), 0, G - 1), c = Math.floor(rnd() * COLS), T = this.looks[Math.floor(rnd() * this.looks.length)].T, got = [];
    while (got.length < 4) { let best = -1, pick = 0; for (let k = 0; k < 12; k++) { const n = clamp(y + Math.floor(rnd() * 7) - 3, 0, G - 1) * W + clamp(c * 8 + Math.floor(rnd() * 8) - 2, 0, W - 1); let d = 1e9; for (const g of got) { let e = 0; for (let q = 0; q < 3; q++) { const z = T[n * 3 + q] - T[g * 3 + q]; e += z * z; } d = Math.min(d, e); } d *= rnd() + 0.05; if (d > best) { best = d; pick = n; } } got.push(pick); }
    for (const l of this.looks) got.forEach((n, k) => { const c = b * 16 + s * 4 + k; if (!this.fixed[c]) for (let q = 0; q < 3; q++) l.C[c * 3 + q] = l.T[n * 3 + q]; });
  }
  assign() { // the best palette for every tile and a mix of two colors for every dot
    const G = this.lines, H = this.looks.length, P = new Float32Array(H * G * 96), k0 = new Uint8Array(64), m0 = new Float32Array(64), k1 = new Uint8Array(64), m1 = new Float32Array(64), d = new Float64Array(4), gap = new Float64Array(6); let total = 0;
    this.looks.forEach((l, h) => { for (let r = 0; r < G; r++) for (let a = 0; a < 8; a++) { const o = (h * G + r) * 96 + a * 12; let t = 0; for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const u = this.weight[k * G + y], c = this.color(y, a) * 3; t += u; for (let i = 0; i < 12; i++) P[o + i] += u * l.C[c + i]; } for (let i = 0; i < 12; i++) P[o + i] /= t; } });
    for (let t = 0; t < this.tile.length; t++) {
      const y0 = Math.floor(t / COLS) * 8, x0 = t % COLS * 8; let best = 1e30, ba = 0;
      for (let a = 0; a < 8; a++) {
        let e = 0;
        for (let i = 0; i < 64 && e < best; i++) {
          const r = y0 + (i >> 3), x = column(r, x0 + (i & 7)); k1[i] = 0; m1[i] = 0; if (x < 0) continue; const n = r * W + x; d.fill(0); gap.fill(1e-9);
          for (let h = 0; h < H; h++) {
            const l = this.looks[h], T = l.T, w = l.w[n], o = (h * G + r) * 96 + a * 12;
            for (let q = 0; q < 3; q++) { const v = T[n * 3 + q], p0 = P[o + q], p1 = P[o + 3 + q], p2 = P[o + 6 + q], p3 = P[o + 9 + q]; let z = v - p0; d[0] += w * z * z; z = v - p1; d[1] += w * z * z; z = v - p2; d[2] += w * z * z; z = v - p3; d[3] += w * z * z; z = p0 - p1; gap[0] += w * z * z; z = p0 - p2; gap[1] += w * z * z; z = p0 - p3; gap[2] += w * z * z; z = p1 - p2; gap[3] += w * z * z; z = p1 - p3; gap[4] += w * z * z; z = p2 - p3; gap[5] += w * z * z; }
          }
          let m = 1e30; for (let z = 0; z < 6; z++) { const g = gap[z], da = d[A[z]], s = (da - d[B[z]] + g) / 2, u = clamp(s / g, 0, 1), v = da - 2 * u * s + u * u * g + GRAIN * u * (1 - u) * g; if (v < m) { m = v; k1[i] = z; m1[i] = u; } } e += m;
        }
        if (e < best) { best = e; ba = a; k0.set(k1); m0.set(m1); }
      }
      this.tile[t] = ba; total += best; for (let i = 0; i < 64; i++) { const r = y0 + (i >> 3), n = r * XW + x0 + (i & 7); this.pair[n] = k0[i]; this.mix[n] = m0[i]; this.dots[n] = m0[i] > (BAYER[(r & 3) * 4 + (i & 3)] + 0.5) / 16 ? B[k0[i]] : A[k0[i]]; }
    }
    return total;
  }
  solve(l, count) { // least squares for the lake's colors, tiles and mixes as they are
    const G = this.lines, E = this.steps * 4, N = new Float64Array(E * 16), Q = new Float64Array(E * 12); if (count) this.used.fill(0);
    for (let r = 0; r < G; r++) for (let X = 0; X < XW; X++) {
      const x = column(r, X); if (x < 0) continue; const n = r * XW + X, a = this.tile[(r >> 3) * COLS + (X >> 3)], u = this.mix[n], v = 1 - u, c0 = A[this.pair[n]], c1 = B[this.pair[n]], z = GRAIN * u * v, t = (r * W + x) * 3, w = l.w[r * W + x];
      for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const b = this.color(y, a) >> 2, g = this.weight[k * G + y] * w, o = b * 16, s = b * 12; if (count) this.used[b]++; N[o + c0 * 5] += g * (v * v + z); N[o + c1 * 5] += g * (u * u + z); N[o + c0 * 4 + c1] += g * (u * v - z); N[o + c1 * 4 + c0] += g * (u * v - z); for (let q = 0; q < 3; q++) { Q[s + c0 * 3 + q] += g * v * l.T[t + q]; Q[s + c1 * 3 + q] += g * u * l.T[t + q]; } }
    }
    const M = Array.from({ length: 4 }, () => new Float64Array(7));
    for (let b = this.low * 4; b < this.high * 4 + 4; b++) {
      for (let a = 0; a < 4; a++) { for (let c = 0; c < 4; c++) M[a][c] = N[b * 16 + a * 4 + c] + (a === c ? 1e-3 : 0); for (let q = 0; q < 3; q++) M[a][4 + q] = Q[b * 12 + a * 3 + q] + 1e-3 * l.C[b * 12 + a * 3 + q]; if (this.fixed[b * 4 + a]) { M[a].fill(0); M[a][a] = 1; for (let q = 0; q < 3; q++) M[a][4 + q] = l.C[b * 12 + a * 3 + q]; } }
      for (let a = 0; a < 4; a++) { let p = a; for (let c = a + 1; c < 4; c++) if (Math.abs(M[c][a]) > Math.abs(M[p][a])) p = c; const t = M[a]; M[a] = M[p]; M[p] = t; const d = M[a][a]; for (let k = a; k < 7; k++) M[a][k] /= d; for (let c = 0; c < 4; c++) if (c !== a) { const f = M[c][a]; for (let k = a; k < 7; k++) M[c][k] -= f * M[a][k]; } }
      for (let a = 0; a < 4; a++) for (let q = 0; q < 3; q++) l.C[b * 12 + a * 3 + q] = clamp(M[a][4 + q], 0, EYE[q]);
    }
  }
  add(l, k, r, x, d0, d1, d2) { const BW = this.BW, o = k * this.size, e = o + ((r + R) * BW + x + R) * 3; l.E[e] += d0; l.E[e + 1] += d1; l.E[e + 2] += d2; for (let j = 0, z = 0; j < KW; j++) { let p = o + ((r + j) * BW + x) * 3; for (let i = 0; i < KW; i++, z++, p += 3) { const c = KERNEL[z]; l.X[p] += c * d0; l.X[p + 1] += c * d1; l.X[p + 2] += c * d2; } } }
  fields(l) { // what is wrong now, as it is and blurred, for every shift
    l.E = l.E || new Float32Array(S * this.size); l.X = l.X || new Float32Array(S * this.size); l.E.fill(0); l.X.fill(0);
    for (let r = 0; r < this.lines; r++) for (let X = 0; X < XW; X++) { const x = column(r, X); if (x < 0) continue; const n = r * W + x, v = l.v[n]; for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= this.lines) continue; const c = (this.color(y, this.tile[(r >> 3) * COLS + (X >> 3)]) + this.dots[r * XW + X]) * 3; this.add(l, k, r, x, (l.C[c] - l.T[n * 3]) * v, (l.C[c + 1] - l.T[n * 3 + 1]) * v, (l.C[c + 2] - l.T[n * 3 + 2]) * v); } }
  }
  each() { // would another of its four colors suit a dot better?
    const G = this.lines, mid = KERNEL[R * KW + R] + EXACT; let count = 0;
    for (let r = 0; r < G; r++) for (let X = 0; X < XW; X++) {
      const x = column(r, X); if (x < 0) continue; const n = r * W + x, a = this.tile[(r >> 3) * COLS + (X >> 3)], i = this.dots[r * XW + X], f = ((r + R) * this.BW + x + R) * 3; let best = -1e-7, z = i;
      for (let c = 0; c < 4; c++) if (c !== i) {
        let t = 0; for (const l of this.looks) { const v = l.v[n]; for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const p = this.color(y, a) * 3, o = k * this.size + f; let s = 0, u = 0; for (let q = 0; q < 3; q++) { const d = (l.C[p + c * 3 + q] - l.C[p + i * 3 + q]) * v; s += d * d; u += d * (l.X[o + q] + EXACT * l.E[o + q]); } t += this.weight[k * G + y] * (s * mid + 2 * u); } }
        if (t < best) { best = t; z = c; }
      }
      if (z === i) continue; count++; this.dots[r * XW + X] = z;
      for (const l of this.looks) { const v = l.v[n]; for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const p = this.color(y, a) * 3; this.add(l, k, r, x, (l.C[p + z * 3] - l.C[p + i * 3]) * v, (l.C[p + z * 3 + 1] - l.C[p + i * 3 + 1]) * v, (l.C[p + z * 3 + 2] - l.C[p + i * 3 + 2]) * v); } }
    }
    return count;
  }
  members() { // which dots show which color, under every shift
    const G = this.lines, list = new Map();
    for (let r = 0; r < G; r++) for (let X = 0; X < XW; X++) { const x = column(r, X); if (x < 0) continue; for (let k = 0; k < S; k++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const c = this.color(y, this.tile[(r >> 3) * COLS + (X >> 3)]) + this.dots[r * XW + X]; if (this.fixed[c]) continue; if (!list.has(c)) list.set(c, []); list.get(c).push(k, r, x); } }
    return [...list].sort((a, b) => a[0] - b[0]);
  }
  weigh(l, m) { // how strongly a color's own dots add up through the blur
    const BW = this.BW, size = this.size / 3, mask = this.mask, at = i => m[i] * size + (m[i + 1] + R) * BW + m[i + 2] + R; let cc = 0; for (let i = 0; i < m.length; i += 3) mask[at(i)] = l.v[m[i + 1] * W + m[i + 2]];
    for (let i = 0; i < m.length; i += 3) { const k = m[i], r = m[i + 1], x = m[i + 2], g = l.v[r * W + x]; let s = 0; for (let j = 0, z = 0; j < KW; j++) { let p = k * size + (r + j) * BW + x; for (let q = 0; q < KW; q++, z++, p++) s += mask[p] * KERNEL[z]; } cc += this.weight[k * this.lines + r - SHIFTS[k]] * (g * s + EXACT * g * g); }
    for (let i = 0; i < m.length; i += 3) mask[at(i)] = 0; return cc;
  }
  recolor(l, list = this.members(), weights = []) { // move every color to where it helps most
    const G = this.lines, BW = this.BW; let count = 0;
    list.forEach(([c, m], n) => {
      const cc = weights[n] = weights[n] || this.weigh(l, m), ce = [0, 0, 0];
      for (let i = 0; i < m.length; i += 3) { const k = m[i], r = m[i + 1], x = m[i + 2], u = this.weight[k * G + r - SHIFTS[k]], g = l.v[r * W + x], f = k * this.size + ((r + R) * BW + x + R) * 3; for (let q = 0; q < 3; q++) ce[q] += u * g * (l.X[f + q] + EXACT * l.E[f + q]); }
      const d = [0, 0, 0]; let moved = false; for (let q = 0; q < 3; q++) { const st = EYE[q] / 31, v = Math.round(l.C[c * 3 + q] / st), z = clamp(Math.round((l.C[c * 3 + q] - ce[q] / cc) / st), 0, 31); d[q] = (z - v) * st; if (z !== v) moved = true; }
      if (!moved) return; count++; for (let q = 0; q < 3; q++) l.C[c * 3 + q] += d[q]; for (let i = 0; i < m.length; i += 3) { const v = l.v[m[i + 1] * W + m[i + 2]]; this.add(l, m[i], m[i + 1], m[i + 2], d[0] * v, d[1] * v, d[2] * v); }
    });
    return count;
  }
  error(l) { let s = 0, t = 0; const G = this.lines; for (let k = 0; k < S; k++) for (let r = 0; r < G; r++) { const y = r - SHIFTS[k]; if (y < 0 || y >= G) continue; const u = this.weight[k * G + y], o = (k * this.size / 3 + (r + R) * this.BW + R) * 3; for (let i = 0; i < W * 3; i++) s += u * l.E[o + i] * l.X[o + i]; t += u * W * 3; } return Math.max(0, s / t); }
  glints(targets) { // for every tile the one of the 32 colors that looks most like a flash of the brightest light nearby, and one for a dark dip
    const G = this.lines, light = new Uint8Array(this.tile.length), dark = new Uint8Array(this.tile.length), some = targets.map((_, i) => i).filter(i => i % Math.ceil(targets.length / 6) === 0);
    for (let t = 0; t < light.length; t++) {
      const y0 = Math.floor(t / COLS) * 8, c = t % COLS, x0 = Math.max(0, c * 8 - 4), x1 = Math.min(W, c * 8 + 8), lo = new Float64Array(32), hi = new Float64Array(32);
      for (const h of some) {
        const T = targets[h], l = this.all[h], here = [0, 0, 0], near = []; for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x1; x++) for (let q = 0; q < 3; q++) here[q] += T[(y * W + x) * 3 + q] / 8 / (x1 - x0);
        for (let y = 0; y < G; y++) for (let x = Math.max(0, x0 - 20); x < Math.min(W, x1 + 20); x++) { const n = (y * W + x) * 3; near.push([T[n], T[n + 1], T[n + 2]]); } near.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]); const top = near.slice(0, near.length >> 3), flash = [0, 1, 2].map(q => top.reduce((s, v) => s + v[q], 0) / top.length);
        for (let k = 0; k < 32; k++) { let a = 0, b = 0; for (let y = y0; y < y0 + 8; y++) { const o = (this.step[y * 2 + (k >> 4)] * 16 + (k & 15)) * 3; let e = 0, f = 0; for (let q = 0; q < 3; q++) { const v = l[o + q] / EYE[q] * 255, g = v - (here[q] + flash[q]) / 2 - 12, z = v - here[q] * 0.6; e += g * g; f += z * z; } a = Math.max(a, e); b = Math.max(b, f); } hi[k] += a; lo[k] += b; }
      }
      light[t] = hi.indexOf(Math.min(...hi)); dark[t] = lo.indexOf(Math.min(...lo));
    }
    return { light, dark };
  }
}
// targets: the calm lake for every look (see mirror), lines x 160 x 3 values, 0 to 255
// looks: for every look the whole picture's 73 x 16 colors, as glow.js makes them (15 bits each). The lake's own are replaced.
// options.taken: 1 for each of the 73 x 16 colors that the picture above and below the lake uses, see lake-rom.js
// Gives { dots: lines x 168, tile: a palette for each of the rows x 21 tiles, light, dark: palette * 4 + color for each tile, looks, error }
function bake(targets, looks, options) { const b = begin(targets, looks, options); return finish(b, Array.from({ length: b.tries }, (_, t) => attempt(b.share, t))); }
// the same in steps, so that the tries can run side by side, as in glow.js
function begin(targets, looks, options) {
  const o = Object.assign({ from: 80, lines: 32, tries: 3, rounds: 50, examples: 6 }, options), n = targets.length, m = Math.min(n, o.examples), pick = [...new Set(Array.from({ length: m }, (_, i) => m > 1 ? Math.round(i * (n - 1) / (m - 1)) : 0))];
  return { by: 'Lake', tries: o.tries, share: { o, targets: pick.map(i => targets[i]), looks: pick.map(i => looks[i]) }, targets, looks };
}
const start = ({ o, targets, looks }, seed) => { const f = new Fit(o.from, o.lines, seed, o.taken); f.looks = targets.map((t, i) => new Look(f, t, looks[i])); return f; };
function attempt(share, t) {
  const f = start(share, t + 1), rounds = share.o.rounds; for (let b = f.low; b <= f.high; b++) for (let k = 0; k < 4; k++) f.seed(b, k);
  for (let i = 0; i < rounds; i++) { f.assign(); const shake = i < rounds * 0.7 ? 0.03 : 0; f.looks.forEach((l, h) => f.solve(l, h === 0)); if (shake) for (let b = f.low * 4; b < f.high * 4 + 4; b++) if (!f.used[b] || f.rnd() < shake) f.seed(b >> 2, b & 3); }
  f.looks.forEach(l => l.snap()); const error = f.assign(); return { error, tile: f.tile, dots: f.dots, colors: f.looks.map(l => l.C) };
}
function finish({ share, targets, looks }, tried) {
  const n = targets.length, best = tried.reduce((a, b) => b.error < a.error ? b : a), f = start(share, 1); f.tile = best.tile; f.dots = best.dots; f.looks.forEach((l, i) => { l.C = best.colors[i]; });
  f.looks.forEach(l => f.fields(l)); for (let i = 0; i < 10; i++) { let c = f.each(); for (const l of f.looks) c += f.recolor(l); if (c < 15) break; } f.looks.forEach(l => f.fields(l)); for (let i = 0; i < 20 && f.each() > 10; i++);
  // the dots are done, every look gets its own colors for them
  for (let i = 0; i < f.dots.length; i++) { const d = f.dots[i]; f.pair[i] = d === 3 ? 2 : d ? d - 1 : 0; f.mix[i] = d ? 1 : 0; } f.all = []; const out = [], list = f.members(); let error = 0;
  for (let i = 0; i < n; i++) { const l = new Look(f, targets[i], looks[i]), weights = []; f.solve(l); l.snap(); f.fields(l); for (let k = 0; k < 8 && f.recolor(l, list, weights); k++); error += f.error(l) / n; f.all.push(l.C); out.push(l.colors()); }
  return Object.assign({ dots: f.dots, tile: f.tile, looks: out, error: Math.sqrt(error) * 255 }, f.glints(targets));
}
// 16 bytes for each of the rows x 21 tiles
function tiles(b) { const o = new Uint8Array(b.tile.length * 16); for (let t = 0; t < b.tile.length; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const d = b.dots[(Math.floor(t / COLS) * 8 + y) * XW + t % COLS * 8 + x]; o[t * 16 + y * 2] |= (d & 1) << 7 - x; o[t * 16 + y * 2 + 1] |= (d >> 1) << 7 - x; } return o; }
return { mirror, glitter, bake, begin, attempt, finish, tiles };
});
