// two-pictures.js: baked/glow.js with one thing more. bakeTwin() makes TWO pictures that take turns, so that the eye sees their average.
// The first one is what glow.js would make. The second is fitted to what the first leaves over, and its squares lie 4 dots further left.
// No dependencies, runs in Node and in a browser.
// SPDX-License-Identifier: MIT
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Glow = make(); })(this, function () {
'use strict';
const W = 160, H = 144, N = W * H;
// The eye minds green most. Errors are weighed with these.
const EYE = [1, 1.35, 0.85];
const A = [0, 0, 0, 1, 1, 2], B = [1, 2, 3, 2, 3, 3];           // the six pairs of four colors
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function random(seed) { let s = (seed * 7919 + 17) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// The console shows 32 colors at a time: palettes 0 to 7 with 4 colors each. Every P lines 16 of them are replaced, palettes
// 0 to 3 and 4 to 7 in turns. A "step" is one such group of 16. Step 0 (for 4 to 7) and step 1 (for 0 to 3) are there before line 0.
const steps = P => Math.ceil(H / P) + 1;
function stepOf(P, late = 0) {
  const t = new Uint8Array(H * 2);
  for (let y = 0; y < H; y++) for (let set = 0; set < 2; set++) { const b = Math.max(0, Math.floor((y - late) / P)), k = set === (b & 1) ? b : b - 1; t[y * 2 + set] = k < 0 ? 0 : k + 1; }
  return t;
}
const firstLine = (P, i, late = 0) => i <= 1 ? 0 : (i - 1) * P + late;
const lastLine = (P, i, late = 0) => Math.min(H, late + (i === 0 ? P : (i - 1) * P + 2 * P));

// ---- the pictures to match, all at once -------------------------------------------------------------------------------------
// looks: Float32Array(N * 3) each, 0 to 1 as shown on the screen. They share their tiles, only the colors differ.
// Every pixel becomes one point: its colors in all looks, reduced to the few directions that matter.
function prepare(looks, most, mind) {
  const K = looks.length, F = K * 3, w = new Float32Array(N), clamp = (v, m) => v < 0 ? 0 : v > m ? m : v;
  // How calm is the picture here? Open sky counts a lot, busy leaves little: the eye finds squares in calm areas.
  for (const p of looks) {
    const s = new Float32Array(N * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let q = 0; q < 3; q++) {
      let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += (2 - Math.abs(j)) * (2 - Math.abs(i)) * p[(clamp(y + j, H - 1) * W + clamp(x + i, W - 1)) * 3 + q];
      s[(y * W + x) * 3 + q] = v / 16;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let a = 0; const c = (y * W + x) * 3;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const o = (clamp(y + j, H - 1) * W + clamp(x + i, W - 1)) * 3; for (let q = 0; q < 3; q++) { const d = s[o + q] - s[c + q]; a += d * d; } }
      a = a / 75 * 65025 / 49; w[y * W + x] += Math.max(0.05, 1 / (1 + a)) / K;
    }
  }
  if (mind) for (let n = 0; n < N; n++) w[n] = Math.max(w[n], mind[n]); // spots the maker asks us to care about
  const mean = new Float64Array(F), cov = Array.from({ length: F }, () => new Float64Array(F)), v = new Float64Array(F); let sum = 0;
  const at = (n, out) => { for (let k = 0; k < K; k++) for (let q = 0; q < 3; q++) out[k * 3 + q] = looks[k][n * 3 + q] * EYE[q]; };
  for (let n = 0; n < N; n++) { at(n, v); sum += w[n]; for (let f = 0; f < F; f++) mean[f] += w[n] * v[f]; }
  for (let f = 0; f < F; f++) mean[f] /= sum;
  for (let n = 0; n < N; n++) { at(n, v); for (let f = 0; f < F; f++) v[f] -= mean[f]; for (let f = 0; f < F; f++) for (let g = f; g < F; g++) cov[f][g] += w[n] * v[f] * v[g]; }
  for (let f = 0; f < F; f++) for (let g = 0; g < f; g++) cov[f][g] = cov[g][f];
  const { values, vectors } = eigen(cov); let D = Math.min(F, 3);
  const all = values.reduce((a, b) => a + Math.max(0, b), 0); let got = values.slice(0, D).reduce((a, b) => a + b, 0);
  while (D < Math.min(F, most) && got < all * 0.9995) got += values[D++];
  const axes = vectors.slice(0, D), T = new Float32Array(N * D);
  for (let n = 0; n < N; n++) { at(n, v); for (let d = 0; d < D; d++) { let s = 0; for (let f = 0; f < F; f++) s += (v[f] - mean[f]) * axes[d][f]; T[n * D + d] = s; } }
  // a point rounded to colors the console has, in every look
  const full = new Float64Array(F), round = (c, o) => {
    for (let f = 0; f < F; f++) { let s = mean[f]; for (let d = 0; d < D; d++) s += axes[d][f] * c[o + d]; const e = EYE[f % 3]; full[f] = Math.round(clamp(s / e, 1) * 31) / 31 * e - mean[f]; }
    for (let d = 0; d < D; d++) { let s = 0; for (let f = 0; f < F; f++) s += axes[d][f] * full[f]; c[o + d] = s; }
  };
  return { T, w, D, round, axes };
}
function eigen(m) { // Jacobi, largest first
  const n = m.length, a = m.map(r => Float64Array.from(r)), v = a.map((r, i) => { const e = new Float64Array(n); e[i] = 1; return e; });
  for (let s = 0; s < 60; s++) {
    let off = 0, tr = 0; for (let i = 0; i < n; i++) { tr += Math.abs(a[i][i]); for (let j = i + 1; j < n; j++) off += Math.abs(a[i][j]); } if (off <= tr * 1e-10) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), z = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - z * y; a[k][q] = z * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - z * y; a[q][k] = z * x + c * y; }
      for (let k = 0; k < n; k++) { const x = v[p][k], y = v[q][k]; v[p][k] = c * x - z * y; v[q][k] = z * x + c * y; }
    }
  }
  const o = [...a.keys()].sort((i, j) => a[j][j] - a[i][i]); return { values: o.map(i => a[i][i]), vectors: o.map(i => v[i]) };
}

