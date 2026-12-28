/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* See light.h. Method: holographic radiance cascades, Freeman, Sannikov and Margel, 2025, arxiv.org/abs/2505.02041.

   Numbers here are kept opened up (16 bits a channel, 1.0 = 1024) but rounded exactly as the chip stores them:
   three 9-bit values that share one power of two. */
#include "light.h"
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define CW 80
#define CH 72
#define LEVELS 6
#define LONG 80 /* the longest row or column of cells */

/* A row or column of cells. t is how much light passes, 128 = all of it */
typedef struct {
    uint16_t r[LONG], g[LONG], b[LONG], t[LONG];
} vec_t;

typedef struct {
    uint16_t c[3][CH][CW];
} field_t;

struct light_s {
    uint8_t table[LIGHT_TABLE_SIZE]; /* from address 40 */
    /* the picture being drawn */
    uint16_t px[LIGHT_PIXELS];
    uint8_t label[LIGHT_PIXELS], mark[LIGHT_PIXELS];
    unsigned drawn, composed;
    uint8_t last_label;
    bool lit, was_lit;
    uint8_t out[LIGHT_PIXELS * 3];
    /* the light on show, and the one being worked out */
    field_t shown, next;
    uint32_t busy;
    unsigned stage;
    bool ready;
    /* work space */
    /* `cells` must stay the first of these */
    vec_t cells[CH], sum[CH], t0[2][CW], rays[LEVELS][LONG * 2 + 16], pass[2][LONG + 16];
};

static inline bool is_on(const light_t *l) { return l->table[LIGHT_CONTROL - LIGHT_FIRST] & 1; }

static inline uint8_t find_mark(const light_t *l, uint8_t label)
{
    bool second = (label & 64) && (l->table[LIGHT_CONTROL - LIGHT_FIRST] & 2);
    return l->table[second? label & 63 : 64 + (label & 63)];
}

/* Precomputed from the chip's formulas (matching chip/engine/tables.vh and dispinit.hex):
   gain_table[m][i]  = (lround(255 * (i/31)^2.2) * (((m&1)? 181 : 128) << (m>>1)) + 128) >> 8, m = 1..15
   cover_table[i]    = lround(128 * ((16 - i)/16)^2.4)
   weight_table[n][i]= lround(128 * (atan2(4i+2-w, w) - atan2(4i-w, w)) / (atan2(4i+4-w, w) - atan2(4i-w, w))), w = 2^(n+1)
   bright_table[i]   = min(1023, round(256 * (v/1024)^(1/2.2))) for float5.5 value v */
