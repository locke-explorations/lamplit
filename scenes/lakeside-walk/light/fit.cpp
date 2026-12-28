// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Fits lines 24 to 111 of the lakeside for one group of hours, from the lit pictures that far.py made.
//
//   fit first last out before|- iterations tries passes calm shadow even border rounds soft [wood [mixing [hard [halo]]]]
//
// One set of tiles for each of 64 places of the shore in the light, and one for the whole shore in the trunk's shadow (kept as two overlapping pieces, 64 and
// 65). Four numbers a dot, eight palettes, and 16 new colors every fourth line. Colors belong to the hour, the same for every place and for the shadow.
//   1. Palettes are found as pairs of colors that are mixed (iterations, tries: how often and from how many random starts).
//   2. The dots of all places are searched under a soft blur, one after the other and tile by tile, until no change helps (direct binary search,
//      Analoui and Allebach 1992; passes: at most how often).
//   3. The colors are solved again under the same blur, and 2 starts over (rounds). At the end every single hour gets its own colors for the same dots.
// first may be the later hour: the border with 'before' is always at first, and the colors of the hours come in that order.
//   before   the finished neighbor's picture at the hour both share, '-' for none. border: how much looking like it counts
//   calm     how much a place should look like the places before and after it, so that dots stay where they are while you walk
//   shadow   weight of the trunk's shadow. even: extra weight of a tile's average color, against visible squares
//   soft     price of mixing two far colors in step 1. mixing: the same in step 2. wood: weight of trunks, stems and the deer
//   hard     how much more a badly fitted tile counts. halo: weight of the sky around the moon
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <omp.h>
#include <string>
#include <vector>
using namespace std;
typedef float F;
#ifndef H
#define H 5
#endif
#ifndef PER
#define PER 4 // 16 new colors every PER lines
#endif
enum { J0 = 64, J = 66, HH = 88, WW = 168, TR = 11, TC = 21, NB = 88 / PER + 1, D = 3 * H, R = 4 };
static const F WT[3] = {1.0f, 1.35f, 0.85f};
static F LAM = .3f, SW[J];
static const int PA[6] = {0, 0, 0, 1, 1, 2}, PB[6] = {1, 2, 3, 2, 3, 3};
static uint8_t (*TL)[J][HH][WW][3], (*Z)[HH][WW];
static F (*V)[HH][WW][D], (*WG)[HH][WW];
struct Pal {
  F c[NB][4][4][D];
};
static const int B0 = 24 / PER; // burst B0-1 .. are ours
static inline int burst(int y, int set) {
  int b = B0 + y / PER;
  return ((b & 1) == set ? b : b - 1) - (B0 - 1);
}
static inline const F *col(const Pal &P, int y, int a, int k) { return P.c[burst(y, a >> 2)][a & 3][k]; }
struct Rng {
  uint32_t s;
  uint32_t n() {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    return s;
  }
  F f() { return (n() >> 8) / 16777216.f; }
};
static inline F dist(const F *a, const F *b) {
  F s = 0;
  for (int i = 0; i < D; i++) {
    F d = a[i] - b[i];
    s += d * d;
  }
  return s;
}
struct Gs {
  F g[NB][4][6];
};
static void gs(const Pal &P, Gs &G) {
  for (int b = 0; b < NB; b++)
    for (int p = 0; p < 4; p++)
      for (int z = 0; z < 6; z++) G.g[b][p][z] = dist(P.c[b][p][PA[z]], P.c[b][p][PB[z]]) + 1e-9f;
}
static inline F best_pair(const F *d, const F *g, int zone, int &k, F &w) {
  if (zone == 1) {
    k = 0;
    w = 0;
    return d[0];
  }
  F be = 1e9;
  for (int z = zone == 2 ? 3 : 0; z < 6; z++) {
    F s = (d[PA[z]] - d[PB[z]] + g[z]) * .5f, u = s / g[z];
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    F e = d[PA[z]] - 2 * u * s + u * u * g[z] + LAM * u * (1 - u) * g[z];
    if (e < be) {
      be = e;
      k = z;
      w = u;
    }
  }
  return be < 0 ? 0 : be;
}
typedef uint8_t Att[TR][TC];
static void lines_of(int b, int &l0, int &l1) {
  l0 = max(0, (b - 1) * PER);
  l1 = min((int)HH, (b + 1) * PER);
}
static void seedp(Pal &P, int b, int p, Rng &g, const vector<int> &js, const vector<F> *err) {
  int l0, l1;
  lines_of(b, l0, l1);
  int j, tc;
  if (err) {
    F t = 0;
    for (F e : *err) t += e;
    t *= g.f();
    size_t i = 0;
    while (i + 1 < err->size() && t > (*err)[i]) {
      t -= (*err)[i];
      i++;
    }
    j = js[i / TC];
    tc = i % TC;
  } else {
    j = js[g.n() % js.size()];
    tc = g.n() % TC;
  }
  for (int k = 0; k < 4; k++) {
    F bd = -1;
    const F *bv = 0;
    for (int t = 0; t < 10; t++) {
      int y = l0 + g.n() % (l1 - l0), x = tc * 8 + g.n() % 8;
      const F *v = V[j][y][x];
      F d = 1e9;
      for (int q = 0; q < k; q++) d = min(d, dist(v, P.c[b][p][q]));
      d *= g.f();
      if (d > bd) {
        bd = d;
        bv = v;
      }
    }
    memcpy(P.c[b][p][k], bv, sizeof(F) * D);
  }
}
struct Acc {
  double N[NB][4][4][4], S[NB][4][4][D];
  int use[NB][4];
  double tot, sum;
};
static F HARD = .5f, AVG = 6e-4f;
static double step(Pal &P, Att *A, const vector<int> &js, bool upd, F shake, Rng &rg) {
  Gs G;
  gs(P, G);
  int nt = omp_get_max_threads();
  static vector<Acc> ac;
  ac.resize(nt);
  for (auto &a : ac) memset(&a, 0, sizeof a);
  static vector<F> er;
  er.assign(TR * js.size() * TC, 0);
#pragma omp parallel for schedule(dynamic, 1)
  for (size_t q = 0; q < js.size(); q++) {
    int j = js[q];
    Acc &ac_ = ac[omp_get_thread_num()];
    for (int r = 0; r < TR; r++)
      for (int c = 0; c < TC; c++) {
        F be = 1e18f;
        int ba = 0;
        int bk[64];
        F bw[64];
        for (int o = 0; o < 8; o++) {
          int a = (o + A[j][r][c]) & 7;
          if (r == 0 && a > 5) continue; /* lines 24 to 31: palettes 6 and 7 still hold the crowns' colors */
          F e = 0;
          int kk[64];
          F ww[64];
          for (int y = 0; y < 8 && e < be; y++) {
            const F *g = G.g[burst(r * 8 + y, a >> 2)][a & 3];
            const F(*pc)[D] = P.c[burst(r * 8 + y, a >> 2)][a & 3];
            for (int x = 0; x < 8; x++) {
              int i = y * 8 + x;
              F d[4];
              for (int k = 0; k < 4; k++) d[k] = dist(V[j][r * 8 + y][c * 8 + x], pc[k]);
              e += WG[j][r * 8 + y][c * 8 + x] * best_pair(d, g, Z[j][r * 8 + y][c * 8 + x], kk[i], ww[i]);
            }
          }
          if (e < be) {
            be = e;
            ba = a;
            memcpy(bk, kk, sizeof kk);
            memcpy(bw, ww, sizeof ww);
          }
        }
        A[j][r][c] = ba;
        F tw = HARD > 0 ? min(4.f, max(.4f, powf(be / 64 / D / AVG + 1e-3f, HARD))) : 1;
        ac_.sum += be;
        be *= SW[j] * tw;
        ac_.tot += be;
        er[(r * js.size() + q) * TC + c] = be;
        if (!upd) continue;
        for (int y = 0; y < 8; y++) {
          int b = burst(r * 8 + y, ba >> 2), p = ba & 3;
          ac_.use[b][p]++;
          auto &N = ac_.N[b][p];
          auto &S = ac_.S[b][p];
          for (int x = 0; x < 8; x++) {
            int i = y * 8 + x;
            double g = WG[j][r * 8 + y][c * 8 + x] * SW[j] * tw, u = 1 - bw[i], v = bw[i], z = LAM * u * v;
            int k = PA[bk[i]], l = PB[bk[i]];
            N[k][k] += g * (u * u + z);
            N[l][l] += g * (v * v + z);
            N[k][l] += g * (u * v - z);
            N[l][k] += g * (u * v - z);
            const F *T = V[j][r * 8 + y][c * 8 + x];
            for (int e = 0; e < D; e++) {
              S[k][e] += g * u * T[e];
              S[l][e] += g * v * T[e];
            }
          }
        }
      }
  }
  Acc &a = ac[0];
  for (int i = 1; i < nt; i++) {
    double *x = (double *)a.N, *y = (double *)ac[i].N;
    for (size_t k = 0; k < sizeof(a.N) / 8; k++) x[k] += y[k];
    x = (double *)a.S;
    y = (double *)ac[i].S;
    for (size_t k = 0; k < sizeof(a.S) / 8; k++) x[k] += y[k];
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++) a.use[b][p] += ac[i].use[b][p];
    a.tot += ac[i].tot;
    a.sum += ac[i].sum;
  }
  AVG = max(1e-5, a.sum / (js.size() * HH * WW * D));
  if (!upd) return a.tot;
  // the colors of palette 3, numbers 2 and 3, stay the same in all bursts of a set. All others are solved with these held, then these with the others held
  for (int pass = 0; pass < 2; pass++) {
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++) {
        int n = p == 3 ? 2 : 4;
        double M[4][4 + D];
        for (int i = 0; i < n; i++) {
          for (int k = 0; k < n; k++) M[i][k] = a.N[b][p][i][k] + (i == k ? 1e-3 : 0);
          for (int e = 0; e < D; e++) {
            double s = a.S[b][p][i][e] + 1e-3 * P.c[b][p][i][e];
            for (int k = n; k < 4; k++) s -= a.N[b][p][i][k] * P.c[b][p][k][e];
            M[i][n + e] = s;
          }
        }
        for (int i = 0; i < n; i++) {
          int q = i;
          for (int k = i + 1; k < n; k++)
            if (fabs(M[k][i]) > fabs(M[q][i])) q = k;
          if (q != i) swap(M[q], M[i]);
          double d = M[i][i];
          for (int k = i; k < n + D; k++) M[i][k] /= d;
          for (int l = 0; l < n; l++)
            if (l != i) {
              double f = M[l][i];
              for (int k = i; k < n + D; k++) M[l][k] -= f * M[i][k];
            }
        }
        for (int i = 0; i < n; i++)
          for (int e = 0; e < D; e++) P.c[b][p][i][e] = min((double)WT[e % 3], max(0., M[i][n + e]));
      }
    for (int set = 0; set < 2; set++)
      for (int i = 2; i < 4; i++) {
        double nn = 1e-3, s[D];
        for (int e = 0; e < D; e++) s[e] = 1e-3 * P.c[set][3][i][e];
        for (int b = set; b < NB; b += 2) {
          nn += a.N[b][3][i][i];
          for (int e = 0; e < D; e++) {
            s[e] += a.S[b][3][i][e];
            for (int k = 0; k < 4; k++)
              if (k != i) s[e] -= a.N[b][3][i][k] * P.c[b][3][k][e];
          }
        }
        for (int b = set; b < NB; b += 2)
          for (int e = 0; e < D; e++) P.c[b][3][i][e] = min((double)WT[e % 3], max(0., s[e] / nn));
      }
  }
  if (shake > 0)
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 3; p++)
        if (a.use[b][p] == 0 || rg.f() < shake) {
          int l0, l1;
          lines_of(b, l0, l1);
          int r = l0 / 8 + (rg.n() % ((l1 - 1) / 8 - l0 / 8 + 1));
          vector<F> e(er.begin() + r * js.size() * TC, er.begin() + (r + 1) * js.size() * TC);
          seedp(P, b, p, rg, js, &e);
        }
  return a.tot;
}
static void snap(Pal &P) {
  for (auto &b : P.c)
    for (auto &p : b)
      for (auto &k : p)
        for (int e = 0; e < D; e++) k[e] = roundf(k[e] / WT[e % 3] * 31) / 31 * WT[e % 3];
}
// ---- second pass: every dot by direct search under a soft blur, for all hours at once
static F CP[2 * R + 1][2 * R + 1];
struct Dbs {
  const Pal *P;
  int j;
  F E[HH + 2 * R][WW + 2 * R][D], X[HH + 2 * R][WW + 2 * R][D];
  uint8_t I[HH][WW];
  Att *A;
  F pen[HH][WW][4];
  F W[HH][WW];
  F mu = .15f, ev = 0;
  F sum[TR][TC][D];
  int at(int y, int x) { return (*A)[y / 8][x / 8]; }
  void add(int y, int x, const F *e) {
    F d[D];
    for (int q = 0; q < D; q++) {
      d[q] = e[q] * W[y][x];
      E[y + R][x + R][q] += d[q];
      sum[y / 8][x / 8][q] += d[q];
    }
    for (int j = 0; j <= 2 * R; j++)
      for (int i = 0; i <= 2 * R; i++) {
        F c = CP[j][i];
        F *o = X[y + j][x + i];
        for (int q = 0; q < D; q++) o[q] += c * d[q];
      }
  }
  inline F gain(int y, int x, const F *e) {
    const F *c = X[y + R][x + R], *ee = E[y + R][x + R], *uu = sum[y / 8][x / 8];
    F s = 0, t = 0, s2 = 0, s3 = 0;
    for (int q = 0; q < D; q++) {
      F d = e[q] * W[y][x];
      s += d * d;
      t += d * c[q];
      s2 += d * (d + 2 * ee[q]);
      s3 += d * (d + 2 * uu[q]);
    }
    return s * CP[R][R] + 2 * t + mu * s2 + ev / 64 * s3;
  }
  void fillE() {
    memset(E, 0, sizeof E);
    memset(X, 0, sizeof X);
    memset(sum, 0, sizeof sum);
    for (int y = 0; y < HH; y++)
      for (int x = 0; x < WW; x++) {
        const F *c = col(*P, y, at(y, x), I[y][x]), *t = V[j][y][x];
        F d[D];
        for (int q = 0; q < D; q++) d[q] = c[q] - t[q];
        add(y, x, d);
      }
  }
  // how far a dot is from what the place beside it, or the group of hours before, shows at the same spot of the shore
  F po[HH][WW][D], pw[HH][WW], qo[HH][WW][3], qw[HH][WW];
  inline F penof(int y, int x, int a, int k) {
    F s = 0;
    if (pw[y][x] > 0) s += pw[y][x] * dist(po[y][x], col(*P, y, a, k));
    if (qw[y][x] > 0) {
      const F *c = col(*P, y, a, k);
      F u = 0;
      for (int q = 0; q < 3; q++) {
        F d = c[q] - qo[y][x][q];
        u += d * d;
      }
      s += qw[y][x] * u * H;
    }
    return s;
  }
  bool ok(int y, int x, int k) {
    int z = Z[j][y][x];
    return z == 0 || (z == 1 ? k == 0 : k > 0);
  }
  int pixels() {
    int n = 0;
    for (int y = 0; y < HH; y++)
      for (int x = 0; x < WW; x++) {
        int i = I[y][x], b = i, a = at(y, x);
        F be = -1e-7f, bd[D];
        const F *o = col(*P, y, a, i);
        for (int k = 0; k < 4; k++)
          if (k != i && ok(y, x, k)) {
            F d[D];
            const F *p = col(*P, y, a, k);
            for (int q = 0; q < D; q++) d[q] = p[q] - o[q];
            F g = penof(y, x, a, k) - penof(y, x, a, i) + gain(y, x, d);
            if (g < be) {
              be = g;
              b = k;
              memcpy(bd, d, sizeof d);
            }
          }
        if (b != i) {
          I[y][x] = b;
          add(y, x, bd);
          n++;
        }
      }
    return n;
  }
  int squares() {
    int n = 0;
    static thread_local F sx[8 + 2 * R][8 + 2 * R][D], se[8][8][D], bx[8 + 2 * R][8 + 2 * R][D], bE[8][8][D];
    for (int r = 0; r < TR; r++)
      for (int c = 0; c < TC; c++) {
        int a0 = (*A)[r][c], ba = -1;
        F best = -1e-6f;
        uint8_t bi[8][8];
        F s0[D], sb[D];
        memcpy(s0, sum[r][c], sizeof s0);
        auto cp = [&](F(*s)[8 + 2 *R][D], F(*e)[8][D], bool in) {
          for (int y = 0; y < 8 + 2 * R; y++) in ? memcpy(s[y], X[r * 8 + y][c * 8], sizeof sx[y]) : memcpy(X[r * 8 + y][c * 8], s[y], sizeof sx[y]);
          for (int y = 0; y < 8; y++)
            in ? memcpy(e[y], E[r * 8 + y + R][c * 8 + R], sizeof se[y]) : memcpy(E[r * 8 + y + R][c * 8 + R], e[y], sizeof se[y]);
        };
        cp(sx, se, true);
        for (int a = 0; a < (r ? 8 : 6); a++)
          if (a != a0) {
            F tot = 0;
            uint8_t ni[8][8];
            int y0 = 0;
            (void)y0;
            for (int pass = 0; pass < 2; pass++)
              for (int y = 0; y < 8; y++)
                for (int x = 0; x < 8; x++) {
                  int Y = r * 8 + y, Xx = c * 8 + x;
                  const F *cur = pass ? col(*P, Y, a, ni[y][x]) : col(*P, Y, a0, I[Y][Xx]);
                  F be = 1e9, bd[D];
                  int b = 0;
                  for (int k = 0; k < 4; k++)
                    if (ok(Y, Xx, k)) {
                      F d[D];
                      const F *p = col(*P, Y, a, k);
                      for (int q = 0; q < D; q++) d[q] = p[q] - cur[q];
                      F g = gain(Y, Xx, d) + (pass ? -penof(Y, Xx, a, ni[y][x]) : -penof(Y, Xx, a0, I[Y][Xx])) + penof(Y, Xx, a, k);
                      if (g < be) {
                        be = g;
                        b = k;
                        memcpy(bd, d, sizeof d);
                      }
                    }
                  if (pass && be >= 0) continue;
                  ni[y][x] = b;
                  tot += be;
                  add(Y, Xx, bd);
                }
            if (tot < best) {
              best = tot;
              ba = a;
              memcpy(bi, ni, 64);
              memcpy(sb, sum[r][c], sizeof sb);
              cp(bx, bE, true);
            }
            cp(sx, se, false);
            memcpy(sum[r][c], s0, sizeof s0);
          }
        if (ba >= 0) {
          n++;
          (*A)[r][c] = ba;
          for (int y = 0; y < 8; y++) memcpy(&I[r * 8 + y][c * 8], bi[y], 8);
          cp(bx, bE, false);
          memcpy(sum[r][c], sb, sizeof sb);
        }
      }
    return n;
  }
  double cost() {
    double s = 0;
    for (int y = 0; y < HH; y++)
      for (int x = 0; x < WW; x++)
        for (int q = 0; q < D; q++) s += E[y + R][x + R][q] * X[y + R][x + R][q];
    return s;
  }
};
// ---- the colors again, for given dots, under the same blur. One system of equations for all hours, only the right side changes with the hour
static int IX[NB][4][4], NU;
static vector<double> NN;
static F MU = .15f, EV = 0;
static vector<vector<uint8_t>> OI;
static Att A[J];
static void unknowns() {
  NU = 0;
  for (int b = 0; b < NB; b++)
    for (int p = 0; p < 4; p++)
      for (int k = 0; k < 4; k++) IX[b][p][k] = (p == 3 && k > 1 && b > 1) ? IX[b & 1][3][k] : NU++;
}
static inline int ix(int j, int y, int x) {
  int a = A[j][y / 8][x / 8];
  return IX[burst(y, a >> 2)][a & 3][OI[j][y * WW + x]];
}
static void normal() {
  NN.assign(NU * NU, 0);
#pragma omp parallel
  {
    vector<double> n(NU * NU, 0);
#pragma omp for schedule(dynamic, 1)
    for (int j = 0; j < J; j++) {
      static thread_local int id[HH][WW];
      static thread_local F w[HH][WW];
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) id[y][x] = ix(j, y, x), w[y][x] = sqrtf(WG[j][y][x]);
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) {
          double *o = &n[id[y][x] * NU];
          F a = w[y][x] * SW[j];
          o[id[y][x]] += MU * a * w[y][x];
          for (int dy = -R; dy <= R; dy++)
            if (y + dy >= 0 && y + dy < HH)
              for (int dx = -R; dx <= R; dx++)
                if (x + dx >= 0 && x + dx < WW) o[id[y + dy][x + dx]] += a * w[y + dy][x + dx] * CP[dy + R][dx + R];
          if (EV > 0)
            for (int Y = y & ~7; Y < (y & ~7) + 8; Y++)
              for (int X = x & ~7; X < (x & ~7) + 8; X++) o[id[Y][X]] += EV / 64 * a * w[Y][X];
        }
    }
