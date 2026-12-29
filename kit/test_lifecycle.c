/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* Developer lifecycle regression harness for the Lamplit v2 live-light kit contract.
   Compiled and executed by: python3 kit/test_lifecycle.py
   Links against the real emulator/core/light.c and a host-mocked copy of kit/gbdk/light.c. */
#include "light.h"
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Layout matches kit/gbdk/light.h (verified by _Static_assert in the generated host wrapper). */
typedef struct {
    uint8_t second[16][4];
    uint8_t first[16][4];
    uint8_t ambient[3];
    uint8_t control;
} gbdk_light_table_t;

enum {
    KIT_GLOW_SHIFT = 4,
    KIT_PLAIN = 0x0F,
    KIT_OFF_ONE = 0,
    KIT_ON_ONE = 1,
    KIT_OFF_TWO = 2,
    KIT_ON_TWO = 3,
    KIT_ON = 3,
    KIT_BKG_BASE = 0x80,
    KIT_SECOND_MARKS = -0x40,
    FRAME_CLOCKS = 70224,
};

extern uint8_t light_found(void);
extern uint8_t light_set(const gbdk_light_table_t *table);
extern uint8_t light_set_one(const uint8_t *table68);
extern void light_mark(uint8_t which, uint8_t mark);
extern void light_ambient(uint8_t red, uint8_t green, uint8_t blue);
extern void light_control(uint8_t control);
extern void light_off(void);
extern void light_on(void);

/* ---- Mocked GBC MMIO bus ($FF78/$FF79) wired to emulator/core/light.c */
typedef enum {
    BUS_PRESENT_V1 = 0,
    BUS_ABSENT = 1,
    BUS_UNSUPPORTED_V2 = 2,
    BUS_UNSUPPORTED_V0 = 3,
} bus_mode_t;

typedef struct {
    uint8_t is_addr;   /* 1 = write to $FF78, 0 = write to $FF79 */
    uint8_t target;    /* table address targeted by write (for $FF79 writes) */
    uint8_t value;
} bus_write_t;

static light_t *g_emu = NULL;
static bus_mode_t g_mode = BUS_PRESENT_V1;
static uint8_t g_ptr = 0;
static unsigned g_addr_reads = 0;
static unsigned g_data_reads = 0;
static unsigned g_addr_writes = 0;
static unsigned g_data_writes = 0;
static bus_write_t g_log[512];
static unsigned g_log_len = 0;

static void bus_reset_counts(void) {
    g_addr_reads = g_data_reads = g_addr_writes = g_data_writes = 0;
    g_log_len = 0;
}

uint8_t mock_addr_read(void) {
    g_addr_reads++;
    switch (g_mode) {
    case BUS_PRESENT_V1:
    case BUS_UNSUPPORTED_V2:
    case BUS_UNSUPPORTED_V0:
        return LIGHT_PRESENT;
    case BUS_ABSENT:
    default:
        return 0xFF;
    }
}

uint8_t mock_data_read(void) {
    g_data_reads++;
    switch (g_mode) {
    case BUS_PRESENT_V1:
        return LIGHT_FORMAT;
    case BUS_UNSUPPORTED_V2:
        return 2;
    case BUS_UNSUPPORTED_V0:
        return 0;
    case BUS_ABSENT:
    default:
        return 0xFF;
    }
}

void mock_addr_write(uint8_t v) {
    g_addr_writes++;
    if (g_log_len < sizeof(g_log) / sizeof(g_log[0])) {
        g_log[g_log_len].is_addr = 1;
        g_log[g_log_len].target = v;
        g_log[g_log_len].value = v;
        g_log_len++;
    }
    if (g_mode == BUS_PRESENT_V1) {
        g_ptr = v;
    }
}

void mock_data_write(uint8_t v) {
    g_data_writes++;
    if (g_log_len < sizeof(g_log) / sizeof(g_log[0])) {
        g_log[g_log_len].is_addr = 0;
        g_log[g_log_len].target = g_ptr;
        g_log[g_log_len].value = v;
        g_log_len++;
    }
    if (g_mode == BUS_PRESENT_V1) {
        if (g_emu) light_write(g_emu, g_ptr, v);
        g_ptr = (uint8_t)(g_ptr + 1u);
    }
}