static const uint16_t gain_table[16][32] = {
    {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
    {0, 0, 1, 1, 2, 4, 5, 7, 9, 12, 15, 18, 23, 27, 31, 37, 42, 48, 54, 62, 69, 76, 85, 93, 103, 112, 122, 133, 144, 156, 168, 180},
    {0, 0, 1, 1, 3, 5, 7, 10, 13, 17, 21, 26, 32, 38, 44, 52, 60, 68, 77, 87, 97, 108, 120, 132, 145, 159, 173, 188, 204, 220, 237, 255},
    {0, 0, 1, 1, 4, 7, 10, 14, 18, 24, 30, 37, 45, 54, 62, 74, 85, 96, 109, 123, 137, 153, 170, 187, 205, 225, 245, 266, 288, 311, 335, 361},
    {0, 0, 2, 2, 6, 10, 14, 20, 26, 34, 42, 52, 64, 76, 88, 104, 120, 136, 154, 174, 194, 216, 240, 264, 290, 318, 346, 376, 408, 440, 474, 510},
    {0, 0, 3, 3, 8, 14, 20, 28, 37, 48, 59, 74, 91, 107, 124, 147, 170, 192, 218, 246, 274, 305, 339, 373, 410, 450, 489, 532, 577, 622, 670, 721},
    {0, 0, 4, 4, 12, 20, 28, 40, 52, 68, 84, 104, 128, 152, 176, 208, 240, 272, 308, 348, 388, 432, 480, 528, 580, 636, 692, 752, 816, 880, 948, 1020},
    {0, 0, 6, 6, 17, 28, 40, 57, 74, 96, 119, 147, 181, 215, 249, 294, 339, 385, 436, 492, 549, 611, 679, 747, 820, 899, 979, 1063, 1154, 1244, 1341, 1442},
    {0, 0, 8, 8, 24, 40, 56, 80, 104, 136, 168, 208, 256, 304, 352, 416, 480, 544, 616, 696, 776, 864, 960, 1056, 1160, 1272, 1384, 1504, 1632, 1760, 1896, 2040},
    {0, 0, 11, 11, 34, 57, 79, 113, 147, 192, 238, 294, 362, 430, 498, 588, 679, 769, 871, 984, 1097, 1222, 1358, 1493, 1640, 1799, 1957, 2127, 2308, 2489, 2681, 2885},
    {0, 0, 16, 16, 48, 80, 112, 160, 208, 272, 336, 416, 512, 608, 704, 832, 960, 1088, 1232, 1392, 1552, 1728, 1920, 2112, 2320, 2544, 2768, 3008, 3264, 3520, 3792, 4080},
    {0, 0, 23, 23, 68, 113, 158, 226, 294, 385, 475, 588, 724, 860, 996, 1177, 1358, 1539, 1742, 1968, 2195, 2444, 2715, 2987, 3281, 3597, 3914, 4254, 4616, 4978, 5362, 5769},
    {0, 0, 32, 32, 96, 160, 224, 320, 416, 544, 672, 832, 1024, 1216, 1408, 1664, 1920, 2176, 2464, 2784, 3104, 3456, 3840, 4224, 4640, 5088, 5536, 6016, 6528, 7040, 7584, 8160},
    {0, 0, 45, 45, 136, 226, 317, 453, 588, 769, 950, 1177, 1448, 1720, 1991, 2353, 2715, 3077, 3484, 3937, 4389, 4887, 5430, 5973, 6561, 7195, 7828, 8507, 9231, 9955, 10724, 11539},
    {0, 0, 64, 64, 192, 320, 448, 640, 832, 1088, 1344, 1664, 2048, 2432, 2816, 3328, 3840, 4352, 4928, 5568, 6208, 6912, 7680, 8448, 9280, 10176, 11072, 12032, 13056, 14080, 15168, 16320},
    {0, 0, 91, 91, 272, 453, 634, 905, 1177, 1539, 1901, 2353, 2896, 3439, 3982, 4706, 5430, 6154, 6969, 7874, 8779, 9774, 10860, 11946, 13123, 14390, 15657, 17014, 18462, 19910, 21449, 23078},
};

static const uint8_t cover_table[16] = {128, 110, 93, 78, 64, 52, 41, 32, 24, 18, 12, 8, 5, 2, 1, 0};

static const uint8_t weight_table[4][8] = {
    {64, 64, 64, 64, 64, 64, 64, 64},
    {52, 76, 64, 64, 64, 64, 64, 64},
    {56, 60, 68, 72, 64, 64, 64, 64},
    {60, 60, 61, 63, 65, 67, 68, 68},
};

static const uint16_t bright_table[512] = {
    0, 11, 15, 18, 21, 23, 25, 27, 28, 30, 31, 33, 34, 35, 36, 38,
    39, 40, 41, 42, 43, 44, 45, 46, 46, 47, 48, 49, 50, 51, 51, 52,
    53, 54, 54, 55, 56, 57, 57, 58, 59, 59, 60, 61, 61, 62, 62, 63,
    64, 64, 65, 65, 66, 67, 67, 68, 68, 69, 69, 70, 70, 71, 72, 72,
    73, 74, 75, 76, 77, 78, 79, 80, 81, 81, 82, 83, 84, 85, 86, 87,
    87, 88, 89, 90, 91, 92, 92, 93, 94, 95, 95, 96, 97, 98, 98, 99,
    100, 101, 103, 104, 105, 107, 108, 109, 111, 112, 113, 114, 115, 117, 118, 119,
    120, 121, 122, 123, 124, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136,
    137, 139, 141, 143, 145, 146, 148, 150, 152, 153, 155, 157, 158, 160, 161, 163,
    165, 166, 168, 169, 171, 172, 174, 175, 176, 178, 179, 181, 182, 183, 185, 186,
    188, 191, 193, 196, 198, 201, 203, 206, 208, 210, 212, 215, 217, 219, 221, 223,
    226, 228, 230, 232, 234, 236, 238, 240, 242, 244, 246, 248, 249, 251, 253, 255,
    258, 261, 265, 268, 272, 275, 278, 282, 285, 288, 291, 294, 297, 300, 303, 306,
    309, 312, 315, 318, 321, 323, 326, 329, 331, 334, 337, 339, 342, 344, 347, 350,
    353, 358, 363, 368, 372, 377, 382, 386, 390, 395, 399, 403, 408, 412, 416, 420,
    424, 428, 432, 435, 439, 443, 447, 451, 454, 458, 461, 465, 469, 472, 476, 479,
    484, 491, 497, 504, 510, 517, 523, 529, 535, 541, 547, 553, 558, 564, 570, 575,
    581, 586, 591, 597, 602, 607, 612, 617, 622, 627, 632, 637, 642, 647, 652, 656,
    663, 673, 682, 691, 699, 708, 717, 725, 733, 741, 749, 757, 765, 773, 781, 788,
    796, 803, 811, 818, 825, 832, 839, 846, 853, 860, 867, 873, 880, 887, 893, 900,
    909, 922, 934, 946, 958, 970, 982, 993, 1005, 1016, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
    1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023, 1023,
};

static inline void make_tables(void) {}

/* ---- rounding, as the chip stores a value */
static inline uint32_t smear(uint32_t v)
{
    v |= v >> 1; v |= v >> 2; v |= v >> 4; v |= v >> 8;
    return v;
}

static inline uint32_t least(uint32_t a, uint32_t b) { return a < b? a : b; }

/* Light and let-through: 7 bits a channel */
#define ROUND_RAY(R, G, B, r_, g_, b_) do { \
    uint32_t s_ = smear((R) | (G) | (B)), low_ = s_ >> 9, add_ = 2 * low_ + 2, top_ = s_ | 511, keep_ = ~(low_ << 2 | 3); \
    r_ = (uint16_t)(least((R) + add_, top_) & keep_); \
    g_ = (uint16_t)(least((G) + add_, top_) & keep_); \
    b_ = (uint16_t)(least((B) + add_, top_) & keep_); \
} while (0)