// ---- first pass: which colors, and which palette for each tile. Dithering between two colors is part of the plan ------------
function plan(pic, P, opt, rnd, start, sx = 0, late = 0) {
  const COLS = sx ? 21 : 20, CELLS = COLS * 18;
  const { T, w, D, round } = pic, S = steps(P), of = stepOf(P, late), lam = opt.grain, E = S * 16;
  let C = new Float32Array(E * D); const tile = new Uint8Array(CELLS).fill(255), err = new Float32Array(CELLS), pair = new Uint8Array(N), mix = new Float32Array(N), gap = new Float32Array(S * 4 * 6);
  const k0 = new Uint8Array(64), m0 = new Float32Array(64), k1 = new Uint8Array(64), m1 = new Float32Array(64), dist = new Float32Array(4);
  const NN = new Float64Array(S * 4 * 16), SS = new Float64Array(S * 4 * 4 * D), used = new Uint32Array(S * 4);
  function seed(i, slot, col) { // four colors that lie far apart, from one tile
    const a = Math.min(H - 1, firstLine(P, i, late)), b = Math.max(a + 1, lastLine(P, i, late)), o = (i * 16 + slot * 4) * D, got = [];
    while (got.length < 4) { let best = -1, pick = 0; for (let k = 0; k < 10; k++) { const n = (a + Math.floor(rnd() * (b - a))) * W + Math.min(W - 1, Math.max(0, col * 8 - sx + Math.floor(rnd() * 8))); let d = 1e9; for (const g of got) { let e = 0; for (let q = 0; q < D; q++) { const z = T[n * D + q] - T[g * D + q]; e += z * z; } if (e < d) d = e; } d *= rnd(); if (d > best) { best = d; pick = n; } } got.push(pick); }
    got.forEach((n, k) => { for (let q = 0; q < D; q++) C[o + k * D + q] = T[n * D + q]; });
  }
  if (start) C.set(start); else for (let i = 0; i < S; i++) for (let s = 0; s < 4; s++) seed(i, s, Math.floor(rnd() * COLS));
  function pass(learn, shake, everything) {
    for (let i = 0; i < S * 4; i++) for (let z = 0; z < 6; z++) { let e = 1e-9; for (let q = 0; q < D; q++) { const d = C[(i * 4 + A[z]) * D + q] - C[(i * 4 + B[z]) * D + q]; e += d * d; } gap[i * 6 + z] = e; }
    if (learn) { NN.fill(0); SS.fill(0); used.fill(0); } let total = 0;
    for (let t = 0; t < CELLS; t++) {
      const y0 = Math.floor(t / COLS) * 8, x0 = t % COLS * 8 - sx, xa = Math.max(0, -x0), xb = Math.min(8, W - x0), was = tile[t]; let best = 1e30, ba = 0;
      for (let turn = 0; turn < 8; turn++) {
        let a = turn; if (was < 8) { if (turn === 0) a = was; else if (turn <= was) a = turn - 1; if (turn && !everything && rnd() > 0.3) continue; }
        let e = 0;
        for (let y = 0; y < 8 && e < best; y++) {
          const i = of[(y0 + y) * 2 + (a >> 2)] * 4 + (a & 3), c = i * 4 * D, g = i * 6; let n = (y0 + y) * W + x0 + xa;
          for (let x = xa; x < xb; x++, n++) {
            const p = n * D; let d0 = 0, d1 = 0, d2 = 0, d3 = 0;
            for (let q = 0; q < D; q++) { const v = T[p + q]; let z = v - C[c + q]; d0 += z * z; z = v - C[c + D + q]; d1 += z * z; z = v - C[c + 2 * D + q]; d2 += z * z; z = v - C[c + 3 * D + q]; d3 += z * z; }
            dist[0] = d0; dist[1] = d1; dist[2] = d2; dist[3] = d3; let be = 1e30, k = 0, u = 0;
            for (let z = 0; z < 6; z++) { const gg = gap[g + z], da = dist[A[z]], s = (da - dist[B[z]] + gg) * 0.5; let f = s / gg; f = f < 0 ? 0 : f > 1 ? 1 : f; const v = da - 2 * f * s + f * f * gg + lam * f * (1 - f) * gg; if (v < be) { be = v; k = z; u = f; } }
            if (be > 0) e += w[n] * be; k1[y * 8 + x] = k; m1[y * 8 + x] = u;
          }
        }
        if (e < best) { best = e; ba = a; k0.set(k1); m0.set(m1); }
      }
      tile[t] = ba; err[t] = best; total += best;
      for (let y = 0; y < 8; y++) {
        const i = of[(y0 + y) * 2 + (ba >> 2)] * 4 + (ba & 3); if (learn) used[i]++;
        for (let x = xa; x < xb; x++) {
          const n = (y0 + y) * W + x0 + x, k = k0[y * 8 + x], f = m0[y * 8 + x]; pair[n] = k; mix[n] = f;
          if (learn) { const a = A[k], b = B[k], g = w[n], u = 1 - f, z = lam * u * f, o = i * 16; NN[o + a * 5] += g * (u * u + z); NN[o + b * 5] += g * (f * f + z); NN[o + a * 4 + b] += g * (u * f - z); NN[o + b * 4 + a] += g * (u * f - z); const r = i * 4 * D; for (let q = 0; q < D; q++) { SS[r + a * D + q] += g * u * T[n * D + q]; SS[r + b * D + q] += g * f * T[n * D + q]; } }
        }
      }
    }
    if (learn) for (let i = 0; i < S * 4; i++) {
      if (!used[i] || rnd() < shake) { // give a palette nobody needs to the row's worst tile
        const s = i >> 2, a = Math.min(H - 1, firstLine(P, s, late)) >> 3, b = (Math.max(1, lastLine(P, s, late)) - 1) >> 3, r = a + Math.floor(rnd() * (b - a + 1)); let e = 0; for (let c = 0; c < COLS; c++) e += err[r * COLS + c]; e *= rnd(); let c = 0; while (c < COLS - 1 && e > err[r * COLS + c]) { e -= err[r * COLS + c]; c++; } seed(s, i & 3, c); continue;
      }
      solve4(NN, i * 16, SS, C, i * 4 * D, D);
    }
    return total;
  }
  let low = 1e30, keep = C.slice(); const it = opt.rounds;
  for (let i = 0; i < it; i++) { const c = C.slice(), e = pass(true, i < it * 0.7 ? (start ? 0.004 : 0.03) : 0, i % 4 === 0 || i > it - 6); if (i % 4 === 0 || i > it - 6) if (e < low) { low = e; keep = c; } }
  C = keep; for (let i = 0; i < E; i++) round(C, i * D); low = pass(false, 0, true);
  const dots = new Uint8Array(N);
  for (let n = 0; n < N; n++) dots[n] = mix[n] > (BAYER[(Math.floor(n / W) & 3) * 4 + (n % W & 3)] + 0.5) / 16 ? B[pair[n]] : A[pair[n]];
  return { colors: C, tile, dots, error: low };
}
const M4 = Array.from({ length: 4 }, () => new Float64Array(20));
function solve4(NN, no, SS, C, co, D) { // least squares for the four colors of one palette
  const L = 4 + D; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) M4[a][b] = NN[no + a * 4 + b] + (a === b ? 1e-3 : 0); for (let q = 0; q < D; q++) M4[a][4 + q] = SS[co + a * D + q] + 1e-3 * C[co + a * D + q]; }
  for (let a = 0; a < 4; a++) { let p = a; for (let b = a + 1; b < 4; b++) if (Math.abs(M4[b][a]) > Math.abs(M4[p][a])) p = b; const t = M4[a]; M4[a] = M4[p]; M4[p] = t; const d = M4[a][a]; for (let k = a; k < L; k++) M4[a][k] /= d; for (let b = 0; b < 4; b++) if (b !== a) { const f = M4[b][a]; if (f) for (let k = a; k < L; k++) M4[b][k] -= f * M4[a][k]; } }
  for (let a = 0; a < 4; a++) for (let q = 0; q < D; q++) C[co + a * D + q] = M4[a][4 + q];
}