/* ---- Assertion helpers */
static int g_failures = 0;
static int g_checks = 0;

static void check(int cond, const char *msg) {
    g_checks++;
    if (!cond) {
        fprintf(stderr, "FAIL: %s\n", msg);
        g_failures++;
    }
}

static uint16_t rgb15(uint8_t r, uint8_t g, uint8_t b) {
    return (uint16_t)((r & 31u) | ((g & 31u) << 5) | ((b & 31u) << 10));
}

static uint8_t unlit6(uint8_t c5) {
    c5 &= 31u;
    return (uint8_t)((c5 << 1) | (c5 >> 4));
}

/* brightness(1024) in emulator/core/light.c: bright_table[(6 << 5) | 0] == 258 */
static uint8_t plain6(uint8_t c5, unsigned x, unsigned y) {
    static const uint8_t dither[4] = {0, 2, 3, 1};
    uint32_t nudge = (uint32_t)(dither[((y & 1u) << 1) | (x & 1u)] * 2u + 1u) * 1024u;
    uint32_t v = ((uint32_t)(c5 & 31u) * 258u * 65u + nudge) >> 13;
    return (uint8_t)(v > 63u ? 63u : v);
}

static unsigned diff_pixels(const uint8_t *a, const uint8_t *b) {
    unsigned diff = 0;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        if (a[i * 3 + 0] != b[i * 3 + 0] ||
            a[i * 3 + 1] != b[i * 3 + 1] ||
            a[i * 3 + 2] != b[i * 3 + 2]) {
            diff++;
        }
    }
    return diff;
}

static void check_stock_fallback(const uint16_t *scene_px, const uint8_t *out, const char *label) {
    unsigned bad = 0;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        uint16_t c = scene_px[i];
        uint8_t er = unlit6((uint8_t)(c & 31u));
        uint8_t eg = unlit6((uint8_t)((c >> 5) & 31u));
        uint8_t eb = unlit6((uint8_t)((c >> 10) & 31u));
        if (out[i * 3 + 0] != er || out[i * 3 + 1] != eg || out[i * 3 + 2] != eb) {
            bad++;
        }
    }
    if (bad) {
        fprintf(stderr, "FAIL: %s (%u pixels differ from stock RGB555->RGB666)\n", label, bad);
        g_failures++;
    }
    g_checks++;
}

/* Build a deterministic synthetic scene with:
   - floor (label 0, muted gray-blue)
   - non-emissive wall (label 1, attr bit 4 clear, warm amber rgb15(30,22,10))
   - identical-RGB lamp (label 64|1, attr bit 4 set, SAME warm amber rgb15(30,22,10))
   - plain-marked caption bar at bottom (label 2, distinctive rgb15(28,12,20)) */
static void build_scene(uint16_t *px, uint8_t *labels) {
    const uint16_t floor_col = rgb15(10, 12, 16);
    const uint16_t shared_col = rgb15(30, 22, 10);
    const uint16_t caption_col = rgb15(28, 12, 20);
    for (unsigned y = 0; y < LIGHT_HEIGHT; y++) {
        for (unsigned x = 0; x < LIGHT_WIDTH; x++) {
            unsigned at = y * LIGHT_WIDTH + x;
            if (y >= 120 && y < 136 && x >= 16 && x < 144) {
                /* Plain-marked caption */
                px[at] = caption_col;
                labels[at] = 2;
            } else if (y >= 32 && y < 64 && x >= 24 && x < 56) {
                /* Non-emissive wall: attr bit 4 clear */
                px[at] = shared_col;
                labels[at] = 1;
            } else if (y >= 32 && y < 64 && x >= 104 && x < 136) {
                /* Identical-RGB lamp: attr bit 4 set */
                px[at] = shared_col;
                labels[at] = 64 | 1;
            } else {
                px[at] = floor_col;
                labels[at] = 0;
            }
        }
    }
}

static void render_frame(light_t *l, const uint16_t *px, const uint8_t *labels) {
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) {
        light_pixel(l, at, px[at], labels[at]);
    }
    light_vblank(l);
    light_next(l, FRAME_CLOCKS);
}