#pragma omp critical
    for (size_t i = 0; i < n.size(); i++) NN[i] += n[i];
  }
}
template <class G> static void right(G T, vector<double> &B) {
  B.assign(NU * 3, 0);
#pragma omp parallel
  {
    vector<double> n(NU * 3, 0);
#pragma omp for schedule(dynamic, 1)
    for (int j = 0; j < J; j++) {
      static thread_local F t[HH][WW][3], w[HH][WW], s[TR][TC][3];
      memset(s, 0, sizeof s);
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) {
          w[y][x] = sqrtf(WG[j][y][x]);
          T(j, y, x, t[y][x]);
          for (int q = 0; q < 3; q++) {
            t[y][x][q] *= w[y][x];
            s[y / 8][x / 8][q] += t[y][x][q];
          }
        }
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) {
          F u[3];
          for (int q = 0; q < 3; q++) u[q] = MU * t[y][x][q] + EV / 64 * s[y / 8][x / 8][q];
          for (int dy = -R; dy <= R; dy++)
            if (y + dy >= 0 && y + dy < HH)
              for (int dx = -R; dx <= R; dx++)
                if (x + dx >= 0 && x + dx < WW)
                  for (int q = 0; q < 3; q++) u[q] += CP[dy + R][dx + R] * t[y + dy][x + dx][q];
          double *o = &n[ix(j, y, x) * 3];
          for (int q = 0; q < 3; q++) o[q] += u[q] * w[y][x] * SW[j];
        }
    }
