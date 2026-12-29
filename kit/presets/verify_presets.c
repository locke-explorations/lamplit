/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* Verifies a Lamplit format-1 .table preset against emulator/core/light.c. */
#include "light.h"
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum {
    EMIT_X0 = 56, EMIT_X1 = 64, EMIT_Y0 = 60, EMIT_Y1 = 68,
    WALL_X0 = 84, WALL_X1 = 92, WALL_Y0 = 40, WALL_Y1 = 88,
    HUD_Y0 = 120,
    LIT_X = 68, LIT_Y = 64,
    SHAD_X = 96, SHAD_Y = 64,
};

static uint8_t *read_file_exact(const char *path, size_t *out_size)
{
    FILE *fp = fopen(path, "rb");
    if (!fp) {
        fprintf(stderr, "error: cannot open %s\n", path);
        return NULL;
    }
    if (fseek(fp, 0, SEEK_END) != 0) {
        fclose(fp);
        return NULL;
    }
    long len = ftell(fp);
    if (len < 0 || fseek(fp, 0, SEEK_SET) != 0) {
        fclose(fp);
        return NULL;
    }
    size_t sz = (size_t)len;
    uint8_t *buf = malloc(sz ? sz : 1);
    if (!buf) {
        fclose(fp);
        return NULL;
    }
    if (sz && fread(buf, 1, sz, fp) != sz) {
        free(buf);
        fclose(fp);
        return NULL;
    }
    fclose(fp);
    *out_size = sz;
    return buf;
}

static void draw_scene(light_t *l,
                       bool has_emit, uint8_t l_emit, uint16_t c_emit,
                       bool has_wall, uint8_t l_wall, uint16_t c_wall,
                       uint8_t l_floor, uint16_t c_floor,
                       uint8_t l_hud, uint16_t c_hud,
                       bool flood_emit)
{
    for (unsigned y = 0; y < LIGHT_HEIGHT; y++) {
        for (unsigned x = 0; x < LIGHT_WIDTH; x++) {
            unsigned at = y * LIGHT_WIDTH + x;
            uint16_t col = c_floor;
            uint8_t lab = l_floor;
            if (y >= HUD_Y0) {
                col = c_hud;
                lab = l_hud;
            } else if (flood_emit) {
                col = 0x7FFF;
                lab = l_emit;
            } else if (has_emit && x >= EMIT_X0 && x < EMIT_X1 && y >= EMIT_Y0 && y < EMIT_Y1) {
                col = c_emit;
                lab = l_emit;
            } else if (has_wall && x >= WALL_X0 && x < WALL_X1 && y >= WALL_Y0 && y < WALL_Y1) {
                col = c_wall;
                lab = l_wall;
            }
            light_pixel(l, at, col, lab);
        }
    }
}

static int px_sum(const uint8_t *buf, unsigned x, unsigned y)
{
    unsigned i = (y * LIGHT_WIDTH + x) * 3u;
    return (int)buf[i] + (int)buf[i + 1] + (int)buf[i + 2];
}

static void px_rgb(const uint8_t *buf, unsigned x, unsigned y, int out[3])
{
    unsigned i = (y * LIGHT_WIDTH + x) * 3u;
    out[0] = (int)buf[i];
    out[1] = (int)buf[i + 1];
    out[2] = (int)buf[i + 2];
}

static uint8_t plain_expected(unsigned c5, unsigned x, unsigned y)
{
    static const uint8_t dither[4] = {0, 2, 3, 1};
    unsigned nudge = (dither[((y & 1u) << 1) | (x & 1u)] * 2u + 1u) * 1024u;
    unsigned v = ((c5 & 31u) * 258u * 65u + nudge) >> 13;
    return (uint8_t)(v > 63u ? 63u : v);
}

static int parse_int_arg(const char *s, int base, int lo, int hi, const char *name)
{
    char *end = NULL;
    long v = strtol(s, &end, base);
    if (!s[0] || !end || *end != '\0' || v < lo || v > hi) {
        fprintf(stderr, "error: invalid %s '%s'\n", name, s);
        exit(2);
    }
    return (int)v;
}