static void make_two_set_table(gbdk_light_table_t *t, uint8_t ctrl) {
    memset(t, 0, sizeof(*t));
    /* First set: wall (color 1) blocks light; caption (color 2) is plain */
    t->first[0][1] = 10;                 /* LIGHT_BLOCK(10) */
    t->first[0][2] = KIT_PLAIN;
    /* Second set: lamp (color 1) glows; caption (color 2) is plain */
    t->second[0][1] = (uint8_t)(10 << KIT_GLOW_SHIFT); /* LIGHT_GLOW(10) */
    t->second[0][2] = KIT_PLAIN;
    t->ambient[0] = 10;
    t->ambient[1] = 14;
    t->ambient[2] = 24;
    t->control = ctrl;
}

static void make_one_set_table68(uint8_t *t68, uint8_t ctrl) {
    memset(t68, 0, 68);
    t68[1] = 10;                         /* color 1 blocks light */
    t68[2] = KIT_PLAIN;                  /* color 2 is plain */
    t68[64] = 10;
    t68[65] = 14;
    t68[66] = 24;
    t68[67] = ctrl;
}

/* ---- Test 1: Absent & unsupported format zero-write guard */
static void test_absent_and_unsupported(const uint16_t *px, const uint8_t *labels) {
    gbdk_light_table_t t;
    uint8_t t68[68];
    make_two_set_table(&t, KIT_ON_TWO);
    make_one_set_table68(t68, KIT_ON_ONE);

    const bus_mode_t modes[] = {BUS_ABSENT, BUS_UNSUPPORTED_V2, BUS_UNSUPPORTED_V0};
    const char *names[] = {"absent ($FF)", "unsupported ($4C/$02)", "unsupported ($4C/$00)"};

    for (size_t m = 0; m < 3; m++) {
        light_t *l = light_new();
        g_emu = l;
        g_mode = modes[m];
        bus_reset_counts();

        check(light_found() == 0, names[m]);
        if (modes[m] == BUS_ABSENT) {
            check(g_data_reads == 0, "absent ($FF) must not read $FF79");
        } else {
            check(g_data_reads == 1, "present-magic ($4C) must read $FF79 once to verify format");
        }

        check(light_set(&t) == 0, "light_set returns 0 when absent/unsupported");
        check(light_set_one(t68) == 0, "light_set_one returns 0 when absent/unsupported");
        light_mark(KIT_BKG_BASE + 1, 0x80);
        light_ambient(20, 30, 40);
        light_control(KIT_ON_TWO);
        light_off();
        light_on();

        check(g_addr_writes == 0, "ZERO writes to $FF78 when absent/unsupported");
        check(g_data_writes == 0, "ZERO writes to $FF79 when absent/unsupported");

        if (modes[m] == BUS_ABSENT) {
            check(g_data_reads == 0, "ZERO reads of $FF79 across all kit calls when $FF78 != $4C");
        }

        render_frame(l, px, labels);
        check_stock_fallback(px, light_picture(l), names[m]);
        light_free(l);
    }

    /* Also verify all 32 RGB555 channel levels match exact (c<<1)|(c>>4) when off */
    light_t *l = light_new();
    for (unsigned c = 0; c < 32; c++) {
        uint16_t color = rgb15((uint8_t)c, (uint8_t)((31u - c) & 31u), (uint8_t)((c * 3u) & 31u));
        light_pixel(l, c, color, 0);
    }
    light_vblank(l);
    const uint8_t *out = light_picture(l);
    for (unsigned c = 0; c < 32; c++) {
        uint8_t er = unlit6((uint8_t)c);
        uint8_t eg = unlit6((uint8_t)((31u - c) & 31u));
        uint8_t eb = unlit6((uint8_t)((c * 3u) & 31u));
        check(out[c * 3 + 0] == er && out[c * 3 + 1] == eg && out[c * 3 + 2] == eb,
              "all 32 RGB555 levels convert bit-for-bit to stock RGB666 when light off");
    }
    light_free(l);
}