/* Light alone: 9 bits a channel */
#define ROUND_LIGHT(R, G, B, r_, g_, b_) do { \
    uint32_t s_ = smear((R) | (G) | (B)), low_ = s_ >> 9, add_ = (low_ + 1) >> 1, top_ = s_ | 511; \
    r_ = (uint16_t)(least((R) + add_, top_) & ~low_); \
    g_ = (uint16_t)(least((G) + add_, top_) & ~low_); \
    b_ = (uint16_t)(least((B) + add_, top_) & ~low_); \
} while (0)

static inline uint32_t clip16(uint32_t v) { return v > 65535? 65535 : v; }
static inline uint16_t round_t(uint32_t t) { return (uint16_t)(t + (t == 64)); }

static const vec_t dark = {.t = {
    128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128,
    128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128,
    128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128,
    128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128,
}};

/* v moved by `by` places. Beyond its ends there is nothing: no light, and all light passes */
static const vec_t *moved(const vec_t *v, int by, int len, vec_t *space, bool with_t)
{
    if (!v) return &dark;
    if (by == 0) return v;
    if (by >= len || -by >= len) return &dark;
    int from = by > 0? by : 0, to = by > 0? 0 : -by, n = len - (by > 0? by : -by);
    *space = dark;
    memcpy(space->r + to, v->r + from, n * 2);
    memcpy(space->g + to, v->g + from, n * 2);
    memcpy(space->b + to, v->b + from, n * 2);
    if (with_t) memcpy(space->t + to, v->t + from, n * 2);
    return space;
}

/* near + what near lets through of far, with what both let through together */
static void through_ray(vec_t *restrict o, const vec_t *restrict x, const vec_t *restrict y)
{
    for (int i = 0; i < LONG; i++) {
        uint32_t t = x->t[i];
        uint32_t r = clip16((x->r[i] * 128u + y->r[i] * t + 64) >> 7);
        uint32_t g = clip16((x->g[i] * 128u + y->g[i] * t + 64) >> 7);
        uint32_t b = clip16((x->b[i] * 128u + y->b[i] * t + 64) >> 7);
        ROUND_RAY(r, g, b, o->r[i], o->g[i], o->b[i]);
        o->t[i] = round_t((t * y->t[i] + 64) >> 7);
    }
}