int main(int argc, char **argv)
{
    if (argc != 10 && argc != 11) {
        fprintf(stderr,
                "usage: %s <table> <l_emit> <l_floor> <l_occl> <l_hud> "
                "<c_emit> <c_floor> <c_occl> <c_hud> [l_emit2]\n",
                argv[0]);
        return 2;
    }

    const char *path = argv[1];
    uint8_t l_emit = (uint8_t)parse_int_arg(argv[2], 0, 0, 127, "l_emit");
    uint8_t l_floor = (uint8_t)parse_int_arg(argv[3], 0, 0, 127, "l_floor");
    uint8_t l_occl = (uint8_t)parse_int_arg(argv[4], 0, 0, 127, "l_occl");
    uint8_t l_hud = (uint8_t)parse_int_arg(argv[5], 0, 0, 127, "l_hud");
    uint16_t c_emit = (uint16_t)parse_int_arg(argv[6], 0, 0, 0x7FFF, "c_emit");
    uint16_t c_floor = (uint16_t)parse_int_arg(argv[7], 0, 0, 0x7FFF, "c_floor");
    uint16_t c_occl = (uint16_t)parse_int_arg(argv[8], 0, 0, 0x7FFF, "c_occl");
    uint16_t c_hud = (uint16_t)parse_int_arg(argv[9], 0, 0, 0x7FFF, "c_hud");
    bool check_set2 = (argc == 11);
    uint8_t l_emit2 = check_set2 ? (uint8_t)parse_int_arg(argv[10], 0, 64, 127, "l_emit2") : 0;

    size_t sz = 0;
    uint8_t *tbl = read_file_exact(path, &sz);
    if (!tbl || (sz != LIGHT_TABLE_SIZE && sz != LIGHT_SHORT_TABLE_SIZE)) {
        fprintf(stderr, "FAIL %s: invalid table size %zu\n", path, sz);
        free(tbl);
        return 1;
    }

    uint8_t expect_ctrl = (sz == LIGHT_TABLE_SIZE) ? 0x03 : 0x01;
    if (tbl[sz - 1] != expect_ctrl) {
        fprintf(stderr, "FAIL %s: control byte 0x%02X != expected 0x%02X\n",
                path, tbl[sz - 1], expect_ctrl);
        free(tbl);
        return 1;
    }

    uint8_t *out_a = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_b = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_c = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_d = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_e = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_stock = malloc(LIGHT_PIXELS * 3);
    uint8_t *out_s2 = malloc(LIGHT_PIXELS * 3);
    light_t *l = light_new();
    if (!out_a || !out_b || !out_c || !out_d || !out_e || !out_stock || !out_s2 || !l) {
        fprintf(stderr, "FAIL %s: out of memory\n", path);
        free(out_a); free(out_b); free(out_c); free(out_d); free(out_e); free(out_stock); free(out_s2);
        light_free(l);
        free(tbl);
        return 1;
    }

    if (!light_load_table(l, tbl, sz)) {
        fprintf(stderr, "FAIL %s: light_load_table rejected file\n", path);
        free(out_a); free(out_b); free(out_c); free(out_d); free(out_e); free(out_stock); free(out_s2);
        light_free(l);
        free(tbl);
        return 1;
    }

    /* Scene A: full preset (emitter + occluder + HUD) */
    draw_scene(l, true, l_emit, c_emit, true, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
    light_settle(l, out_a);

    /* Scene B: ambient-only (no emitter, with occluder + HUD) */
    draw_scene(l, false, l_emit, c_emit, true, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
    light_settle(l, out_b);

    /* Scene C: unobstructed (emitter, no occluder, with HUD) */
    draw_scene(l, true, l_emit, c_emit, false, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
    light_settle(l, out_c);

    /* Scene F: unlit stock fallback (light off via $C3 = 0) through normal host path */
    light_reset(l);
    draw_scene(l, true, l_emit, c_emit, true, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
    light_vblank(l);
    if (light_is_lit(l)) {
        fprintf(stderr, "FAIL %s: light_is_lit() unexpectedly true when $C3=0\n", path);
        free(out_a); free(out_b); free(out_c); free(out_d); free(out_e); free(out_stock); free(out_s2);
        light_free(l);
        free(tbl);
        return 1;
    }
    memcpy(out_stock, light_picture(l), LIGHT_PIXELS * 3);

    /* Scene D: zero ambient, no emitters, no occluders, plain $0F HUD */
    light_reset(l);
    light_write(l, (uint8_t)(0x80 + (l_hud & 63)), LIGHT_PLAIN);
    light_write(l, LIGHT_CONTROL, 0x01);
    draw_scene(l, false, l_emit, c_emit, false, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
    light_settle(l, out_d);

    /* Scene E: max ambient (255,255,255), full screen glow=15 flood, plain $0F HUD */
    light_reset(l);
    light_write(l, (uint8_t)(0x80 + (l_emit & 63)), 0xF0);
    light_write(l, (uint8_t)(0x80 + (l_hud & 63)), LIGHT_PLAIN);
    light_write(l, LIGHT_AMBIENT + 0, 255);
    light_write(l, LIGHT_AMBIENT + 1, 255);
    light_write(l, LIGHT_AMBIENT + 2, 255);
    light_write(l, LIGHT_CONTROL, 0x01);
    draw_scene(l, false, (uint8_t)(l_emit & 63), 0x7FFF, false, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, true);
    light_settle(l, out_e);

    int ok = 1;
    int lit_a = px_sum(out_a, LIT_X, LIT_Y);
    int lit_b = px_sum(out_b, LIT_X, LIT_Y);
    int lit_stock = px_sum(out_stock, LIT_X, LIT_Y);
    int shad_a = px_sum(out_a, SHAD_X, SHAD_Y);
    int shad_c = px_sum(out_c, SHAD_X, SHAD_Y);
    int emit_delta_amb = lit_a - lit_b;
    int emit_delta_stock = lit_a - lit_stock;
    int shadow_delta = shad_c - shad_a;

    if (emit_delta_amb < 8) {
        fprintf(stderr, "FAIL %s: emitter did not brighten neighbor vs ambient-only (%d vs %d, delta=%d)\n",
                path, lit_a, lit_b, emit_delta_amb);
        ok = 0;
    }
    if (emit_delta_stock <= 0) {
        fprintf(stderr, "FAIL %s: emitter did not brighten neighbor vs unlit stock fallback (%d vs %d, delta=%d)\n",
                path, lit_a, lit_stock, emit_delta_stock);
        ok = 0;
    }
    if (shadow_delta < 5) {
        fprintf(stderr, "FAIL %s: occluder did not cast measurable shadow (%d unobstructed vs %d shadowed, delta=%d)\n",
                path, shad_c, shad_a, shadow_delta);
        ok = 0;
    }

    int hud_diff_dark = 0;
    int hud_diff_flood = 0;
    int hud_diff_formula = 0;
    int hud_max_stock_delta = 0;
    for (unsigned y = HUD_Y0; y < LIGHT_HEIGHT; y++) {
        for (unsigned x = 0; x < LIGHT_WIDTH; x++) {
            int pa[3], pd[3], pe[3], ps[3];
            px_rgb(out_a, x, y, pa);
            px_rgb(out_d, x, y, pd);
            px_rgb(out_e, x, y, pe);
            px_rgb(out_stock, x, y, ps);
            for (int q = 0; q < 3; q++) {
                if (pa[q] != pd[q]) hud_diff_dark++;
                if (pa[q] != pe[q]) hud_diff_flood++;
                uint8_t exp_q = plain_expected((c_hud >> (q * 5)) & 31u, x, y);
                if (pa[q] != exp_q) hud_diff_formula++;
                int d = pa[q] - ps[q];
                if (d < 0) d = -d;
                if (d > hud_max_stock_delta) hud_max_stock_delta = d;
            }
        }
    }

    if (hud_diff_dark != 0 || hud_diff_flood != 0 || hud_diff_formula != 0) {
        fprintf(stderr,
                "FAIL %s: plain $0F HUD modified (dark_diff=%d, flood_diff=%d, formula_diff=%d)\n",
                path, hud_diff_dark, hud_diff_flood, hud_diff_formula);
        ok = 0;
    }
    if (hud_max_stock_delta > 1) {
        fprintf(stderr, "FAIL %s: plain $0F HUD drifted from stock by %d (>1 LSB)\n",
                path, hud_max_stock_delta);
        ok = 0;
    }

    int set2_delta = 0;
    if (check_set2) {
        light_reset(l);
        if (!light_load_table(l, tbl, sz)) {
            fprintf(stderr, "FAIL %s: reload failed for set2 check\n", path);
            ok = 0;
        } else {
            draw_scene(l, true, l_emit2, c_emit, true, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
            light_settle(l, out_s2);
            int lit_s2 = px_sum(out_s2, LIT_X, LIT_Y);
            set2_delta = lit_s2 - lit_b;
            if (set2_delta < 8) {
                fprintf(stderr, "FAIL %s: second-set emitter label %u did not brighten neighbor (%d vs %d, delta=%d)\n",
                        path, (unsigned)l_emit2, lit_s2, lit_b, set2_delta);
                ok = 0;
            }
            /* If set 1 at the same palette slot is non-emissive, confirm clearing bit 6 turns glow off. */
            uint8_t base_slot = (uint8_t)(l_emit2 & 63u);
            uint8_t m_set1 = tbl[64 + base_slot];
            uint8_t m_set2 = tbl[base_slot];
            if ((m_set1 >> 4) == 0 && (m_set2 >> 4) > 0) {
                draw_scene(l, true, base_slot, c_emit, true, l_occl, c_occl, l_floor, c_floor, l_hud, c_hud, false);
                light_settle(l, out_s2);
                int lit_s1_same = px_sum(out_s2, LIT_X, LIT_Y);
                if (lit_s2 - lit_s1_same < 8) {
                    fprintf(stderr,
                            "FAIL %s: identical-RGB set1 (%u, mark=0x%02X) vs set2 (%u, mark=0x%02X) did not separate glow (%d vs %d)\n",
                            path, (unsigned)base_slot, m_set1, (unsigned)l_emit2, m_set2, lit_s2, lit_s1_same);
                    ok = 0;
                }
            }
        }
    }

    if (ok) {
        printf("PASS %s (%zuB, ctrl=0x%02X): emit_vs_amb=+%d, emit_vs_stock=+%d, shadow=-%d, hud_diff=0 (vs_stock<=%dLSB)%s",
               path, sz, tbl[sz - 1], emit_delta_amb, emit_delta_stock, shadow_delta,
               hud_max_stock_delta, check_set2 ? ", set2_vs_amb=" : "");
        if (check_set2) printf("+%d", set2_delta);
        printf("\n");
    }

    free(out_a); free(out_b); free(out_c); free(out_d); free(out_e); free(out_stock); free(out_s2);
    light_free(l);
    free(tbl);
    return ok ? 0 : 1;
}