/* ---- Test 2: Staging order and format-1 checks for GBDK kit */
static void test_gbdk_staging_order(void) {
    gbdk_light_table_t t2, t1;
    uint8_t t68[68];
    make_two_set_table(&t2, KIT_ON_TWO);
    make_two_set_table(&t1, KIT_ON_ONE);
    make_one_set_table68(t68, KIT_ON_ONE);

    light_t *l = light_new();
    g_emu = l;
    g_mode = BUS_PRESENT_V1;

    /* light_found */
    bus_reset_counts();
    check(light_found() == 1, "light_found returns 1 on $4C/$01");
    check(g_addr_reads == 1 && g_data_reads == 1, "light_found reads $FF78 then $FF79 once each");
    check(g_addr_writes == 0 && g_data_writes == 0, "light_found makes zero writes");

    /* light_set with two-set control ($03): must stage $C3 = $02 first, then $40..$C2, then $C3 = $03 */
    bus_reset_counts();
    check(light_set(&t2) == 1, "light_set returns 1 on format 1");
    check(g_log_len >= 135, "light_set writes control stage + 132 table bytes");
    check(g_log[0].is_addr == 1 && g_log[0].value == 0xC3, "light_set addresses $C3 first");
    check(g_log[1].is_addr == 0 && g_log[1].target == 0xC3 && g_log[1].value == 0x02,
          "light_set stages $C3 = 0x02 (bit 0 off, bit 1 preserved) before streaming");
    check(g_log[2].is_addr == 1 && g_log[2].value == 0x40, "light_set then addresses $40");
    for (unsigned i = 0; i < 132; i++) {
        check(g_log[3 + i].is_addr == 0 && g_log[3 + i].target == (uint8_t)(0x40 + i),
              "light_set streams sequential $40..$C3");
    }
    check(g_log[3 + 131].target == 0xC3 && g_log[3 + 131].value == KIT_ON_TWO,
          "light_set writes target control byte $03 to $C3 last");
    check(light_table(l)[0xC3 - 0x40] == KIT_ON_TWO, "emulator table $C3 == $03");

    /* light_set with one-set control ($01): must stage $C3 = $00 first, then $40..$C2, then $C3 = $01 */
    bus_reset_counts();
    check(light_set(&t1) == 1, "light_set (one-set) returns 1 on format 1");
    check(g_log[1].target == 0xC3 && g_log[1].value == 0x00,
          "light_set (ctrl=$01) stages $C3 = 0x00 before streaming");
    check(g_log[3 + 131].target == 0xC3 && g_log[3 + 131].value == KIT_ON_ONE,
          "light_set (ctrl=$01) writes $01 to $C3 last");

    /* light_set_one (68 bytes): must stage $C3 = $00 first, then $80..$C2, then $C3 = table68[67] */
    bus_reset_counts();
    check(light_set_one(t68) == 1, "light_set_one returns 1 on format 1");
    check(g_log_len == 3 + 68, "light_set_one writes control stage + addr $80 + 68 bytes");
    check(g_log[0].is_addr == 1 && g_log[0].value == 0xC3, "light_set_one addresses $C3 first");
    check(g_log[1].is_addr == 0 && g_log[1].target == 0xC3 && g_log[1].value == 0x00,
          "light_set_one stages $C3 = 0x00 (clears bits 0 and 1)");
    check(g_log[2].is_addr == 1 && g_log[2].value == 0x80, "light_set_one then addresses $80");
    for (unsigned i = 0; i < 68; i++) {
        check(g_log[3 + i].is_addr == 0 && g_log[3 + i].target == (uint8_t)(0x80 + i),
              "light_set_one streams sequential $80..$C3");
    }
    check(g_log[3 + 67].target == 0xC3 && g_log[3 + 67].value == KIT_ON_ONE,
          "light_set_one writes table68[67] to $C3 last");

    /* light_control / light_off / light_on */
    light_control(KIT_OFF_TWO);
    check(light_table(l)[0xC3 - 0x40] == KIT_OFF_TWO, "light_control(LIGHT_OFF_TWO) writes $02");
    light_control(KIT_ON_TWO);
    check(light_table(l)[0xC3 - 0x40] == KIT_ON_TWO, "light_control(LIGHT_ON_TWO) writes $03");
    light_off();
    check(light_table(l)[0xC3 - 0x40] == KIT_OFF_ONE, "light_off() writes $00");
    light_on();
    check(light_table(l)[0xC3 - 0x40] == KIT_ON, "light_on() writes $03 (backward compat)");

    light_free(l);
}