#pragma omp critical
    for (size_t i = 0; i < n.size(); i++) B[i] += n[i];
  }
}
static void solve(const vector<double> &B, vector<double> &z, bool whole) { // z: NU x 3, starts where it stands. Then on the 32 steps the screen has
#pragma omp parallel for
  for (int q = 0; q < 3; q++) {
    vector<double> g(NU);
    double big = 0;
    for (int i = 0; i < NU; i++) big = max(big, NN[i * NU + i]);
    const double reg = 1e-5 * big;
    vector<double> z0(NU);
    for (int i = 0; i < NU; i++) z0[i] = z[i * 3 + q];
    for (int i = 0; i < NU; i++) {
      g[i] = -B[i * 3 + q];
      for (int k = 0; k < NU; k++) g[i] += NN[i * NU + k] * z[k * 3 + q];
    }
    auto put = [&](int i, double v) {
      double d = v - z[i * 3 + q];
      if (d == 0) return false;
      z[i * 3 + q] = v;
      for (int k = 0; k < NU; k++) g[k] += NN[k * NU + i] * d;
      return true;
    };
    for (int it = 0; it < 300; it++)
      for (int i = 0; i < NU; i++) {
        double v = z[i * 3 + q] - (g[i] + reg * (z[i * 3 + q] - z0[i])) / (NN[i * NU + i] + reg);
        put(i, min((double)WT[q], max(0., v)));
      }
    if (whole) {
      for (int i = 0; i < NU; i++) put(i, round(z[i * 3 + q] / WT[q] * 31) / 31 * WT[q]);
      for (int it = 0; it < 20; it++) {
        int n = 0;
        for (int i = 0; i < NU; i++) {
          if (NN[i * NU + i] <= 0) continue;
          double v = z[i * 3 + q] - g[i] / NN[i * NU + i];
          v = round(v / WT[q] * 31) / 31 * WT[q];
          v = min((double)WT[q], max(0., v));
          double d = v - z[i * 3 + q];
          if (d * (2 * g[i] + d * NN[i * NU + i]) < -1e-12) n += put(i, v);
        }
        if (!n) break;
      }
    }
  }
}
static double again(Pal &P) {
  normal();
  vector<double> z(NU * 3), B;
  double t = 0;
  for (int h = 0; h < H; h++) {
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) z[IX[b][p][k] * 3 + q] = P.c[b][p][k][h * 3 + q];
    right([&](int j, int y, int x, F *o) { memcpy(o, V[j][y][x] + h * 3, 12); }, B);
    solve(B, z, true);
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) P.c[b][p][k][h * 3 + q] = z[IX[b][p][k] * 3 + q];
  }
  return t;
}
static int hidden(int h0, int h1, size_t one, vector<double> &z, vector<double> &B, const char *out) {
  FILE *f;
  // the hours in which the sun hides before the music's drop: the same dots with the colors of a hidden sun
  static const int H6[6] = {82, 83, 84, 128, 129, 130};
  for (int i = 0; i < 6; i++)
    if ((h0 < H6[i] && H6[i] < h1) || (h1 < H6[i] && H6[i] < h0)) {
      vector<uint8_t> dk(one);
      f = fopen("weak.bin", "rb");
      if (!f) { perror("weak.bin"); return 1; }
      fseek(f, i * (long)one, SEEK_SET);
      if (fread(dk.data(), 1, one, f) != one) { fclose(f); return 1; }
      fclose(f);
      const uint8_t (*DK)[HH][WW][3] = (decltype(DK))dk.data();
      right(
          [&](int j, int y, int x, F *o) {
            for (int q = 0; q < 3; q++) o[q] = DK[j][y][x][q] / 255.f * WT[q];
          },
          B);
      solve(B, z, true);
      string nm = string(out) + ".hidden" + to_string(H6[i]);
      f = fopen(nm.c_str(), "wb");
      if (!f) { perror(nm.c_str()); return 1; }
      for (int b = 0; b < NB; b++)
        for (int p = 0; p < 4; p++)
          for (int k = 0; k < 4; k++)
            for (int q = 0; q < 3; q++) fputc(lround(z[IX[b][p][k] * 3 + q] / WT[q] * 31), f);
      fclose(f);
    }
  return 0;
}
int main(int c, char **v) {
  if (c < 14) {
    fprintf(stderr, "usage: fit first last out before|- iterations tries passes calm shadow even border rounds soft [wood [mixing [hard [halo]]]]\n");
    return 2;
  }
  int h0 = atoi(v[1]), h1 = atoi(v[2]);
  if (h0 < 0 || h1 < 0) {
    fprintf(stderr, "hours must be >= 0\n");
    return 1;
  }
  const char *out = v[3], *prev = v[4];
  int it = atoi(v[5]), tries = atoi(v[6]), ps = atoi(v[7]);
  F nu = atof(v[8]), sw = atof(v[9]);
  EV = atof(v[10]);
  F nb = atof(v[11]);
  int rounds = atoi(v[12]);
  LAM = atof(v[13]);
  int dir = h1 >= h0 ? 1 : -1, HN = abs(h1 - h0) + 1;
  static uint8_t (*ALL)[J][HH][WW][3];
  size_t one = (size_t)J * HH * WW * 3;
  vector<uint8_t> all_(HN * one), zz((size_t)J * HH * WW, 0), z1(zz.size());
  ALL = (decltype(ALL))all_.data();
  Z = (decltype(Z))zz.data();
  FILE *f = fopen("T.npy", "rb");
  if (!f) { perror("T.npy"); return 1; }
  for (int i = 0; i < HN; i++) {
    fseek(f, 128 + (h0 + dir * i) * (long)one, SEEK_SET);
    if (fread(&all_[i * one], 1, one, f) != one) { fclose(f); return puts("short"), 1; }
  }
  fclose(f);
  f = fopen("Z.npy", "rb");
  if (!f) { perror("Z.npy"); return 1; }
  fseek(f, 128 + min(h0, h1) * (long)zz.size(), SEEK_SET);
  for (int h = 0; h < HN; h++) {
    if (fread(z1.data(), 1, z1.size(), f) != z1.size()) { fclose(f); return 1; }
    for (size_t i = 0; i < zz.size(); i++) zz[i] = max(zz[i], z1[i]);
  }
  fclose(f);
  int hs[H];
  for (int i = 0; i < H; i++) hs[i] = (int)lround((HN - 1) * i / (H - 1.));
  vector<uint8_t> bf;
  if (*prev != '-') {
    bf.resize(one);
    f = fopen(prev, "rb");
    if (!f) { perror(prev); return 1; }
    if (fread(bf.data(), 1, one, f) != one) { fclose(f); return 1; }
    fclose(f);
  }
  Pal old;
  bool seeded = false;
  if (*prev != '-') {
    string n(prev);
    if (n.size() < 5) {
      fprintf(stderr, "invalid prev path (expected *.last): %s\n", prev);
      return 1;
    }
    n = n.substr(0, n.size() - 5);
    f = fopen(n.c_str(), "rb");
    if (!f) { perror(n.c_str()); return 1; }
    fseek(f, -(long)NB * 48, SEEK_END);
    uint8_t cc[NB * 48];
    if (fread(cc, 1, sizeof cc, f) != sizeof cc) { fclose(f); return 1; }
    fclose(f);
    seeded = true;
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int e = 0; e < D; e++) old.c[b][p][k][e] = cc[((b * 4 + p) * 4 + k) * 3 + e % 3] / 31.f * WT[e % 3];
  }
  F WOOD = c > 14 ? atof(v[14]) : 3;
  if (c > 15) MU = atof(v[15]);
  if (c > 16) HARD = atof(v[16]);
  F HALO = c > 17 ? atof(v[17]) : 1;
  vector<uint8_t> mat((size_t)J * HH * WW);
  f = fopen("M.bin", "rb");
  if (!f) { perror("M.bin"); return 1; }
  if (fread(mat.data(), 1, mat.size(), f) != mat.size()) { fclose(f); return 1; }
  fclose(f);
  vector<F> b1((size_t)J * HH * WW * D), b3((size_t)J * HH * WW);
  V = (decltype(V))b1.data();
  WG = (decltype(WG))b3.data();