// ---- second pass: every dot again, judged through a soft blur as the eye does, across the edges of the tiles ----------------
const R = 4, BW = W + 2 * R, BH = H + 2 * R, KW = 2 * R + 1;
function blur(sigma) { const k = new Float32Array(KW * KW); let t = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) t += k[(j + R) * KW + i + R] = Math.exp(-(i * i + j * j) / (4 * sigma * sigma)); for (let i = 0; i < k.length; i++) k[i] /= t; return k; }
class Dots {
  constructor(pic, P, opt, fit, before, sx = 0, late = 0) {
    this.sx = sx; this.cols = sx ? 21 : 20;
    Object.assign(this, { P, D: pic.D, T: pic.T, round: pic.round, C: fit.colors, tile: fit.tile, dots: fit.dots, of: stepOf(P, late), K: blur(opt.blur), mu: opt.exact, nu: before ? (opt.twin !== undefined ? opt.twin : opt.calm) : 0 });
    const D = this.D; this.g = Float32Array.from(pic.w, Math.sqrt); this.X = new Float32Array(BW * BH * D); this.E = new Float32Array(N * D); this.back = null; this.d = new Float32Array(D);
    if (before) { // stay close to the picture before, apart from what really changed
      this.back = new Float32Array(N * D); const f = -this.nu / (this.mu + this.nu);
      for (let n = 0; n < N; n++) for (let q = 0; q < D; q++) this.back[n * D + q] = f * before[n * D + q] * this.g[n];
    }
    for (let n = 0; n < N; n++) { const c = this.color(n, this.tile[this.t(n)]) + this.dots[n] * D; for (let q = 0; q < D; q++) this.d[q] = this.C[c + q] - this.T[n * D + q]; this.add(n, this.d); }
  }
  t(n) { return (Math.floor(n / W) >> 3) * this.cols + (n % W + this.sx >> 3); }
  color(n, a) { return (this.of[Math.floor(n / W) * 2 + (a >> 2)] * 16 + (a & 3) * 4) * this.D; }
  add(n, d) {
    const D = this.D, g = this.g[n], X = this.X, K = this.K, y = Math.floor(n / W), x = n % W; for (let q = 0; q < D; q++) this.E[n * D + q] += d[q] * g;
    for (let q = 0; q < D; q++) { const v = d[q] * g; if (v === 0) continue; for (let j = 0, k = 0; j < KW; j++) { let o = ((y + j) * BW + x) * D + q; for (let i = 0; i < KW; i++, k++, o += D) X[o] += K[k] * v; } }
  }
  gain(n, p, c) { // what replacing color p by color c at dot n would cost
    const D = this.D, C = this.C, g = this.g[n], x = ((Math.floor(n / W) + R) * BW + n % W + R) * D, m = this.mu + this.nu, e = n * D; let s = 0, t = 0, u = 0;
    for (let q = 0; q < D; q++) { const d = (C[c + q] - C[p + q]) * g; s += d * d; t += d * this.X[x + q]; u += d * (this.E[e + q] + (this.back ? this.back[e + q] : 0)); }
    return s * (this.K[R * KW + R] + m) + 2 * t + 2 * m * u;
  }
  set(n, p, c) { const D = this.D; for (let q = 0; q < D; q++) this.d[q] = this.C[c + q] - this.C[p + q]; this.add(n, this.d); }
  each() { let k = 0; const D = this.D; for (let n = 0; n < N; n++) { const b = this.color(n, this.tile[this.t(n)]), i = this.dots[n]; let be = -1e-7, z = i; for (let j = 0; j < 4; j++) if (j !== i) { const v = this.gain(n, b + i * D, b + j * D); if (v < be) { be = v; z = j; } } if (z !== i) { this.set(n, b + i * D, b + z * D); this.dots[n] = z; k++; } } return k; }
  palettes() { // would another palette suit a tile better?
    const D = this.D, X = this.X, E = this.E, L = 8 + 2 * R, COLS = this.cols; let count = 0; const sx = new Float32Array(L * L * D), se = new Float32Array(64 * D), bx = new Float32Array(L * L * D), be = new Float32Array(64 * D), ni = new Uint8Array(64), bi = new Uint8Array(64);
    const copy = (y0, x0, x, e, back) => {
      const a = Math.max(0, x0), b = Math.min(BW, x0 + L), c = Math.max(0, x0), f = Math.min(W, x0 + 8);
      for (let j = 0; j < L; j++) { const o = ((y0 + j) * BW + a) * D, p = (j * L + a - x0) * D, z = (b - a) * D; if (back) X.set(x.subarray(p, p + z), o); else x.set(X.subarray(o, o + z), p); }
      for (let j = 0; j < 8; j++) { const o = ((y0 + j) * W + c) * D, p = (j * 8 + c - x0) * D, z = (f - c) * D; if (back) E.set(e.subarray(p, p + z), o); else e.set(E.subarray(o, o + z), p); } };
    for (let t = 0; t < COLS * 18; t++) {
      const y0 = Math.floor(t / COLS) * 8, x0 = t % COLS * 8 - this.sx, a0 = this.tile[t], off = k => { const x = x0 + (k & 7); return x < 0 || x >= W; }; let best = -1e-6, ba = -1; copy(y0, x0, sx, se);
      for (let a = 0; a < 8; a++) if (a !== a0) {
        let tot = 0;
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 64; k++) {
          if (off(k)) continue;
          const n = (y0 + (k >> 3)) * W + x0 + (k & 7), c = this.color(n, a), p = pass ? c + ni[k] * D : this.color(n, a0) + this.dots[n] * D; let e = 1e30, z = 0;
          for (let j = 0; j < 4; j++) { const v = this.gain(n, p, c + j * D); if (v < e) { e = v; z = j; } } if (pass && e >= 0) continue; tot += e; this.set(n, p, c + z * D); ni[k] = z;
        }
        if (tot < best) { best = tot; ba = a; bi.set(ni); copy(y0, x0, bx, be); } copy(y0, x0, sx, se, true);
      }
      if (ba >= 0) { count++; this.tile[t] = ba; for (let k = 0; k < 64; k++) if (!off(k)) this.dots[(y0 + (k >> 3)) * W + x0 + (k & 7)] = bi[k]; copy(y0, x0, bx, be, true); }
    }
    return count;
  }
  members() { // which dots show which color
    if (this.list) return this.list; const m = Array.from({ length: steps(this.P) * 16 }, () => []); for (let n = 0; n < N; n++) m[this.color(n, this.tile[this.t(n)]) / this.D + this.dots[n]].push(n); return m;
  }
  weigh(m) { // how strongly a color's own dots add up through the blur
    const M = this.mask || (this.mask = new Float32Array(BW * BH)); for (const n of m) M[(Math.floor(n / W) + R) * BW + n % W + R] = this.g[n]; let s = 0;
    for (const n of m) { const y = Math.floor(n / W), x = n % W; let a = 0; for (let j = 0, k = 0; j < KW; j++) { let o = (y + j) * BW + x; for (let i = 0; i < KW; i++, k++, o++) if (M[o]) a += M[o] * this.K[k]; } s += this.g[n] * (a + (this.mu + this.nu) * this.g[n]); }
    for (const n of m) M[(Math.floor(n / W) + R) * BW + n % W + R] = 0; return s;
  }
  recolor(list, weights) { // move every color to where it helps most
    const D = this.D, C = this.C, m = this.mu + this.nu, was = new Float32Array(D), ce = new Float64Array(D); let count = 0; list = list || this.members();
    list.forEach((dots, i) => {
      if (!dots.length) return; const cc = weights ? weights[i] : this.weigh(dots), o = i * D; ce.fill(0);
      for (const n of dots) { const g = this.g[n], x = ((Math.floor(n / W) + R) * BW + n % W + R) * D; for (let q = 0; q < D; q++) ce[q] += g * (this.X[x + q] + m * (this.E[n * D + q] + (this.back ? this.back[n * D + q] : 0))); }
      for (let q = 0; q < D; q++) { was[q] = C[o + q]; C[o + q] -= ce[q] / cc; } this.round(C, o); let s = 0, t = 0; for (let q = 0; q < D; q++) { const d = this.d[q] = C[o + q] - was[q]; s += d * d; t += d * ce[q]; }
      if (s < 1e-9 || s * cc + 2 * t >= 0) { for (let q = 0; q < D; q++) C[o + q] = was[q]; return; } count++; for (const n of dots) this.add(n, this.d);
    });
    return count;
  }
  run(rounds) { for (let i = 0; i < rounds; i++) { let c = this.each(); if (i % 2 === 0) c += this.palettes(); c += this.each() + this.recolor(); if (c < 20) break; } for (let i = 0; i < 20 && this.each() > 10; i++); return this; }
  left() { const o = new Float32Array(N * this.D); for (let n = 0; n < N; n++) { const c = this.color(n, this.tile[this.t(n)]) + this.dots[n] * this.D; for (let q = 0; q < this.D; q++) o[n * this.D + q] = this.C[c + q] - this.T[n * this.D + q]; } return o; }
}