/* ---- Test 3: One-set lifecycle ($01) */
static void test_one_set_lifecycle(const uint16_t *px, const uint8_t *labels) {
    uint8_t t68[68];
    make_one_set_table68(t68, KIT_ON_ONE);
    g_mode = BUS_PRESENT_V1;

    /* Uninterrupted one-set reference */
    light_t *ref = light_new();
    g_emu = ref;
    check(light_set_one(t68) == 1, "one-set ref load");
    for (int f = 0; f < 6; f++) render_frame(ref, px, labels);

    /* Device under test starts with stale two-set table ($40..$7F = 0xF0 max glow, $C3 = $03) */
    light_t *dut = light_new();
    g_emu = dut;
    for (uint8_t a = 0x40; a <= 0x7F; a++) light_write(dut, a, 0xF0);
    light_write(dut, 0xC3, KIT_ON_TWO);

    check(light_set_one(t68) == 1, "one-set load over stale two-set memory");
    check(light_table(dut)[0xC3 - 0x40] == KIT_ON_ONE, "one-set keeps bit 1 clear");
    for (int f = 0; f < 6; f++) render_frame(dut, px, labels);
    check(diff_pixels(light_picture(dut), light_picture(ref)) == 0,
          "one-set attr-bit-4 tile still uses first-set marks (ignores stale second set)");

    /* Confirm the attr-bit-4 tile (x=120,y=48) matches the clear-bit tile (x=40,y=48) */
    const uint8_t *p = light_picture(dut);
    unsigned wall_i = (48u * LIGHT_WIDTH + 40u) * 3u;
    unsigned attr_i = (48u * LIGHT_WIDTH + 120u) * 3u;
    check(p[wall_i] == p[attr_i] && p[wall_i + 1] == p[attr_i + 1] && p[wall_i + 2] == p[attr_i + 2],
          "in one-set mode, identical wall and attr-bit-4 tile render identically");

    /* Pause/resume using one-set controls ($00 -> $01) */
    light_control(KIT_OFF_ONE);
    check(light_table(dut)[0xC3 - 0x40] == KIT_OFF_ONE, "one-set off writes $00");
    render_frame(dut, px, labels);
    check_stock_fallback(px, light_picture(dut), "one-set paused fallback");

    light_control(KIT_ON_ONE);
    check(light_table(dut)[0xC3 - 0x40] == KIT_ON_ONE, "one-set on writes $01 (bit 1 stays 0)");
    for (int f = 0; f < 6; f++) render_frame(dut, px, labels);
    check(diff_pixels(light_picture(dut), light_picture(ref)) == 0,
          "one-set stays pixel-exact after $00 -> $01 cycle");

    /* Room re-entry with light_set_one */
    check(light_set_one(t68) == 1, "one-set room re-entry");
    for (int f = 0; f < 6; f++) render_frame(dut, px, labels);
    check(diff_pixels(light_picture(dut), light_picture(ref)) == 0,
          "one-set stays pixel-exact after room re-entry");

    /* Simulated save-state load: fresh light_t with stale $40..$7F + explicit restore */
    light_t *loaded = light_new();
    g_emu = loaded;
    for (uint8_t a = 0x40; a <= 0x7F; a++) light_write(loaded, a, 0xF0);
    check(light_set_one(t68) == 1, "one-set explicit restore after save-state load");
    for (int f = 0; f < 6; f++) render_frame(loaded, px, labels);
    check(diff_pixels(light_picture(loaded), light_picture(ref)) == 0,
          "one-set stays pixel-exact after save-state load + table restore");
    light_free(loaded);

    /* Negative control: calling legacy light_on() ($03) enables bit 1 and exposes stale second set */
    g_emu = dut;
    light_on();
    check(light_table(dut)[0xC3 - 0x40] == KIT_ON, "legacy light_on() sets $03");
    for (int f = 0; f < 6; f++) render_frame(dut, px, labels);
    unsigned wrong_one = diff_pixels(light_picture(dut), light_picture(ref));
    check(wrong_one > 0, "negative control: light_on() ($03) on one-set scene exposes stale second set");

    light_free(dut);
    light_free(ref);
}