#pragma omp parallel for
  for (int j = 0; j < J; j++) {
    for (int y = 0; y < HH; y++)
      for (int x = 0; x < WW; x++)
        for (int h = 0; h < H; h++)
          for (int q = 0; q < 3; q++) V[j][y][x][h * 3 + q] = ALL[hs[h]][j][y][x][q] / 255.f * WT[q];
    for (int y = 0; y < HH; y++)
      for (int x = 0; x < WW; x++) {
        F a = 0;
        for (int dy = -2; dy <= 2; dy++)
          for (int dx = -2; dx <= 2; dx++) {
            int Y = min(HH - 1, max(0, y + dy)), X = min(WW - 1, max(0, x + dx));
            a += dist(V[j][Y][X], V[j][y][x]);
          }
        a = sqrtf(a / (25 * D)) * 255;
        WG[j][y][x] = max(.15f, 1 / (1 + (a / 12) * (a / 12)));
        int wood = 0;
        for (int dy = -1; dy <= 1; dy++)
          for (int dx = -1; dx <= 1; dx++) {
            int k = mat[((size_t)j * HH + min(HH - 1, max(0, y + dy))) * WW + min(WW - 1, max(0, x + dx))];
            if (k == 1 || k == 4) wood = 1;
          }
        if (wood) WG[j][y][x] = min(1.f, WG[j][y][x] * WOOD);
        int me = mat[((size_t)j * HH + y) * WW + x];
        F dx = x + (j < J0 ? j * 4 / 8 * 8 - 4 * j - 2 : 0) - 80;
        if (HALO > 1 && (me == 0 || me > 12) && j < J0 && y < 60 && fabsf(dx) < 64) WG[j][y][x] *= HALO;
      }
  } // the sky around the moon, where small steps show most
  vector<int> js, all;
  for (int j = 0; j < J; j++) {
    all.push_back(j);
    if (j % 5 == 0 || j >= J0) js.push_back(j);
    SW[j] = j >= J0 ? sw : 1;
  }
  Pal best;
  double be = 1e18;
  int from = 0;
  if (getenv("HIDDEN_ONLY")) tries = 1, it = 1;
  for (int t = 0; t < tries; t++) {
    Rng g{(uint32_t)(t * 7919 + 17)};
    Pal P;
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++) seedp(P, b, p, g, js, 0);
    for (int s = 0; s < 2; s++)
      for (int b = s; b < NB; b += 2) memcpy(P.c[b][3][2], P.c[s][3][2], sizeof(F) * 2 * D);
    if (seeded && t < 2) P = old;
    memset(A, 0, sizeof(Att) * J);
    AVG = 6e-4f;
    Pal lp = P;
    double le = 1e18;
    for (int i = 0; i < it; i++) {
      Pal pc = P;
      if (i == it * 3 / 4) le = 1e18;
      double e = step(P, A, js, true, i < it * .75 && !(seeded && t == 0) ? .03f * (1 - i / (it * .75f)) : 0, g);
      if (e < le) {
        le = e;
        lp = pc;
      }
    }
    if (seeded && t < 2) le *= t ? .97 : .94;
    if (le < be) {
      be = le;
      best = lp;
      from = t;
    }
  }
  Rng g{5};
  for (int i = 0; i < 4; i++) step(best, A, all, true, 0, g);
  snap(best);
  step(best, A, all, false, 0, g);
  double t = 0;
  const F sg = 1.1f;
  for (int j = -R; j <= R; j++)
    for (int i = -R; i <= R; i++) t += CP[j + R][i + R] = exp(-(i * i + j * j) / (4 * sg * sg));
  for (auto &r : CP)
    for (F &z : r) z /= t;
  OI.assign(J, vector<uint8_t>(HH * WW));
  unknowns();
  auto w0of = [](int j) { return j < J0 ? j * 4 / 8 * 8 : (j - J0) * 88; };
  char log[400] = "";
  size_t log_len = 0;
  if (getenv("HIDDEN_ONLY")) { // finished dots, only the colors of the hidden sun again
    f = fopen(out, "rb");
    if (!f) { perror(out); return 1; }
    for (int j = 0; j < J; j++)
      if (fread(OI[j].data(), 1, HH * WW, f) != (size_t)HH * WW) { fclose(f); return 1; }
    if (fread(A, 1, sizeof A, f) != sizeof A) { fclose(f); return 1; }
    uint8_t cc[NB * 48];
    if (fread(cc, 1, sizeof cc, f) != sizeof cc) { fclose(f); return 1; }
    fclose(f);
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) best.c[b][p][k][q] = cc[((b * 4 + p) * 4 + k) * 3 + q] / 31.f * WT[q];
    normal();
    vector<double> z(NU * 3), B;
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) z[IX[b][p][k] * 3 + q] = best.c[b][p][k][q];
    return hidden(h0, h1, one, z, B, out);
  }
  for (int rd = 0; rd < rounds; rd++) {
    double a0 = 0, a1 = 0, sq = 0, sn = 0;
    if (rd) again(best);
    auto O0 = OI;
    static Att A0[J];
    memcpy(A0, A, sizeof A);
#pragma omp parallel for schedule(dynamic, 1) reduction(+ : a0, a1, sq, sn)
    for (int ch = 0; ch < 9; ch++) {
      Dbs *d = new Dbs;
      for (int j = ch * 8; j < min((int)J, ch * 8 + 8); j++) {
        d->P = &best;
        d->j = j;
        d->mu = MU;
        d->ev = EV;
        int w0 = w0of(j);
        d->A = &A[j];
        static const int BAY[4][4] = {{0, 8, 2, 10}, {12, 4, 14, 6}, {3, 11, 1, 9}, {15, 7, 13, 5}};
        for (int y = 0; y < HH; y++)
          for (int x = 0; x < WW; x++) {
            d->W[y][x] = sqrtf(WG[j][y][x]);
            int a = A[j][y / 8][x / 8];
            if (rd == 0) {
              F q[4], gg[6];
              for (int k = 0; k < 4; k++) q[k] = dist(V[j][y][x], col(best, y, a, k));
              for (int z = 0; z < 6; z++) gg[z] = dist(col(best, y, a, PA[z]), col(best, y, a, PB[z])) + 1e-9f;
              int k;
              F w;
              best_pair(q, gg, Z[j][y][x], k, w);
              d->I[y][x] = w > (BAY[y & 3][(w0 + x) & 3] + .5f) / 16 ? PB[k] : PA[k];
            } else d->I[y][x] = OI[j][y * WW + x];
            d->pw[y][x] = d->qw[y][x] = 0;
            if (j < J0) {
              F sw_ = 0, sp_[D] = {0};
              for (int side = -1; side <= 1; side += 2) {
                int jj = j + side;
                bool now = side < 0 && j > ch * 8;
                if (!now && rd == 0) continue;
                int wrap = jj < 0 ? 256 : jj >= J0 ? -256 : 0;
                jj = (jj + J0) % J0;
                int px = w0 + x - w0of(jj) + wrap;
                if (px < 0 || px >= WW) continue;
                const uint8_t (*AA)[TC] = now ? A[jj] : A0[jj];
                const uint8_t *oo = now ? OI[jj].data() : O0[jj].data();
                const F *c0 = col(best, y, AA[y / 8][px / 8], oo[y * WW + px]);
                F m = dist(V[j][y][x], V[jj][y][px]) / H, ww = nu * expf(-m / (.05f * .05f)) * WG[j][y][x] * (rd ? .5f : 1);
                sw_ += ww;
                for (int e = 0; e < D; e++) sp_[e] += ww * c0[e];
              }
              if (sw_ > 0) {
                d->pw[y][x] = sw_;
                for (int e = 0; e < D; e++) d->po[y][x][e] = sp_[e] / sw_;
              }
            }
            if (bf.size()) {
              const uint8_t *o = &bf[((size_t)(j * HH + y) * WW + x) * 3];
              F m = 0;
              for (int q = 0; q < 3; q++) d->qo[y][x][q] = o[q] / 31.f * WT[q];
              (void)m;
              d->qw[y][x] = nb * WG[j][y][x];
            }
          }
        d->fillE();
        a0 += d->cost();
        for (int i = 0; i < ps; i++) {
          int n = d->pixels();
          if (i % 2 == 0) n += d->squares();
          if (n < 30) break;
        }
        for (int i = 0; i < 30 && d->pixels() > 20; i++);
        a1 += d->cost();
        memcpy(OI[j].data(), d->I, HH * WW);
        for (auto &r : d->sum)
          for (auto &z : r) {
            for (F e : z) sq += e * e / 64 / 64;
            sn += D;
          }
      }
      delete d;
    }
    if (log_len < sizeof(log) - 1) {
      int w = snprintf(log + log_len, sizeof(log) - log_len, " %.2f>%.2f/%.2f",
                       sqrt(a0 / J / HH / WW / H / 3) * 255,
                       sqrt(a1 / J / HH / WW / H / 3) * 255,
                       sqrt(sq / sn) * 255);
      if (w > 0) log_len += min((size_t)w, sizeof(log) - 1 - log_len);
    }
  }
  // every hour its own colors
  normal();
  vector<double> z(NU * 3), B;
  vector<uint8_t> C;
  double worst = 0, mean = 0;
  int wh = 0;
  f = fopen(out, "wb");
  if (!f) { perror(out); return 1; }
  for (int j = 0; j < J; j++)
    if (fwrite(OI[j].data(), 1, HH * WW, f) != (size_t)HH * WW) { fclose(f); return 1; }
  for (int j = 0; j < J; j++)
    if (fwrite(&A[j], 1, sizeof(Att), f) != sizeof(Att)) { fclose(f); return 1; }
  for (int h = 0; h < HN; h++) {
    auto T = [&](int j, int y, int x, F *o) {
      for (int q = 0; q < 3; q++) o[q] = ALL[h][j][y][x][q] / 255.f * WT[q];
    };
    right(T, B);
    int n = 0;
    while (n < H - 2 && hs[n + 1] <= h) n++;
    F fr = (h - hs[n]) / (F)max(1, hs[n + 1] - hs[n]);
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) z[IX[b][p][k] * 3 + q] = best.c[b][p][k][n * 3 + q] * (1 - fr) + best.c[b][p][k][n * 3 + 3 + q] * fr;
    solve(B, z, true);
    double tt = 0, e = 0;