// ---- two pictures that take turns, 30 times a second each. The eye sees their average ----------------------------------------
// The second one's squares lie half a square further left, and its colors change a line later, so no edge is in the same place twice.
// Differences in brightness flicker, differences in color alone hardly do: `steady` says how much brightness has to stay the same.
const LUMA = [0.2126, 0.7152, 0.0722];
function bakeTwin(looks, options, fitOn, say) {
  const opt = Object.assign({}, DEFAULTS, { steady: 1, turns: 3, shift: 4, late: 1 }, options), P = opt.every, on = fitOn || looks.map((_, i) => i), pic = prepare(on.map(i => looks[i]), opt.axes, opt.mind), D = pic.D, SX = [0, opt.shift], LT = [0, opt.late]; say = say || (() => {});
  const f = SX.map((sx, k) => { let best = null; for (let t = 0; t < opt.tries; t++) { const p = plan(pic, P, opt, random(opt.seed + t + 50 * k), null, sx, LT[k]); if (!best || p.error < best.error) best = p; } return best; });
  const shown = (C, D, tile, dots, k) => { const o = new Float32Array(N * D), of = stepOf(P, LT[k]), cols = SX[k] ? 21 : 20; for (let n = 0; n < N; n++) { const y = Math.floor(n / W), a = tile[(y >> 3) * cols + (n % W + SX[k] >> 3)], c = (of[y * 2 + (a >> 2)] * 16 + (a & 3) * 4 + dots[n]) * D; for (let q = 0; q < D; q++) o[n * D + q] = C[c + q]; } return o; };
  // brightness in every look is a direction among the reduced ones. G = 1 + steady * those directions; S is its root
  const metric = (axes, D, K) => { const G = Array.from({ length: D }, (_, i) => Float64Array.from({ length: D }, (_, j) => i === j ? 1 : 0)), s = LUMA.map((v, q) => v / EYE[q]), z = s.reduce((a, v) => a + v * v, 0);
    for (let k = 0; k < K; k++) { const l = Float64Array.from({ length: D }, (_, d) => s.reduce((a, v, q) => a + v * axes[d][k * 3 + q], 0)); for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) G[i][j] += opt.steady * l[i] * l[j] / z; }
    const e = eigen(G.map(r => Float64Array.from(r))), root = p => G.map((_, i) => Float64Array.from({ length: D }, (_, j) => e.values.reduce((a, v, m) => a + Math.pow(v, p) * e.vectors[m][i] * e.vectors[m][j], 0))); return { S: root(0.5), U: root(-0.5), I: root(-1), G }; };
  const mul = (v, M, D) => { const o = new Float32Array(v.length), t = new Float64Array(D); for (let n = 0; n < v.length; n += D) { t.fill(0); for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) t[i] += M[i][j] * v[n + j]; for (let i = 0; i < D; i++) o[n + i] = t[i]; } return o; };
  // least of |p + q - 2T|^2 + steady |brightness(p - q)|^2: p = q + 2 G^-1 (T - q), measured with G
  const goal = (base, other, m) => { const d = new Float32Array(other.length); for (let i = 0; i < d.length; i++) d[i] = 2 * (base.T[i] - other[i]); const e = mul(d, m.I, base.D); for (let i = 0; i < d.length; i++) e[i] += other[i];
    return Object.assign({}, base, { T: mul(e, m.S, base.D), round: (c, o) => { const v = mul(c.subarray(o, o + base.D), m.U, base.D); base.round(v, 0); c.set(mul(v, m.S, base.D), o); } }); };
  const M = metric(pic.axes, D, on.length), d = [null, null], first = new Dots(pic, P, opt, f[0], null, SX[0], LT[0]).run(opt.keep ? opt.touch : opt.touch >> 1);
  if (opt.keep) d[0] = first; let C = [first.C, f[1].colors], seen = [shown(first.C, D, first.tile, first.dots, 0), null], got = [first, f[1]];
  for (let r = 0; r < opt.turns; r++) for (const k of opt.keep ? [1] : [1, 0]) { const g = goal(pic, seen[1 - k], M), e = new Dots(g, P, opt, { colors: mul(C[k], M.S, D), tile: got[k].tile, dots: got[k].dots }, null, SX[k], LT[k]).run(r === opt.turns - 1 ? opt.touch : opt.touch >> 1); got[k] = e; d[k] = e; C[k] = mul(e.C, M.U, D); seen[k] = shown(C[k], D, e.tile, e.dots, k); }
  const two = d.map((q, k) => ({ every: P, shift: SX[k], late: LT[k], dots: q.dots, tile: q.tile, colors: [], axes: D })), lists = d.map(q => { q.list = null; return q.members(); }), one3 = metric([0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? 1 : 0)), 3, 1); let weights = [null, null];
  looks.forEach(p => {
    const one = { T: Float32Array.from(p, (v, i) => v * EYE[i % 3]), w: pic.w, D: 3, round: (c, o) => { for (let q = 0; q < 3; q++) c[o + q] = Math.round(Math.min(1, Math.max(0, c[o + q] / EYE[q])) * 31) / 31 * EYE[q]; } };
    let C = lists.map(list => { const c = new Float32Array(steps(P) * 48); list.forEach((m, i) => { if (!m.length) return; let s = 0; for (const n of m) { s += pic.w[n]; for (let q = 0; q < 3; q++) c[i * 3 + q] += pic.w[n] * one.T[n * 3 + q]; } for (let q = 0; q < 3; q++) c[i * 3 + q] /= s; one.round(c, i * 3); }); return c; });
    let s = [0, 1].map(k => shown(C[k], 3, two[k].tile, two[k].dots, k));
    if (opt.keep) { const e = new Dots(one, P, opt, { colors: C[0], tile: two[0].tile, dots: two[0].dots }, null, SX[0], LT[0]); weights[0] = weights[0] || lists[0].map(m => m.length ? e.weigh(m) : 0); for (let i = 0; i < 14; i++) if (e.recolor(lists[0], weights[0]) < 8) break; C[0] = e.C; s[0] = shown(C[0], 3, two[0].tile, two[0].dots, 0); }
    for (let r = 0; r < 4; r++) for (const k of opt.keep ? [1] : [0, 1]) { if (opt.keep && r) break; const g = goal(one, s[1 - k], one3), e = new Dots(g, P, opt, { colors: mul(C[k], one3.S, 3), tile: two[k].tile, dots: two[k].dots }, null, SX[k], LT[k]); weights[k] = weights[k] || lists[k].map(m => m.length ? e.weigh(m) : 0); for (let i = 0; i < 5; i++) if (e.recolor(lists[k], weights[k]) < 8) break; C[k] = mul(e.C, one3.U, 3); s[k] = shown(C[k], 3, two[k].tile, two[k].dots, k); }
    two.forEach((o, k) => { const c = new Uint16Array(steps(P) * 16); for (let i = 0; i < c.length; i++) { let v = 0; for (let q = 0; q < 3; q++) v |= Math.min(31, Math.max(0, Math.round(C[k][i * 3 + q] / EYE[q] * 31))) << (5 * q); c[i] = v; } o.colors.push(c); });
  });
  say(1); return two;
}
function showTwin(b, look) { // one of the two
  const o = new Uint8Array(N * 3), of = stepOf(b.every, b.late), c = b.colors[look || 0], cols = b.shift ? 21 : 20;
  for (let n = 0; n < N; n++) { const y = Math.floor(n / W), a = b.tile[(y >> 3) * cols + (n % W + b.shift >> 3)], v = c[of[y * 2 + (a >> 2)] * 16 + (a & 3) * 4 + b.dots[n]]; for (let q = 0; q < 3; q++) o[n * 3 + q] = Math.round((v >> 5 * q & 31) * 255 / 31); }
  return o;
}