/* the same, only the light is kept. near counts by weight/128 */
static void through_light(vec_t *restrict o, const vec_t *restrict x, const vec_t *restrict y, uint32_t weight)
{
    for (int i = 0; i < LONG; i++) {
        uint32_t t = x->t[i];
        uint32_t r = clip16((x->r[i] * weight + y->r[i] * t + 64) >> 7);
        uint32_t g = clip16((x->g[i] * weight + y->g[i] * t + 64) >> 7);
        uint32_t b = clip16((x->b[i] * weight + y->b[i] * t + 64) >> 7);
        ROUND_LIGHT(r, g, b, o->r[i], o->g[i], o->b[i]);
    }
}

static void mix_light(vec_t *restrict o, const vec_t *x, const vec_t *y, uint32_t wx, uint32_t wy)
{
    for (int i = 0; i < LONG; i++) {
        uint32_t r = clip16((x->r[i] * wx + y->r[i] * wy + 64) >> 7);
        uint32_t g = clip16((x->g[i] * wx + y->g[i] * wy + 64) >> 7);
        uint32_t b = clip16((x->b[i] * wx + y->b[i] * wy + 64) >> 7);
        ROUND_LIGHT(r, g, b, o->r[i], o->g[i], o->b[i]);
    }
}

/* light for the chip's small store, which drops one more bit of red and blue */
static void mix_store(vec_t *restrict o, const vec_t *restrict x, const vec_t *restrict y, uint32_t wx, uint32_t wy)
{
    for (int i = 0; i < LONG; i++) {
        uint32_t r = clip16((x->r[i] * wx + y->r[i] * wy + 64) >> 7);
        uint32_t g = clip16((x->g[i] * wx + y->g[i] * wy + 64) >> 7);
        uint32_t b = clip16((x->b[i] * wx + y->b[i] * wy + 64) >> 7);
        uint32_t s = smear(r | g | b), low = s >> 9, add = (low + 1) >> 1, top = s | 511;
        o->r[i] = (uint16_t)(least(r + add, top) & ~(low << 1 | 1));
        o->g[i] = (uint16_t)(least(g + add, top) & ~low);
        o->b[i] = (uint16_t)(least(b + add, top) & ~(low << 1 | 1));
    }
}

static void mix_ray(vec_t *restrict o, const vec_t *x, const vec_t *y)
{
    for (int i = 0; i < LONG; i++) {
        uint32_t r = (x->r[i] * 64u + y->r[i] * 64u + 64) >> 7;
        uint32_t g = (x->g[i] * 64u + y->g[i] * 64u + 64) >> 7;
        uint32_t b = (x->b[i] * 64u + y->b[i] * 64u + 64) >> 7;
        ROUND_RAY(r, g, b, o->r[i], o->g[i], o->b[i]);
        o->t[i] = x->t[i];
    }
}

/* ---- one light picture: soften the cells, gather from four sides, soften the light */
static void beside(vec_t *restrict o, const vec_t *v, int by, bool with_t)
{
    int channels = with_t? 4 : 3;
    for (int c = 0; c < channels; c++) {
        const uint16_t *from = c == 0? v->r : c == 1? v->g : c == 2? v->b : v->t;
        uint16_t *to = c == 0? o->r : c == 1? o->g : c == 2? o->b : o->t;
        if (by > 0) {
            memcpy(to, from + 1, (CW - 1) * 2);
            to[CW - 1] = from[CW - 1];
        }
        else {
            memcpy(to + 1, from, (CW - 1) * 2);
            to[0] = from[0];
        }
    }
}

static void soften(const vec_t *in, vec_t *out, bool light)
{
    vec_t v[2], a, b, n;
    for (int s = 0; s <= CH; s++) {
        const vec_t *cur = &in[s < CH? s : CH - 1], *prev = &in[s? s - 1 : 0];
        if (light) mix_light(&v[s & 1], prev, cur, 32, 32);
        else mix_ray(&v[s & 1], prev, cur);
        if (!s) continue;
        if (light) {
            mix_light(&a, &v[s & 1], &v[~s & 1], 32, 32);
            beside(&n, &a, 1, false);
            mix_light(&b, &a, &n, 64, 64);
            beside(&n, &b, -1, false);
            mix_light(&out[s - 1], &b, &n, 64, 64);
        }
        else {
            mix_ray(&a, &v[s & 1], &v[~s & 1]);
            beside(&n, &a, 1, true);
            mix_ray(&b, &a, &n);
            beside(&n, &b, -1, true);
            mix_ray(&out[s - 1], &b, &n);
        }
    }
}