#pragma omp parallel for reduction(+ : tt)
    for (int j = 0; j < J; j++) {
      static thread_local F er[HH][WW][3];
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) {
          T(j, y, x, er[y][x]);
          int i = ix(j, y, x);
          for (int q = 0; q < 3; q++) er[y][x][q] = (z[i * 3 + q] - er[y][x][q]) * sqrtf(WG[j][y][x]);
        }
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++)
          for (int q = 0; q < 3; q++) {
            F u = 0;
            for (int dy = max(-R, -y); dy <= R && y + dy < HH; dy++)
              for (int dx = max(-R, -x); dx <= R && x + dx < WW; dx++) u += CP[dy + R][dx + R] * er[y + dy][x + dx][q];
            tt += u * er[y][x][q];
          }
    }
    e = sqrt(max(0., tt) / J / HH / WW / 3) * 255;
    mean += e;
    if (e > worst) worst = e, wh = h0 + dir * h;
    for (int b = 0; b < NB; b++)
      for (int p = 0; p < 4; p++)
        for (int k = 0; k < 4; k++)
          for (int q = 0; q < 3; q++) C.push_back(lround(z[IX[b][p][k] * 3 + q] / WT[q] * 31));
  }
  if (fwrite(C.data(), 1, C.size(), f) != C.size()) { fclose(f); return 1; }
  fclose(f);
  if (hidden(h0, h1, one, z, B, out)) return 1;
  {
    string nm = string(out) + ".last";
    f = fopen(nm.c_str(), "wb");
    if (!f) { perror(nm.c_str()); return 1; }
    const uint8_t *cc = &C[C.size() - NB * 48];
    for (int j = 0; j < J; j++)
      for (int y = 0; y < HH; y++)
        for (int x = 0; x < WW; x++) {
          int a = A[j][y / 8][x / 8];
          if (fwrite(cc + ((burst(y, a >> 2) * 4 + (a & 3)) * 4 + OI[j][y * WW + x]) * 3, 1, 3, f) != 3) { fclose(f); return 1; }
        }
    fclose(f);
  }
  printf("%d to %d (try %d):%s. Every hour: mean %.2f, worst %.2f at %d\n", h0, h1, from, log, mean / HN, worst, wh);
  return 0;
}