const DEFAULTS = { every: 2, tries: 4, rounds: 160, grain: 0.6, blur: 1.5, exact: 0.08, calm: 0.1, touch: 24, seed: 1, axes: 8 };
// looks: pictures that share their tiles. fitOn: indexes of the looks the tiles are made for (all of them if left out).
// Returns { every, dots (N), tile (360), colors: [Uint16Array(steps * 16) for each look] }
function bake(looks, options, fitOn, say) {
  const opt = Object.assign({}, DEFAULTS, options), P = opt.every, on = fitOn || looks.map((_, i) => i), pic = prepare(on.map(i => looks[i]), opt.axes, opt.mind); say = say || (() => {});
  let best = null; for (let t = 0; t < (opt.start ? 1 : opt.tries); t++) { const f = plan(pic, P, opt, random(opt.seed + t), opt.start); if (!best || f.error < best.error) best = f; say((t + 1) / (opt.tries + 2)); }
  const d = new Dots(pic, P, opt, best, opt.before).run(opt.touch), list = d.members(); say((opt.tries + 1) / (opt.tries + 2));
  // the tiles are done. Now the best colors for every look
  const out = { every: P, dots: d.dots, tile: d.tile, colors: [], planned: d.C, left: d.left(), axes: pic.D };
  let weights = null, last = null;
  looks.forEach(p => {
    const one = { T: Float32Array.from(p, (v, i) => v * EYE[i % 3]), w: pic.w, D: 3, round: (c, o) => { for (let q = 0; q < 3; q++) c[o + q] = Math.round(Math.min(1, Math.max(0, c[o + q] / EYE[q])) * 31) / 31 * EYE[q]; } };
    const C = new Float32Array(steps(P) * 48); list.forEach((m, i) => { if (!m.length) { if (last) for (let q = 0; q < 3; q++) C[i * 3 + q] = last[i * 3 + q]; return; } let s = 0; for (const n of m) { s += pic.w[n]; for (let q = 0; q < 3; q++) C[i * 3 + q] += pic.w[n] * one.T[n * 3 + q]; } for (let q = 0; q < 3; q++) C[i * 3 + q] /= s; one.round(C, i * 3); });
    const e = new Dots(one, P, Object.assign({}, opt, { calm: 0 }), { colors: C, tile: d.tile, dots: d.dots }); weights = weights || list.map(m => m.length ? e.weigh(m) : 0);
    for (let i = 0; i < 14; i++) if (e.recolor(list, weights) < 8) break;
    const c = new Uint16Array(steps(P) * 16); for (let i = 0; i < c.length; i++) { let v = 0; for (let q = 0; q < 3; q++) v |= Math.round(C[i * 3 + q] / EYE[q] * 31) << (5 * q); c[i] = v; } out.colors.push(c); last = C;
  });
  say(1); return out;
}
// the picture a console will show, 5 bits a channel spread to 8
function show(b, look) {
  const o = new Uint8Array(N * 3), of = stepOf(b.every), c = b.colors[look || 0];
  for (let n = 0; n < N; n++) { const y = Math.floor(n / W), a = b.tile[(y >> 3) * 20 + (n % W >> 3)], v = c[of[y * 2 + (a >> 2)] * 16 + (a & 3) * 4 + b.dots[n]]; for (let q = 0; q < 3; q++) o[n * 3 + q] = Math.round((v >> 5 * q & 31) * 255 / 31); }
  return o;
}
// 5760 bytes of tiles, then 360 of attributes
function tiles(b) { const o = new Uint8Array(6120); for (let n = 0; n < N; n++) { const y = Math.floor(n / W), x = n % W, t = (y >> 3) * 20 + (x >> 3), v = b.dots[n], at = t * 16 + (y & 7) * 2, bit = 0x80 >> (x & 7); if (v & 1) o[at] |= bit; if (v & 2) o[at + 1] |= bit; } o.set(b.tile, 5760); return o; }
function colors(b, look) { const c = b.colors[look || 0], o = new Uint8Array(c.length * 2); c.forEach((v, i) => { o[i * 2] = v & 255; o[i * 2 + 1] = v >> 8; }); return o; }
return { bakeTwin, showTwin, W, H, N, steps, bake, show, tiles, colors, DEFAULTS };
});
