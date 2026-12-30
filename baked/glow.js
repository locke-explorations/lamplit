// glow.js: turns lit pictures into data that an ordinary Game Boy Color can show. No dependencies, runs in Node and in a browser.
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
function stepOf(P) {
  const t = new Uint8Array(H * 2);
  for (let y = 0; y < H; y++) for (let set = 0; set < 2; set++) { const b = Math.floor(y / P), k = set === (b & 1) ? b : b - 1; t[y * 2 + set] = k < 0 ? 0 : k + 1; }
  return t;
}
const firstLine = (P, i) => i === 0 ? 0 : (i - 1) * P;
const lastLine = (P, i) => Math.min(H, i === 0 ? P : (i - 1) * P + 2 * P);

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
  return { T, w, D, mean, axes };
}
// gives a function that rounds a point to colors the console has, in every look
function rounding({ D, mean, axes }) {
  const F = mean.length, full = new Float64Array(F);
  return (c, o) => {
    for (let f = 0; f < F; f++) { let s = mean[f]; for (let d = 0; d < D; d++) s += axes[d][f] * c[o + d]; const e = EYE[f % 3]; full[f] = Math.round(Math.min(1, Math.max(0, s / e)) * 31) / 31 * e - mean[f]; }
    for (let d = 0; d < D; d++) { let s = 0; for (let f = 0; f < F; f++) s += axes[d][f] * full[f]; c[o + d] = s; }
  };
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

// what a dot costs between two colors, at the best mix of them. a and b: how far it is from each, gap: how far they are from each other
function cost(a, b, gap, lam) { const s = (a - b + gap) * 0.5; if (s <= 0) return a; if (s >= gap) return a - 2 * s + gap; const f = s / gap; return a - 2 * f * s + f * f * gap + lam * f * (1 - f) * gap; }
// ---- first pass: which colors, and which palette for each tile. Dithering between two colors is part of the plan ------------
function plan(pic, P, opt, rnd, start) {
  const { T, w, D } = pic, round = rounding(pic), S = steps(P), of = stepOf(P), lam = opt.grain, E = S * 16;
  let C = new Float32Array(E * D); const tile = new Uint8Array(360).fill(255), err = new Float32Array(360), pair = new Uint8Array(N), mix = new Float32Array(N), gap = new Float32Array(S * 4 * 6);
  const k0 = new Uint8Array(64), m0 = new Float32Array(64), k1 = new Uint8Array(64), m1 = new Float32Array(64), dist = new Float32Array(4);
  const NN = new Float64Array(S * 4 * 16), SS = new Float64Array(S * 4 * 4 * D), used = new Uint32Array(S * 4);
  function seed(i, slot, col) { // four colors that lie far apart, from one tile
    const a = firstLine(P, i), b = lastLine(P, i), o = (i * 16 + slot * 4) * D, got = [];
    while (got.length < 4) { let best = -1, pick = 0; for (let k = 0; k < 10; k++) { const n = (a + Math.floor(rnd() * (b - a))) * W + col * 8 + Math.floor(rnd() * 8); let d = 1e9; for (const g of got) { let e = 0; for (let q = 0; q < D; q++) { const z = T[n * D + q] - T[g * D + q]; e += z * z; } if (e < d) d = e; } d *= rnd(); if (d > best) { best = d; pick = n; } } got.push(pick); }
    got.forEach((n, k) => { for (let q = 0; q < D; q++) C[o + k * D + q] = T[n * D + q]; });
  }
  if (start) C.set(start); else for (let i = 0; i < S; i++) for (let s = 0; s < 4; s++) seed(i, s, Math.floor(rnd() * 20));
  function pass(learn, shake, everything) {
    for (let i = 0; i < S * 4; i++) for (let z = 0; z < 6; z++) { let e = 1e-9; for (let q = 0; q < D; q++) { const d = C[(i * 4 + A[z]) * D + q] - C[(i * 4 + B[z]) * D + q]; e += d * d; } gap[i * 6 + z] = e; }
    if (learn) { NN.fill(0); SS.fill(0); used.fill(0); } let total = 0;
    for (let t = 0; t < 360; t++) {
      const y0 = Math.floor(t / 20) * 8, x0 = t % 20 * 8, was = tile[t]; let best = 1e30, ba = 0;
      for (let turn = 0; turn < 8; turn++) {
        let a = turn; if (was < 8) { if (turn === 0) a = was; else if (turn <= was) a = turn - 1; if (turn && !everything && rnd() > 0.3) continue; }
        let e = 0;
        look: for (let y = 0; y < 8; y++) {
          const i = of[(y0 + y) * 2 + (a >> 2)] * 4 + (a & 3), c = i * 4 * D, g = i * 6; let n = (y0 + y) * W + x0;
          for (let x = 0; x < 8; x++, n++) {
            const p = n * D; let d0 = 0, d1 = 0, d2 = 0, d3 = 0;
            for (let q = 0; q < D; q++) { const v = T[p + q]; let z = v - C[c + q]; d0 += z * z; z = v - C[c + D + q]; d1 += z * z; z = v - C[c + 2 * D + q]; d2 += z * z; z = v - C[c + 3 * D + q]; d3 += z * z; }
            d0 = Math.fround(d0); d1 = Math.fround(d1); d2 = Math.fround(d2); d3 = Math.fround(d3); let k = 0, be = cost(d0, d1, gap[g], lam), v = cost(d0, d2, gap[g + 1], lam); if (v < be) { be = v; k = 1; }
            v = cost(d0, d3, gap[g + 2], lam); if (v < be) { be = v; k = 2; } v = cost(d1, d2, gap[g + 3], lam); if (v < be) { be = v; k = 3; } v = cost(d1, d3, gap[g + 4], lam); if (v < be) { be = v; k = 4; } v = cost(d2, d3, gap[g + 5], lam); if (v < be) { be = v; k = 5; }
            dist[0] = d0; dist[1] = d1; dist[2] = d2; dist[3] = d3;
            if (be > 0) e += w[n] * be; if (e >= best) break look; const gg = gap[g + k]; k1[y * 8 + x] = k; m1[y * 8 + x] = Math.max(0, Math.min(1, (dist[A[k]] - dist[B[k]] + gg) * 0.5 / gg));
          }
        }
        if (e < best) { best = e; ba = a; k0.set(k1); m0.set(m1); }
      }
      tile[t] = ba; err[t] = best; total += best;
      for (let y = 0; y < 8; y++) {
        const i = of[(y0 + y) * 2 + (ba >> 2)] * 4 + (ba & 3); if (learn) used[i]++;
        for (let x = 0; x < 8; x++) {
          const n = (y0 + y) * W + x0 + x, k = k0[y * 8 + x], f = m0[y * 8 + x]; pair[n] = k; mix[n] = f;
          if (learn) { const a = A[k], b = B[k], g = w[n], u = 1 - f, z = lam * u * f, o = i * 16; NN[o + a * 5] += g * (u * u + z); NN[o + b * 5] += g * (f * f + z); NN[o + a * 4 + b] += g * (u * f - z); NN[o + b * 4 + a] += g * (u * f - z); const r = i * 4 * D; for (let q = 0; q < D; q++) { SS[r + a * D + q] += g * u * T[n * D + q]; SS[r + b * D + q] += g * f * T[n * D + q]; } }
        }
      }
    }
    if (learn) for (let i = 0; i < S * 4; i++) {
      if (!used[i] || rnd() < shake) { // give a palette nobody needs to the row's worst tile
        const s = i >> 2, a = firstLine(P, s) >> 3, b = (lastLine(P, s) - 1) >> 3, r = a + Math.floor(rnd() * (b - a + 1)); let e = 0; for (let c = 0; c < 20; c++) e += err[r * 20 + c]; e *= rnd(); let c = 0; while (c < 19 && e > err[r * 20 + c]) { e -= err[r * 20 + c]; c++; } seed(s, i & 3, c); continue;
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
  constructor(pic, P, opt, fit, before) {
    Object.assign(this, { P, D: pic.D, T: pic.T, round: pic.round, C: fit.colors, tile: fit.tile, dots: fit.dots, of: stepOf(P), K: blur(opt.blur), mu: opt.exact, nu: before ? opt.calm : 0 });
    const D = this.D; this.g = Float32Array.from(pic.w, Math.sqrt); this.X = new Float32Array(BW * BH * D); this.E = new Float32Array(N * D); this.back = null; this.d = new Float32Array(D);
    if (before) { // stay close to the picture before, apart from what really changed
      this.back = new Float32Array(N * D); const f = -this.nu / (this.mu + this.nu);
      for (let n = 0; n < N; n++) for (let q = 0; q < D; q++) this.back[n * D + q] = f * before[n * D + q] * this.g[n];
    }
    for (let n = 0; n < N; n++) { const c = this.color(n, this.tile[this.t(n)]) + this.dots[n] * D; for (let q = 0; q < D; q++) this.d[q] = this.C[c + q] - this.T[n * D + q]; this.add(n, this.d); }
  }
  t(n) { return (Math.floor(n / W) >> 3) * 20 + (n % W >> 3); }
  color(n, a) { return (this.of[Math.floor(n / W) * 2 + (a >> 2)] * 16 + (a & 3) * 4) * this.D; }
  add(n, d) {
    const D = this.D, g = this.g[n], X = this.X, K = this.K, y = Math.floor(n / W), x = n % W; for (let q = 0; q < D; q++) this.E[n * D + q] += d[q] * g;
    for (let q = 0; q < D; q++) { const v = d[q] * g; if (v === 0) continue; for (let j = 0, k = 0; j < KW; j++) { let o = ((y + j) * BW + x) * D + q; for (let i = 0; i < KW; i++, k++, o += D) X[o] += K[k] * v; } }
  }
  gain(n, p, c) { return this.change(n, p, c, this.X, ((Math.floor(n / W) + R) * BW + n % W + R) * this.D, this.E, n * this.D); }
  change(n, p, c, X, x, E, e) { // what replacing color p by color c at dot n would cost. X from x on and E from e on: what is wrong there, blurred and as it is
    const { D, C, back } = this, g = this.g[n], m = this.mu + this.nu; let s = 0, t = 0, u = 0;
    for (let q = 0; q < D; q++) { const d = (C[c + q] - C[p + q]) * g; s += d * d; t += d * X[x + q]; u += d * (E[e + q] + (back ? back[n * D + q] : 0)); }
    return s * (this.K[R * KW + R] + m) + 2 * t + 2 * m * u;
  }
  set(n, p, c) { const D = this.D; for (let q = 0; q < D; q++) this.d[q] = this.C[c + q] - this.C[p + q]; this.add(n, this.d); }
  each() { let k = 0; const D = this.D; for (let n = 0; n < N; n++) { const b = this.color(n, this.tile[this.t(n)]), i = this.dots[n]; let be = -1e-7, z = i; for (let j = 0; j < 4; j++) if (j !== i) { const v = this.gain(n, b + i * D, b + j * D); if (v < be) { be = v; z = j; } } if (z !== i) { this.set(n, b + i * D, b + z * D); this.dots[n] = z; k++; } } return k; }
  palettes() { // would another palette suit a tile better? Each is tried on a copy of the tile. Then the best one's steps are done for real
    const { D, X, E, C, K } = this, sx = new Float32Array(64 * D), se = new Float32Array(64 * D), x = new Float32Array(64 * D), e = new Float32Array(64 * D), v = new Float64Array(D), ni = new Uint8Array(64); let count = 0;
    for (let t = 0; t < 360; t++) {
      const y0 = Math.floor(t / 20) * 8, x0 = t % 20 * 8, a0 = this.tile[t]; let best = -1e-6, ba = -1, way;
      for (let j = 0; j < 8; j++) { const o = ((y0 + j + R) * BW + x0 + R) * D, i = ((y0 + j) * W + x0) * D; sx.set(X.subarray(o, o + 8 * D), j * 8 * D); se.set(E.subarray(i, i + 8 * D), j * 8 * D); }
      for (let a = 0; a < 8; a++) if (a !== a0) {
        let tot = 0; const steps = []; x.set(sx); e.set(se);
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 64; k++) {
          const n = (y0 + (k >> 3)) * W + x0 + (k & 7), c = this.color(n, a), p = pass ? c + ni[k] * D : this.color(n, a0) + this.dots[n] * D; let low = 1e30, z = 0;
          for (let j = 0; j < 4; j++) { const f = this.change(n, p, c + j * D, x, k * D, e, k * D); if (f < low) { low = f; z = j; } } if (pass && low >= 0) continue; tot += low; ni[k] = z; steps.push(n, p, c + z * D, z);
          for (let q = 0; q < D; q++) { v[q] = Math.fround(C[c + z * D + q] - C[p + q]) * this.g[n]; e[k * D + q] += v[q]; } // as set() does it, inside of the tile only
          for (let j = Math.max(0, (k >> 3) - R); j <= Math.min(7, (k >> 3) + R); j++) for (let i = Math.max(0, (k & 7) - R), o = (j * 8 + i) * D; i <= Math.min(7, (k & 7) + R); i++) { const b = K[(j - (k >> 3) + R) * KW + i - (k & 7) + R]; for (let q = 0; q < D; q++, o++) x[o] += b * v[q]; }
        }
        if (tot < best) { best = tot; ba = a; way = steps; }
      }
      if (ba >= 0) { count++; this.tile[t] = ba; for (let i = 0; i < way.length; i += 4) { this.set(way[i], way[i + 1], way[i + 2]); this.dots[way[i]] = way[i + 3]; } }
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

const DEFAULTS = { every: 2, tries: 4, rounds: 160, grain: 0.6, blur: 1.5, exact: 0.08, calm: 0.1, touch: 24, seed: 1, axes: 8 };
// looks: pictures that share their tiles. fitOn: indexes of the looks the tiles are made for (all of them if left out).
// Returns { every, dots (N), tile (360), colors: [Uint16Array(steps * 16) for each look] }
function bake(looks, options, fitOn, say) {
  const b = begin(looks, options, fitOn), tried = [];
  while (tried.length < b.tries) { tried.push(attempt(b.share, tried.length)); if (say) say(tried.length / (b.tries + 2)); }
  return finish(b, tried, say);
}
// The same in steps, to spread the work: no try needs another one, so attempt(share, 0), attempt(share, 1)... can run side by side.
// share and what attempt() gives can be sent to a worker and back. finish() wants all of them, in order
function begin(looks, options, fitOn) {
  const opt = Object.assign({}, DEFAULTS, options), on = fitOn || looks.map((_, i) => i), pic = prepare(on.map(i => looks[i]), opt.axes, opt.mind), { every, rounds, grain, seed, start } = opt;
  return { by: 'Glow', tries: start ? 1 : opt.tries, share: { pic, opt: { every, rounds, grain, seed, start } }, looks, opt };
}
const attempt = ({ pic, opt }, t) => plan(pic, opt.every, opt, random(opt.seed + t), opt.start);
function finish({ share: { pic }, tries, looks, opt }, tried, say) {
  const P = opt.every, best = tried.reduce((a, b) => b.error < a.error ? b : a); say = say || (() => {});
  const d = new Dots(Object.assign({ round: rounding(pic) }, pic), P, opt, best, opt.before).run(opt.touch), list = d.members(); say((tries + 1) / (tries + 2));
  // the tiles are done. Now the best colors for every look
  const out = { every: P, dots: d.dots, tile: d.tile, colors: [], planned: d.C, left: d.left(), axes: pic.D };
  let weights = null, last = null;
  looks.forEach(p => {
    const T = new Float32Array(N * 3); for (let i = 0; i < T.length; i++) T[i] = p[i] * EYE[i % 3];
    const one = { T, w: pic.w, D: 3, round: (c, o) => { for (let q = 0; q < 3; q++) c[o + q] = Math.round(Math.min(1, Math.max(0, c[o + q] / EYE[q])) * 31) / 31 * EYE[q]; } };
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
return { W, H, N, steps, bake, begin, attempt, finish, show, tiles, colors, DEFAULTS };
});