static void stage_start(light_t *l)
{
    soften(l->cells, l->t0[1], false);
    /* the same cells by column, a little coarser */
    for (int x = 0; x < CW; x++) {
        vec_t *o = &l->t0[0][x];
        *o = dark;
        for (int y = 0; y < CH; y++) {
            const vec_t *row = &l->t0[1][y];
            uint32_t r = row->r[x], g = row->g[x], b = row->b[x], low = smear(r | g | b) >> 9, keep = ~(low << 3 | 7);
            r &= keep; g &= keep; b &= keep;
            ROUND_RAY(r, g, b, o->r[y], o->g[y], o->b[y]);
            o->t[y] = round_t(row->t[x]);
        }
    }
}

static inline int columns(int across, int n) { return (across + (1 << n) - 1) >> n; }

static void stage_quarter(light_t *l, int quarter)
{
    const int across = (quarter & 1)? CH : CW, len = (quarter & 1)? CW : CH;
    vec_t s1, s2;
    /* Longer and longer rays, each from two shorter ones. Level n has 2^n + 1 rays a column */
#define RAY(n, x, k) ((x) >= columns(across, n)? NULL : (n) == 0? &l->t0[quarter & 1][(quarter & 2)? across - 1 - (x) : (x)] \
                      : &l->rays[n][(x) * ((1 << (n)) + 1) + (k)])
    for (int n = 1; n < LEVELS; n++) {
        int m = n - 1, half = 1 << m;
        for (int x = 0; x < columns(across, n); x++) {
            for (int h = 0; h <= half; h++) {
                int v = 2 * h - half;
                const vec_t *nc = RAY(m, 2 * x, h), *fc = RAY(m, 2 * x + 1, h);
                if (h) {
                    const vec_t *np = RAY(m, 2 * x, h - 1), *fp = RAY(m, 2 * x + 1, h - 1);
                    vec_t *o = (vec_t *)RAY(n, x, 2 * h - 1), other;
                    through_ray(o, np, moved(fc, v - 2, len, &s1, true));
                    through_ray(&other, nc, moved(fp, v, len, &s2, true));
                    for (int y = !(x & 1); y < LONG; y += 2) {
                        o->r[y] = other.r[y]; o->g[y] = other.g[y]; o->b[y] = other.b[y]; o->t[y] = other.t[y];
                    }
                }
                through_ray((vec_t *)RAY(n, x, 2 * h), nc, moved(fc, v, len, &s1, true));
            }
        }
    }
    /* From the far light inwards: light of level n from level n + 1. Level n has 2^n directions a column */
    vec_t *far = l->pass[0], *near = l->pass[1];
    for (int n = LEVELS - 1; n >= 0; n--) {
        int items = 1 << n;
        for (int x = 0; x < columns(across, n); x += 2) {
            bool two = x + 1 < columns(across, n);
            for (int i = 0; i < items; i++) {
                vec_t even[2], odd[2], a, b;
                uint32_t w = n < 4? weight_table[n][i] : 64;
                for (int j = 0; j < 2; j++) {
                    int e = i + j, v = 2 * e - items;
                    uint32_t edge = (n && (e == 0 || e == items))? 64 : 128;
                    const vec_t *ra = RAY(n, x, e), *rb = RAY(n, x + 1, e), *fn = NULL, *ff = NULL;
                    if (n < LEVELS - 1) {
                        fn = &far[(x >> 1) * 2 * items + 2 * i + j];
                        if ((x >> 1) + 1 < columns(across, n + 1)) ff = &far[((x >> 1) + 1) * 2 * items + 2 * i + j];
                    }
                    through_ray(&a, ra, moved(rb, v, len, &s1, true));
                    through_light(&b, &a, moved(ff, 2 * v, len, &s1, false), edge);
                    mix_light(&even[j], &b, fn? fn : &dark, 64, 64);
                    if (two) through_light(&odd[j], rb, moved(ff, v, len, &s1, false), edge);
                }
                mix_store(&near[x * items + i], &even[0], &even[1], w, 128 - w);
                if (two) mix_store(&near[(x + 1) * items + i], &odd[0], &odd[1], w, 128 - w);
            }
        }
        vec_t *swap = far; far = near; near = swap;
    }