/* ---- Test 4: Two-set pause/resume ($03 -> $02 -> $03) + plain caption + negative control */
static void test_two_set_pause_resume_and_caption(const uint16_t *px, const uint8_t *labels) {
    gbdk_light_table_t t;
    make_two_set_table(&t, KIT_ON_TWO);
    g_mode = BUS_PRESENT_V1;

    /* Uninterrupted two-set reference */
    light_t *ref = light_new();
    g_emu = ref;
    check(light_set(&t) == 1, "two-set ref load");
    for (int f = 0; f < 6; f++) render_frame(ref, px, labels);

    /* Sanity: identical RGB lamp (attr bit 4 set) must be much brighter than non-emissive wall */
    const uint8_t *rp = light_picture(ref);
    unsigned wall_i = (48u * LIGHT_WIDTH + 40u) * 3u;
    unsigned lamp_i = (48u * LIGHT_WIDTH + 120u) * 3u;
    check(rp[lamp_i] > rp[wall_i] + 20, "identical-RGB lamp glows brighter than non-emissive wall");

    /* Plain-marked ($0F) caption pixels remain exact unmodified color after light-buffer settling */
    uint8_t settled[LIGHT_PIXELS * 3];
    light_settle(ref, settled);
    unsigned bad_caption = 0;
    for (unsigned y = 120; y < 136; y++) {
        for (unsigned x = 16; x < 144; x++) {
            unsigned i = (y * LIGHT_WIDTH + x) * 3u;
            uint8_t er = plain6(28, x, y);
            uint8_t eg = plain6(12, x, y);
            uint8_t eb = plain6(20, x, y);
            if (settled[i] != er || settled[i + 1] != eg || settled[i + 2] != eb ||
                rp[i] != er || rp[i + 1] != eg || rp[i + 2] != eb) {
                bad_caption++;
            }
        }
    }
    check(bad_caption == 0, "plain-marked ($0F) caption pixels stay exact after settling");

    /* Positive test: pause with $02 (preserves bit 1), draw transition frame with lamp tiles,
       resume with $03, and re-enter room with light_set. Verify 0 wrong pixels vs reference! */
    light_t *pos = light_new();
    g_emu = pos;
    check(light_set(&t) == 1, "two-set pos load");
    for (int f = 0; f < 6; f++) render_frame(pos, px, labels);

    light_control(KIT_OFF_TWO);
    check(light_table(pos)[0xC3 - 0x40] == KIT_OFF_TWO, "two-set pause writes $02");
    render_frame(pos, px, labels);
    check_stock_fallback(px, light_picture(pos), "two-set paused fallback");

    /* Draw next frame's pixels while still paused ($02), then switch on ($03) before line 0
       (matches VBlank resume on real hardware and SameBoy!). */
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) light_pixel(pos, at, px[at], labels[at]);
    light_vblank(pos);
    light_control(KIT_ON_TWO);
    light_next(pos, FRAME_CLOCKS);
    /* Wait for the newly launched light calculation (2 frames) to swap into shown */
    for (int f = 0; f < 4; f++) render_frame(pos, px, labels);
    check(diff_pixels(light_picture(pos), light_picture(ref)) == 0,
          "two-set $03 -> $02 -> $03 pause/resume produces 0 wrong pixels");

    /* Room re-entry with light_set keeps bit 1 set throughout staging */
    check(light_set(&t) == 1, "two-set room re-entry");
    for (int f = 0; f < 6; f++) render_frame(pos, px, labels);
    check(diff_pixels(light_picture(pos), light_picture(ref)) == 0,
          "two-set room re-entry produces 0 wrong pixels");

    /* Settled comparison also exact */
    uint8_t settled_pos[LIGHT_PIXELS * 3];
    light_settle(pos, settled_pos);
    check(diff_pixels(settled_pos, settled) == 0, "two-set settled frame matches reference exactly");

    /* First-transition-frame comparison: compare $02->$03 vs $00->$03 directly! */
    light_t *good_tr = light_new();
    light_t *bad_tr = light_new();
    uint8_t good_first[LIGHT_PIXELS * 3], bad_first[LIGHT_PIXELS * 3];

    /* Positive: pause with $02 (bit 1 preserved), draw scene, resume with $03 before line 0 */
    g_emu = good_tr;
    light_set(&t);
    light_control(KIT_OFF_TWO);
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) light_pixel(good_tr, at, px[at], labels[at]);
    light_vblank(good_tr);
    light_control(KIT_ON_TWO);
    light_next(good_tr, FRAME_CLOCKS); /* launches calc from paused draw; busy = 124823 */
    render_frame(good_tr, px, labels); /* frame 1: busy = 54599 */
    render_frame(good_tr, px, labels); /* frame 2: busy = 0 -> swaps paused draw's light into shown */
    render_frame(good_tr, px, labels); /* frame 3: first frame composed with that swapped light */
    memcpy(good_first, light_picture(good_tr), sizeof(good_first));

    /* Negative control: buggy pause with light_off() ($00, clears bit 1), draw scene, resume with $03 */
    g_emu = bad_tr;
    light_set(&t);
    light_off();
    for (unsigned at = 0; at < LIGHT_PIXELS; at++) light_pixel(bad_tr, at, px[at], labels[at]);
    light_vblank(bad_tr);
    light_control(KIT_ON_TWO);
    light_next(bad_tr, FRAME_CLOCKS);  /* launches calc from paused draw (lamp misread as wall!) */
    render_frame(bad_tr, px, labels);  /* frame 1: busy = 54599 */
    render_frame(bad_tr, px, labels);  /* frame 2: busy = 0 -> swaps dark light into shown */
    render_frame(bad_tr, px, labels);  /* frame 3: first frame composed with wrong dark light */
    memcpy(bad_first, light_picture(bad_tr), sizeof(bad_first));

    unsigned bad_tr_diff = diff_pixels(bad_first, light_picture(ref));
    unsigned good_tr_diff = diff_pixels(good_first, light_picture(ref));
    check(good_tr_diff == 0,
          "two-set transition ($02 -> $03) has 0 wrong pixels on the very first lit frame");
    check(bad_tr_diff > 1000,
          "negative control: clearing bit 1 ($00 -> $03) produces wrong transition pixels");

    /* Also confirm ambient change leaves plain-marked caption completely unchanged */
    g_emu = ref;
    light_ambient(255, 255, 255);
    render_frame(ref, px, labels);
    const uint8_t *bright = light_picture(ref);
    unsigned ambient_caption_diff = 0;
    for (unsigned y = 120; y < 136; y++) {
        for (unsigned x = 16; x < 144; x++) {
            unsigned i = (y * LIGHT_WIDTH + x) * 3u;
            if (bright[i] != plain6(28, x, y) ||
                bright[i + 1] != plain6(12, x, y) ||
                bright[i + 2] != plain6(20, x, y)) {
                ambient_caption_diff++;
            }
        }
    }
    check(ambient_caption_diff == 0, "plain-marked ($0F) caption ignores ambient changes");

    light_free(bad_tr);
    light_free(good_tr);
    light_free(pos);
    light_free(ref);
}

int main(void) {
    uint16_t *px = malloc(LIGHT_PIXELS * sizeof(*px));
    uint8_t *labels = malloc(LIGHT_PIXELS * sizeof(*labels));
    if (!px || !labels) {
        fprintf(stderr, "out of memory\n");
        free(px);
        free(labels);
        return 1;
    }
    build_scene(px, labels);

    test_absent_and_unsupported(px, labels);
    test_gbdk_staging_order();
    test_one_set_lifecycle(px, labels);
    test_two_set_pause_resume_and_caption(px, labels);

    free(px);
    free(labels);

    if (g_failures) {
        fprintf(stderr, "kit lifecycle C checks FAILED (%d failures across %d checks)\n",
                g_failures, g_checks);
        return 1;
    }
    printf("kit lifecycle C checks passed (%d checks)\n", g_checks);
    return 0;
}