#undef RAY
    /* add this side to the sum, row by row */
    for (int y = 0; y < CH; y++) {
        vec_t row = dark;
        for (int x = 0; x < CW; x++) {
            int p = (quarter & 1)? y : x, q = (quarter & 1)? x : y;
            if (quarter & 2) p = across - 1 - p;
            row.r[x] = far[p].r[q]; row.g[x] = far[p].g[q]; row.b[x] = far[p].b[q];
        }
        if (quarter) {
            vec_t before;
            memcpy(before.r, l->sum[y].r, LONG * 2);
            memcpy(before.g, l->sum[y].g, LONG * 2);
            memcpy(before.b, l->sum[y].b, LONG * 2);
            mix_light(&l->sum[y], &before, &row, 128, 128);
        }
        else {
            mix_light(&l->sum[y], &dark, &row, 128, 128);
        }
    }
}

static void stage_end(light_t *l)
{
    vec_t out[CH];
    soften(l->sum, out, true);
    for (int y = 0; y < CH; y++) {
        memcpy(l->next.c[0][y], out[y].r, CW * 2);
        memcpy(l->next.c[1][y], out[y].g, CW * 2);
        memcpy(l->next.c[2][y], out[y].b, CW * 2);
    }
}

/* The six stages take about as long as each other. A host spreads them over the pictures the chip needs */
enum { STAGES = 6 };

static void run_stages(light_t *l, unsigned until)
{
    for (; l->stage < until; l->stage++) {
        if (l->stage == 0) stage_start(l);
        else if (l->stage < STAGES - 1) stage_quarter(l, l->stage - 1);
        else stage_end(l);
    }
}

/* ---- from the picture to 2x2 pixel cells: how much light each gives and lets through */
static void collect(light_t *l)
{
    for (int y = 0; y < CH; y++) {
        vec_t *o = &l->cells[y];
        for (int x = 0; x < CW; x++) {
            unsigned at = 2 * y * LIGHT_WIDTH + 2 * x;
            const unsigned four[4] = {at, at + 1, at + LIGHT_WIDTH, at + LIGHT_WIDTH + 1};
            uint32_t r = 0, g = 0, b = 0, t = 2;
            for (int k = 0; k < 4; k++) {
                unsigned c = l->px[four[k]], m = l->mark[four[k]];
                const uint16_t *gain = gain_table[m >> 4];
                t += m == LIGHT_PLAIN? 128 : cover_table[m & 15];
                r += gain[c & 31]; g += gain[(c >> 5) & 31]; b += gain[(c >> 10) & 31];
            }
            r = clip16(r); g = clip16(g); b = clip16(b);
            ROUND_RAY(r, g, b, o->r[x], o->g[x], o->b[x]);
            o->t[x] = round_t(t >> 2);
        }
    }
}

/* ---- light on the picture */
static inline uint32_t brightness(uint32_t v)
{
    if (v < 32) return bright_table[v];
    unsigned e = 0;
    for (uint32_t s = v >> 5; s; s >>= 1) e++;
    return bright_table[e << 5 | ((v >> (e - 1)) & 31)];
}

static void compose(const light_t *l, const field_t *f, const uint8_t *mark, unsigned from, unsigned until, uint8_t *out)
{
    static const uint8_t dither[4] = {0, 2, 3, 1};
    const uint8_t *ambient = l->table + LIGHT_AMBIENT - LIGHT_FIRST;
    bool on = is_on(l);
    for (unsigned at = from; at < until; at++) {
        unsigned x = at % LIGHT_WIDTH, y = at / LIGHT_WIDTH, c = l->px[at];
        uint8_t *o = out + at * 3;
        if (!on) {
            for (int q = 0; q < 3; q++, c >>= 5) o[q] = (uint8_t)((c & 31) << 1 | (c & 31) >> 4);
            continue;
        }
        unsigned cx = x >> 1, cy = y >> 1;
        unsigned ox = (x & 1)? (cx < CW - 1? cx + 1 : cx) : (cx? cx - 1 : 0);
        unsigned oy = (y & 1)? (cy < CH - 1? cy + 1 : cy) : (cy? cy - 1 : 0);
        uint32_t own = mark[at] >> 4? 1024 : 0, nudge = (dither[(y & 1) << 1 | (x & 1)] * 2 + 1) * 1024;
        for (int q = 0; q < 3; q++, c >>= 5) {
            const uint16_t (*s)[CW] = f->c[q];
            uint32_t v = (s[cy][cx] * 9u + s[cy][ox] * 3u + s[oy][cx] * 3u + s[oy][ox]) >> 4;
            v = mark[at] == LIGHT_PLAIN? 1024 : clip16(v + ambient[q] * 4 + own);
            o[q] = (uint8_t)least(((c & 31) * brightness(v) * 65 + nudge) >> 13, 63);
        }
    }
}

static void catch_up(light_t *l, unsigned until)
{
    if (l->composed >= until) return;
    if (is_on(l)) l->lit = true;
    compose(l, &l->shown, l->mark, l->composed, until, l->out);
    l->composed = until;
}

/* ---- what a host calls */
light_t *light_new(void)
{
    light_t *l = calloc(1, sizeof(*l));
    return l;
}

void light_free(light_t *l) { free(l); }
void light_reset(light_t *l) { if (l) memset(l, 0, sizeof(*l)); }

void light_write(light_t *l, uint8_t address, uint8_t value)
{
    if (!l || address < LIGHT_FIRST || address > LIGHT_CONTROL) return;
    uint8_t *byte = &l->table[address - LIGHT_FIRST];
    /* marks go with each pixel as it is drawn. The rest counts for the pixels still to come */
    if (address >= LIGHT_AMBIENT && *byte != value) catch_up(l, l->drawn);
    *byte = value;
}

bool light_load_table(light_t *l, const uint8_t *table, size_t size)
{
    if (!l || !table) return false;
    if (size != LIGHT_TABLE_SIZE && size != LIGHT_SHORT_TABLE_SIZE) return false;
    unsigned address = LIGHT_CONTROL + 1 - (unsigned)size;
    for (unsigned a = LIGHT_FIRST; a < address; a++) light_write(l, a, 0);
    for (; address <= LIGHT_CONTROL; address++) light_write(l, address, *(table++));
    return true;
}

void light_pixel(light_t *l, unsigned at, uint16_t rgb15, uint8_t label)
{
    if (!l || at >= LIGHT_PIXELS) return;
    label &= LIGHT_LABELS - 1;
    l->px[at] = rgb15 & 0x7FFF;
    l->label[at] = l->last_label = label;
    l->mark[at] = find_mark(l, label);
    l->drawn = at + 1;
}

void light_blank(light_t *l, uint16_t rgb15)
{
    if (!l) return;
    l->composed = 0;
    l->lit = false;
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) light_pixel(l, at, rgb15, l->last_label);
}

void light_vblank(light_t *l)
{
    if (!l) return;
    catch_up(l, LIGHT_PIXELS);
    l->was_lit = l->lit;
    l->lit = false;
    l->drawn = l->composed = 0;
}

void light_next(light_t *l, uint32_t clocks)
{
    if (!l) return;
    l->busy = l->busy > clocks? l->busy - clocks : 0;
    if (l->busy) {
        run_stages(l, STAGES);
        return;
    }
    if (l->ready) {
        run_stages(l, STAGES);
        l->shown = l->next;
        l->ready = false;
    }
    if (is_on(l)) {
        collect(l);
        l->stage = 0;
        run_stages(l, STAGES / 2);
        l->busy = LIGHT_CLOCKS;
        l->ready = true;
    }
}

void light_settle(const light_t *l, uint8_t *out)
{
    if (!l || !out) return;
    light_t *copy = malloc(sizeof(*copy));
    if (!copy) return;
    memcpy(copy, l, offsetof(light_t, cells));
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) copy->mark[at] = find_mark(copy, copy->label[at]);
    collect(copy);
    copy->stage = 0;
    run_stages(copy, STAGES);
    compose(copy, &copy->next, copy->mark, 0, LIGHT_PIXELS, out);
    free(copy);
}

const uint8_t *light_table(const light_t *l) { return l? l->table : NULL; }
const uint8_t *light_picture(const light_t *l) { return l? l->out : NULL; }
const uint16_t *light_plain(const light_t *l) { return l? l->px : NULL; }
const uint8_t *light_labels(const light_t *l) { return l? l->label : NULL; }
bool light_is_lit(const light_t *l) { return l && l->was_lit; }
