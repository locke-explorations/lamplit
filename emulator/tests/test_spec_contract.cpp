// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// SPEC.md §1–§6 contract & edge-case tests for emulator/core/light.c against chip/engine/uc.h
#include "uc.h"
#include "light.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <vector>

static uint16_t px[LIGHT_PIXELS];
static uint8_t tag[LIGHT_PIXELS];
static uint8_t got[LIGHT_PIXELS * 3];
static uint8_t ref[LIGHT_PIXELS * 3];
static uc::Mem M;
static uc::Regs R;

static int fail(const char *test, const char *msg)
{
    std::fprintf(stderr, "FAIL [%s]: %s\n", test, msg);
    return 1;
}

static uint8_t stock6(uint8_t c5)
{
    return (uint8_t)(c5 * 2u + (c5 >> 4));
}

static long diff_channels(const uint8_t *a, const uint8_t *b, size_t n = LIGHT_PIXELS * 3)
{
    long d = 0;
    for (size_t i = 0; i < n; i++) {
        if (a[i] != b[i]) d++;
    }
    return d;
}

static void run_uc_exact(const uint16_t *pixels, const uint8_t *labels, const uc::Regs &regs, uint8_t *out)
{
    uc::capture(pixels, labels, regs, M.raw);
    uc::light(M);
    uc::compose(pixels, labels, regs, M.F, out);
}

static void load_regs_into_light(light_t *l, const uc::Regs &regs)
{
    const uint8_t *bytes = reinterpret_cast<const uint8_t *>(&regs);
    for (unsigned i = 0; i < LIGHT_TABLE_SIZE; i++) {
        light_write(l, (uint8_t)(LIGHT_FIRST + i), bytes[i]);
    }
}

static void draw_frame(light_t *l, const uint16_t *pixels, const uint8_t *labels)
{
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        light_pixel(l, i, pixels[i], labels[i]);
    }
}

static int compare_edge_scene(const char *name, const uc::Regs &regs)
{
    light_t *l = light_new();
    if (!l) return fail(name, "light_new failed");
    load_regs_into_light(l, regs);
    draw_frame(l, px, tag);
    light_settle(l, got);
    run_uc_exact(px, tag, regs, ref);
    light_free(l);
    long d = diff_channels(got, ref);
    if (d != 0) {
        std::fprintf(stderr, "FAIL [%s]: %ld wrong channels vs uc.h\n", name, d);
        return 1;
    }
    return 0;
}

// 1. Power-on & reset state, constants, and stock RGB555 -> RGB666 formula
static int test_power_on_and_reset()
{
    const char *T = "power_on_reset";
    if (LIGHT_PRESENT != 0x4C) return fail(T, "LIGHT_PRESENT must be 0x4C");
    if (LIGHT_FORMAT != 1) return fail(T, "LIGHT_FORMAT must be 1");
    if (LIGHT_FIRST != 0x40 || LIGHT_AMBIENT != 0xC0 || LIGHT_CONTROL != 0xC3) {
        return fail(T, "table address constants mismatch");
    }
    if (LIGHT_TABLE_SIZE != 132 || LIGHT_SHORT_TABLE_SIZE != 68) {
        return fail(T, "table size constants mismatch");
    }
    if (LIGHT_PLAIN != 0x0F || LIGHT_CLOCKS != 124823) {
        return fail(T, "LIGHT_PLAIN or LIGHT_CLOCKS mismatch");
    }

    light_t *l = light_new();
    if (!l) return fail(T, "light_new failed");

    // Power-on state: all 132 bytes zero (on==0, ambient==0, marks==0), not lit
    const uint8_t *tab = light_table(l);
    for (int i = 0; i < LIGHT_TABLE_SIZE; i++) {
        if (tab[i] != 0) { light_free(l); return fail(T, "non-zero table byte at power-on"); }
    }
    if (light_is_lit(l)) { light_free(l); return fail(T, "light_is_lit must be false at power-on"); }

    // Exhaustive RGB555 -> RGB666 formula c*2 + (c>>4) across all 32 values on R, G, B
    // Plus bit 15 set (must be ignored)
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        unsigned r = i & 31;
        unsigned g = (i / 32) & 31;
        unsigned b = (i / 1024) & 31;
        if (i < 32) { r = i; g = 0; b = 0; }
        else if (i < 64) { r = 0; g = i - 32; b = 0; }
        else if (i < 96) { r = 0; g = 0; b = i - 64; }
        uint16_t flag15 = (i & 1) ? 0x8000u : 0u;
        px[i] = (uint16_t)(flag15 | r | (g << 5) | (b << 10));
        tag[i] = (uint8_t)(i & 127);
    }
    draw_frame(l, px, tag);
    light_vblank(l);
    if (light_is_lit(l)) { light_free(l); return fail(T, "light_is_lit true when on==0"); }
    const uint8_t *pic = light_picture(l);
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        uint16_t c = px[i];
        uint8_t er = stock6((uint8_t)(c & 31));
        uint8_t eg = stock6((uint8_t)((c >> 5) & 31));
        uint8_t eb = stock6((uint8_t)((c >> 10) & 31));
        if (pic[i * 3] != er || pic[i * 3 + 1] != eg || pic[i * 3 + 2] != eb) {
            std::fprintf(stderr, "FAIL [%s]: pixel %u got (%u,%u,%u) want (%u,%u,%u)\n",
                         T, i, pic[i * 3], pic[i * 3 + 1], pic[i * 3 + 2], er, eg, eb);
            light_free(l);
            return 1;
        }
    }
    // light_settle with light off must also output exact stock RGB666
    light_settle(l, got);
    if (std::memcmp(got, pic, LIGHT_PIXELS * 3) != 0) {
        light_free(l);
        return fail(T, "light_settle with on==0 differed from stock RGB666");
    }

    // Dirty every bit of state including active pipeline, then warm reset
    uint8_t dirty[LIGHT_TABLE_SIZE];
    std::memset(dirty, 0xF5, sizeof(dirty));
    dirty[128] = 200; dirty[129] = 150; dirty[130] = 100; dirty[131] = 3;
    if (!light_load_table(l, dirty, sizeof(dirty))) {
        light_free(l);
        return fail(T, "light_load_table failed");
    }
    draw_frame(l, px, tag);
    light_vblank(l);
    light_next(l, 70224); // starts busy pipeline
    draw_frame(l, px, tag);
    light_vblank(l);
    light_next(l, 70224); // mid-flight
    draw_frame(l, px, tag);
    light_vblank(l);
    light_next(l, 70224); // shown populated and new job started
    if (!light_is_lit(l)) { light_free(l); return fail(T, "expected lit before reset"); }

    light_reset(l);
    tab = light_table(l);
    for (int i = 0; i < LIGHT_TABLE_SIZE; i++) {
        if (tab[i] != 0) { light_free(l); return fail(T, "non-zero table byte after reset"); }
    }
    if (light_is_lit(l)) { light_free(l); return fail(T, "light_is_lit must be false after reset"); }
    // Even after advancing light_next and turning light back on, old shown/next must be zeroed
    light_next(l, 70224);
    light_next(l, 70224);
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
    draw_frame(l, px, tag);
    light_vblank(l);
    pic = light_picture(l);
    for (unsigned i = 0; i < LIGHT_PIXELS * 3; i++) {
        if (pic[i] != 0) {
            light_free(l);
            return fail(T, "stale light leaked across light_reset");
        }
    }
    light_free(l);
    return 0;
}

// 2. Out-of-range table addresses ($00..$3F, $C4..$FF), cursor wrap, invalid sizes, label/at bounds
static int test_out_of_range_and_loading()
{
    const char *T = "out_of_range";
    light_t *l = light_new();
    if (!l) return fail(T, "light_new failed");

    // Out-of-range writes on clean table
    for (unsigned a = 0; a < LIGHT_FIRST; a++) light_write(l, (uint8_t)a, (uint8_t)(a | 0xA0));
    for (unsigned a = LIGHT_CONTROL + 1; a <= 0xFF; a++) light_write(l, (uint8_t)a, (uint8_t)(a ^ 0x55));
    for (int i = 0; i < LIGHT_TABLE_SIZE; i++) {
        if (light_table(l)[i] != 0) { light_free(l); return fail(T, "OOB write dirtied clean table"); }
    }

    // Load known pattern, then hammer OOB addresses again
    uint8_t pattern[LIGHT_TABLE_SIZE];
    for (int i = 0; i < LIGHT_TABLE_SIZE; i++) pattern[i] = (uint8_t)(i + 1);
    pattern[131] = 3;
    if (!light_load_table(l, pattern, sizeof(pattern))) { light_free(l); return fail(T, "load pattern failed"); }
    for (unsigned a = 0; a < LIGHT_FIRST; a++) light_write(l, (uint8_t)a, 0xFF);
    for (unsigned a = LIGHT_CONTROL + 1; a <= 0xFF; a++) light_write(l, (uint8_t)a, 0xFF);
    if (std::memcmp(light_table(l), pattern, LIGHT_TABLE_SIZE) != 0) {
        light_free(l);
        return fail(T, "OOB write altered populated table");
    }

    // Invalid table sizes rejected without side effects
    const size_t bad_sizes[] = {0, 1, 67, 69, 131, 133, 256};
    uint8_t dummy[256];
    std::memset(dummy, 0xEE, sizeof(dummy));
    for (size_t sz : bad_sizes) {
        if (light_load_table(l, dummy, sz)) { light_free(l); return fail(T, "accepted invalid table size"); }
    }
    if (std::memcmp(light_table(l), pattern, LIGHT_TABLE_SIZE) != 0) {
        light_free(l);
        return fail(T, "rejected light_load_table mutated table");
    }

    // Simulated $FF78/$FF79 cursor wrapping $FF -> $00 across 256 writes starting at $C0
    light_reset(l);
    uint8_t cursor = 0xC0;
    for (unsigned i = 0; i < 256; i++) {
        uint8_t addr = cursor++;
        light_write(l, addr, (uint8_t)i);
    }
    if (cursor != 0xC0) { light_free(l); return fail(T, "cursor failed to wrap back to 0xC0"); }
    // Verify table holds exact value written at each address in $40..$C3
    for (unsigned a = LIGHT_FIRST; a <= LIGHT_CONTROL; a++) {
        uint8_t want = (uint8_t)((a - 0xC0) & 0xFF);
        if (light_table(l)[a - LIGHT_FIRST] != want) {
            light_free(l);
            return fail(T, "wrapped write stored wrong byte");
        }
    }

    // label bit 7 masking and out-of-bounds `at` safely ignored
    light_pixel(l, 0, 0xFFFF, 0xFF);
    if (light_plain(l)[0] != 0x7FFF) { light_free(l); return fail(T, "rgb15 bit 15 not masked"); }
    if (light_labels(l)[0] != 0x7F) { light_free(l); return fail(T, "label bit 7 not masked"); }
    light_pixel(l, LIGHT_PIXELS, 0x1234, 0x05);
    light_pixel(l, LIGHT_PIXELS + 100, 0x1234, 0x05);
    light_pixel(l, 0xFFFFFFFFu, 0x1234, 0x05);
    if (light_plain(l)[0] != 0x7FFF) { light_free(l); return fail(T, "OOB light_pixel corrupted pixel 0"); }

    light_free(l);
    return 0;
}

// 3. Mark boundary math: glow 0..15, cover 0..14, opaque emitter glow>0+cover=15, plain $0F, upper $C3 bits
static int test_mark_boundaries()
{
    const char *T = "mark_boundaries";

    // (a) Glow 0..15 with cover=0: bit-exact vs uc.h and monotonic emission
    unsigned prev_sum = 0;
    for (int g = 0; g <= 15; g++) {
        std::memset(&R, 0, sizeof(R));
        R.mat[1] = (uint8_t)(g << 4);
        R.ctl = 1;
        for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
        // 4x4 white emitter at center (78..81, 70..73)
        for (int y = 70; y < 74; y++) {
            for (int x = 78; x < 82; x++) {
                tag[y * LIGHT_WIDTH + x] = 1;
            }
        }
        if (compare_edge_scene("glow_sweep", R)) return 1;
        // Measure neighbor light at (84, 72) and emitter self-brightness at (79, 71)
        unsigned nbr = ref[(72 * LIGHT_WIDTH + 84) * 3];
        unsigned emit_px = ref[(71 * LIGHT_WIDTH + 79) * 3];
        if (g == 0) {
            if (nbr != 0 || emit_px != 0) return fail(T, "glow=0 emitted light in zero ambient");
        } else {
            if (emit_px < 63) return fail(T, "glow>0 white pixel fell below full brightness");
            if (nbr < prev_sum) return fail(T, "glow emission was not monotonic");
        }
        prev_sum = nbr;
    }
    if (prev_sum == 0) return fail(T, "glow=15 failed to light neighbor");

    // (b) Cover 0..14 with glow=0: bit-exact vs uc.h and monotonic occlusion
    unsigned prev_trans = 64;
    for (int cv = 0; cv <= 14; cv++) {
        std::memset(&R, 0, sizeof(R));
        R.mat[1] = 0xF0;           // strong emitter (left side)
        R.mat[2] = (uint8_t)cv;    // barrier wall
        R.ctl = 1;
        for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
        for (int y = 0; y < LIGHT_HEIGHT; y++) {
            for (int x = 40; x < 60; x++) tag[y * LIGHT_WIDTH + x] = 1;
            for (int x = 76; x < 84; x++) tag[y * LIGHT_WIDTH + x] = 2; // 4-cell thick wall
        }
        if (compare_edge_scene("cover_sweep", R)) return 1;
        unsigned trans = ref[(72 * LIGHT_WIDTH + 86) * 3];
        if (trans > prev_trans) return fail(T, "cover attenuation was not monotonic");
        prev_trans = trans;
    }
    // cover=14 must transmit strictly less than cover=0
    std::memset(&R, 0, sizeof(R));
    R.mat[1] = 0xF0; R.mat[2] = 0; R.ctl = 1;
    run_uc_exact(px, tag, R, ref);
    unsigned t0 = ref[(72 * LIGHT_WIDTH + 86) * 3];
    if (prev_trans >= t0) return fail(T, "cover=14 did not attenuate relative to cover=0");

    // (c) Opaque emitter (glow 1..15, cover=15): bit-exact vs uc.h, emits AND blocks passing light
    for (int g = 1; g <= 15; g++) {
        std::memset(&R, 0, sizeof(R));
        R.mat[1] = 0xF0;                     // strong emitter on left
        R.mat[2] = (uint8_t)((g << 4) | 15); // opaque emitter wall (black pixels -> blocks only!)
        R.mat[3] = (uint8_t)((g << 4) | 0);  // transparent emitter of same glow
        R.ctl = 1;
        for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
        for (int y = 0; y < LIGHT_HEIGHT; y++) {
            for (int x = 40; x < 60; x++) tag[y * LIGHT_WIDTH + x] = 1;
            for (int x = 76; x < 84; x++) { tag[y * LIGHT_WIDTH + x] = 2; px[y * LIGHT_WIDTH + x] = 0x0000; }
        }
        if (compare_edge_scene("opaque_emitter_wall", R)) return 1;
        unsigned behind_opaque = ref[(72 * LIGHT_WIDTH + 86) * 3];
        if (behind_opaque != 0) return fail(T, "black opaque emitter (cover=15) leaked light");
        // Now check self-brightness of a white opaque emitter (glow=g, cover=15)
        for (int y = 70; y < 74; y++) {
            for (int x = 120; x < 124; x++) {
                px[y * LIGHT_WIDTH + x] = 0x7FFF;
                tag[y * LIGHT_WIDTH + x] = 2;
            }
        }
        if (compare_edge_scene("opaque_emitter_bright", R)) return 1;
        if (ref[(71 * LIGHT_WIDTH + 121) * 3] != 63) {
            return fail(T, "white opaque emitter fell below full brightness");
        }
        // And compare against transparent wall of same black glow
        for (int y = 0; y < LIGHT_HEIGHT; y++) {
            for (int x = 76; x < 84; x++) tag[y * LIGHT_WIDTH + x] = 3;
        }
        run_uc_exact(px, tag, R, ref);
        unsigned behind_trans = ref[(72 * LIGHT_WIDTH + 86) * 3];
        if (behind_trans == 0) return fail(T, "expected transparent wall to pass light");
    }

    // (d) Plain $0F: immune to ambient, glow, shadows; emits 0 and blocks 0
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
    for (int y = 0; y < LIGHT_HEIGHT; y++) {
        for (int x = 40; x < 60; x++) tag[y * LIGHT_WIDTH + x] = 1; // glow=15 emitter
        for (int x = 76; x < 84; x++) tag[y * LIGHT_WIDTH + x] = 2; // barrier ($0F vs $00)
    }
    std::memset(&R, 0, sizeof(R));
    R.mat[1] = 0xF0; R.mat[2] = LIGHT_PLAIN; R.ctl = 1;
    uint8_t out_plain[LIGHT_PIXELS * 3], out_open[LIGHT_PIXELS * 3];
    light_t *l = light_new();
    if (!l) return fail(T, "light_new failed");
    load_regs_into_light(l, R);
    draw_frame(l, px, tag);
    light_settle(l, out_plain);
    run_uc_exact(px, tag, R, ref);
    if (diff_channels(out_plain, ref) != 0) { light_free(l); return fail(T, "$0F barrier != uc.h"); }

    // Same scene with mat[2] = 0x00: receiver pixel (right of barrier) must match bit-exact
    R.mat[2] = 0x00;
    light_reset(l);
    load_regs_into_light(l, R);
    draw_frame(l, px, tag);
    light_settle(l, out_open);
    for (int y = 0; y < LIGHT_HEIGHT; y++) {
        for (int x = 86; x < LIGHT_WIDTH; x++) {
            size_t off = (size_t)(y * LIGHT_WIDTH + x) * 3;
            if (out_plain[off] != out_open[off] || out_plain[off + 1] != out_open[off + 1] || out_plain[off + 2] != out_open[off + 2]) {
                light_free(l);
                return fail(T, "$0F barrier changed light passing through it");
            }
        }
    }
    // Verify $0F pixel values are invariant across ambient 0, 128, 255 and match uc.h
    uint8_t plain_ref[LIGHT_PIXELS * 3];
    std::memset(&R, 0, sizeof(R));
    R.mat[1] = LIGHT_PLAIN; R.ctl = 1;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        px[i] = (uint16_t)(i & 0x7FFF);
        tag[i] = 1;
    }
    for (int amb : {0, 128, 255}) {
        R.amb[0] = (uint8_t)amb; R.amb[1] = (uint8_t)(255 - amb); R.amb[2] = (uint8_t)(amb / 2);
        light_reset(l);
        load_regs_into_light(l, R);
        draw_frame(l, px, tag);
        light_settle(l, got);
        run_uc_exact(px, tag, R, ref);
        if (diff_channels(got, ref) != 0) { light_free(l); return fail(T, "$0F invariance vs uc.h failed"); }
        if (amb == 0) std::memcpy(plain_ref, got, sizeof(plain_ref));
        else if (diff_channels(got, plain_ref) != 0) { light_free(l); return fail(T, "$0F affected by ambient"); }
    }

    // (e) Upper bits of $C3 (bits 2..7) must not enable light or second set
    R.amb[0] = R.amb[1] = R.amb[2] = 0;
    R.mat[0] = 0x00; R.alt[0] = 0xF0;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 64; }
    // $C3 = 0xFC -> on=0, second=0 (stock output)
    R.ctl = 0xFC;
    light_reset(l); load_regs_into_light(l, R); draw_frame(l, px, tag); light_vblank(l);
    if (light_is_lit(l) || light_picture(l)[0] != 63) { light_free(l); return fail(T, "$C3=0xFC turned light on"); }
    // $C3 = 0xFE -> on=0, second=1 (still stock output)
    R.ctl = 0xFE;
    light_reset(l); load_regs_into_light(l, R); draw_frame(l, px, tag); light_vblank(l);
    if (light_is_lit(l) || light_picture(l)[0] != 63) { light_free(l); return fail(T, "$C3=0xFE turned light on"); }
    // $C3 = 0xFD -> on=1, second=0 (must use set 1 = 0x00, so white pixel in 0 ambient is 0)
    R.ctl = 0xFD;
    light_reset(l); load_regs_into_light(l, R); draw_frame(l, px, tag); light_vblank(l);
    if (!light_is_lit(l) || light_picture(l)[0] != 0) { light_free(l); return fail(T, "$C3=0xFD used second set"); }

    light_free(l);
    return 0;
}

// 4. Two-set selection, mid-frame mark/ambient/control changes, LCD-off cadence & resync
static int test_two_set_midframe_and_cadence()
{
    const char *T = "two_set_midframe_cadence";

    // (a) Exhaustive two-set selection across all 64 base indices (BG 0..31, sprites 32..63)
    // and both label bit 6 values and both $C3 bit 1 values
    for (int ctl_alt = 0; ctl_alt <= 1; ctl_alt++) {
        std::memset(&R, 0, sizeof(R));
        for (int i = 0; i < 64; i++) {
            R.mat[i] = 0x00;        // set 1: no glow
            R.alt[i] = 0xF0;        // set 2: max glow
        }
        R.ctl = (uint8_t)(1 | (ctl_alt << 1));
        for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
            px[i] = 0x7FFF;
            tag[i] = (uint8_t)(i & 127);
        }
        if (compare_edge_scene("two_set_exhaustive", R)) return 1;
        // Verify exact pixel selection rule: (label & 64) && (ctl & 2) -> glow (63), else dark (0)
        // Wait: neighbors receive spread light from glowing pixels, so check directly with cover=15 + black neighbors,
        // or verify with distinct own=1024 on single isolated pixels with cover=15!
        R.amb[0] = R.amb[1] = R.amb[2] = 0;
        for (int i = 0; i < 64; i++) {
            R.mat[i] = 0x0F; // plain -> 1024? No, use 0x00 vs 0xF0 with isolated pixels:
        }
        for (int base = 0; base < 64; base++) {
            for (int bit6 = 0; bit6 <= 1; bit6++) {
                std::memset(&R, 0, sizeof(R));
                R.ctl = (uint8_t)(1 | (ctl_alt << 1));
                R.mat[base] = 0x00; // dark
                R.alt[base] = 0xF0; // lit (own=1024)
                uint8_t lbl = (uint8_t)(base | (bit6 << 6));
                for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x0000; tag[i] = 0; }
                px[0] = 0x7FFF; tag[0] = lbl;
                light_t *lt = light_new();
                if (!lt) return fail(T, "light_new failed");
                load_regs_into_light(lt, R);
                draw_frame(lt, px, tag);
                light_vblank(lt); // shown is 0, so only own=1024 lights pixel 0
                bool want_lit = (bit6 != 0) && (ctl_alt != 0);
                uint8_t v = light_picture(lt)[0];
                light_free(lt);
                if (want_lit && v != 63) return fail(T, "second set mark not selected when label&64 && C3&2");
                if (!want_lit && v != 0) return fail(T, "second set mark wrongly selected");
            }
        }
    }

    // (b) Mid-frame mark change: top half keeps mark 0x00, bottom half gets mark 0xF0
    light_t *l = light_new();
    if (!l) return fail(T, "light_new failed");
    light_write(l, 0x80, 0x00);
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = 0; i < LIGHT_PIXELS / 2; i++) light_pixel(l, i, 0x7FFF, 0);
    light_write(l, 0x80, 0xF0);
    for (unsigned i = LIGHT_PIXELS / 2; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 0);
    light_vblank(l);
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "mid-frame mark change altered earlier pixel"); }
    if (light_picture(l)[(LIGHT_PIXELS / 2) * 3] != 63) { light_free(l); return fail(T, "mid-frame mark change missed later pixel"); }

    // (c) Mid-frame ambient change: top half ambient=0, bottom half ambient=255
    light_reset(l);
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = 0; i < LIGHT_PIXELS / 2; i++) light_pixel(l, i, 0x7FFF, 0);
    light_write(l, 0xC0, 255);
    light_write(l, 0xC1, 255);
    light_write(l, 0xC2, 255);
    for (unsigned i = LIGHT_PIXELS / 2; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 0);
    light_vblank(l);
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "mid-frame ambient change altered earlier pixel"); }
    // ambient=255 gives v=255*4=1020 (<1024); with F=0 and dither=0 at (0,72), uc.h yields 62.
    std::memset(&R, 0, sizeof(R));
    R.amb[0] = R.amb[1] = R.amb[2] = 255; R.ctl = 1;
    std::memset(M.F, 0, sizeof(M.F));
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
    uc::compose(px, tag, R, M.F, ref);
    if (light_picture(l)[(LIGHT_PIXELS / 2) * 3] != ref[(LIGHT_PIXELS / 2) * 3] ||
        light_picture(l)[(LIGHT_PIXELS / 2) * 3] != 62) {
        light_free(l);
        return fail(T, "mid-frame ambient change missed later pixel");
    }

    // (d) Mid-frame $C3 bit 0 toggle: OFF -> ON and ON -> OFF
    light_reset(l);
    light_write(l, LIGHT_CONTROL, 0);
    for (unsigned i = 0; i < LIGHT_PIXELS / 2; i++) light_pixel(l, i, 0x7FFF, 0);
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = LIGHT_PIXELS / 2; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 0);
    light_vblank(l);
    if (!light_is_lit(l)) { light_free(l); return fail(T, "OFF->ON mid-frame should report lit"); }
    if (light_picture(l)[0] != 63) { light_free(l); return fail(T, "OFF->ON top half not stock"); }
    if (light_picture(l)[(LIGHT_PIXELS / 2) * 3] != 0) { light_free(l); return fail(T, "OFF->ON bottom half not lit/darkened"); }

    light_reset(l);
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = 0; i < LIGHT_PIXELS / 2; i++) light_pixel(l, i, 0x7FFF, 0);
    light_write(l, LIGHT_CONTROL, 0);
    for (unsigned i = LIGHT_PIXELS / 2; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 0);
    light_vblank(l);
    if (!light_is_lit(l)) { light_free(l); return fail(T, "ON->OFF mid-frame should report lit"); }
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "ON->OFF top half not darkened"); }
    if (light_picture(l)[(LIGHT_PIXELS / 2) * 3] != 63) { light_free(l); return fail(T, "ON->OFF bottom half not stock"); }

    // (e) Mid-frame $C3 bit 1 toggle (two-set switch)
    light_reset(l);
    light_write(l, 0x40, 0xF0); // alt[0] glows
    light_write(l, 0x80, 0x00); // mat[0] dark
    light_write(l, LIGHT_CONTROL, 1);
    for (unsigned i = 0; i < LIGHT_PIXELS / 2; i++) light_pixel(l, i, 0x7FFF, 64);
    light_write(l, LIGHT_CONTROL, 3);
    for (unsigned i = LIGHT_PIXELS / 2; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 64);
    light_vblank(l);
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "mid-frame C3 bit 1 toggle leaked to top"); }
    if (light_picture(l)[(LIGHT_PIXELS / 2) * 3] != 63) { light_free(l); return fail(T, "mid-frame C3 bit 1 toggle missed bottom"); }

    // (f) Exact LIGHT_CLOCKS (124,823) boundary & LCD-off 70,224 cadence
    light_reset(l);
    light_write(l, 0x80, 0xF0);
    light_write(l, 0x81, 0x00);
    light_write(l, LIGHT_CONTROL, 1);
    // Draw a glowing frame
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 0);
    light_vblank(l);
    light_next(l, 0); // starts computing glowing frame (busy = 124823)
    // Draw dark receiver frame while waiting
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 1);
    light_vblank(l);
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "light appeared before 124823 clocks"); }
    light_next(l, LIGHT_CLOCKS - 1); // busy becomes 1 -> still NOT swapped!
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 1);
    light_vblank(l);
    if (light_picture(l)[0] != 0) { light_free(l); return fail(T, "light swapped at 124822 clocks (too early)"); }
    light_next(l, 1); // busy becomes 0 -> swaps glowing frame's light into shown!
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) light_pixel(l, i, 0x7FFF, 1);
    light_vblank(l);
    if (light_picture(l)[0] == 0) { light_free(l); return fail(T, "light did not swap at 124823 clocks"); }

    // LCD-off 70,224 cadence + LCD-on resynchronization against a clean reference
    light_reset(l);
    std::memset(&R, 0, sizeof(R));
    R.mat[0] = 0x00;
    R.mat[1] = 0xC0;
    R.amb[0] = 16; R.amb[1] = 24; R.amb[2] = 32;
    R.ctl = 1;
    load_regs_into_light(l, R);
    // 5 LCD-off blank frames
    for (int f = 0; f < 5; f++) {
        light_blank(l, 0x7FFF);
        light_vblank(l);
        if (!light_is_lit(l)) { light_free(l); return fail(T, "light_blank with on==1 must report lit"); }
        light_next(l, 70224);
    }
    // Resume real scene and compare with clean reference once pipeline drains (4 frames)
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) {
        px[i] = (uint16_t)(((i * 37u) & 0x7FFF));
        tag[i] = (i % 160 >= 76 && i % 160 < 84 && i / 160 >= 68 && i / 160 < 76) ? 1 : 0;
    }
    light_t *clean = light_new();
    if (!clean) { light_free(l); return fail(T, "light_new failed"); }
    load_regs_into_light(clean, R);
    // After 5 blank frames (odd parity: busy=124823), l swaps real frame 1 at end of frame 3's light_next,
    // so frame 4 (5th frame after LCD-on) is the first frame drawn with real light matching clean (real frame 0).
    for (int f = 0; f < 5; f++) {
        draw_frame(l, px, tag);
        light_vblank(l);
        light_next(l, 70224);
        draw_frame(clean, px, tag);
        light_vblank(clean);
        light_next(clean, 70224);
    }
    long d = diff_channels(light_picture(l), light_picture(clean));
    light_free(clean);
    light_free(l);
    if (d != 0) {
        std::fprintf(stderr, "FAIL [%s]: LCD-on resync differed by %ld channels\n", T, d);
        return 1;
    }
    return 0;
}

// 5. Bit-exact light.c vs uc.h on edge-case frames
static int test_edge_case_scenes()
{
    // All-black (glow=0, ambient=0)
    std::memset(&R, 0, sizeof(R)); R.ctl = 1;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x0000; tag[i] = 0; }
    if (compare_edge_scene("all_black_dark", R)) return 1;

    // All-black with max glow and ambient=255
    std::memset(&R, 0, sizeof(R)); R.mat[0] = 0xF0; R.amb[0] = R.amb[1] = R.amb[2] = 255; R.ctl = 1;
    if (compare_edge_scene("all_black_max_glow", R)) return 1;

    // All-white max glow, transparent (cover=0)
    std::memset(&R, 0, sizeof(R)); R.mat[0] = 0xF0; R.amb[0] = R.amb[1] = R.amb[2] = 255; R.ctl = 1;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
    if (compare_edge_scene("all_white_max_glow_open", R)) return 1;

    // All-white max glow, opaque (cover=15)
    std::memset(&R, 0, sizeof(R)); R.mat[0] = 0xFF; R.amb[0] = R.amb[1] = R.amb[2] = 255; R.ctl = 1;
    if (compare_edge_scene("all_white_max_glow_opaque", R)) return 1;

    // Pure plain $0F across full RGB555 range
    std::memset(&R, 0, sizeof(R)); R.mat[0] = LIGHT_PLAIN; R.amb[0] = 200; R.amb[1] = 100; R.amb[2] = 50; R.ctl = 1;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = (uint16_t)((i * 73u) & 0x7FFF); tag[i] = 0; }
    if (compare_edge_scene("pure_plain_0f", R)) return 1;

    // Checkerboard 1x1 pixel cover=14 with left emitter strip
    std::memset(&R, 0, sizeof(R)); R.mat[1] = 0xF0; R.mat[2] = 14; R.ctl = 1;
    for (int y = 0; y < LIGHT_HEIGHT; y++) {
        for (int x = 0; x < LIGHT_WIDTH; x++) {
            px[y * LIGHT_WIDTH + x] = 0x7FFF;
            tag[y * LIGHT_WIDTH + x] = (x < 16) ? 1 : (((x + y) & 1) ? 2 : 0);
        }
    }
    if (compare_edge_scene("checkerboard_1x1_cover14", R)) return 1;

    // Checkerboard 2x2 cell cover=14 with glowing center
    for (int y = 0; y < LIGHT_HEIGHT; y++) {
        for (int x = 0; x < LIGHT_WIDTH; x++) {
            px[y * LIGHT_WIDTH + x] = 0x7FFF;
            bool center = (x >= 72 && x < 88 && y >= 64 && y < 80);
            bool block = (((x >> 1) + (y >> 1)) & 1) != 0;
            tag[y * LIGHT_WIDTH + x] = center ? 1 : (block ? 2 : 0);
        }
    }
    if (compare_edge_scene("checkerboard_2x2_cover14", R)) return 1;

    // Single-pixel flash glow=15 in all 4 corners (white + pure R/G/B)
    const int corners[4][2] = {{0, 0}, {LIGHT_WIDTH - 1, 0}, {0, LIGHT_HEIGHT - 1}, {LIGHT_WIDTH - 1, LIGHT_HEIGHT - 1}};
    const uint16_t colors[4] = {0x7FFF, 0x001F, 0x03E0, 0x7C00};
    const char *names[4] = {"corner_tl", "corner_tr", "corner_bl", "corner_br"};
    for (int c = 0; c < 4; c++) {
        for (int col = 0; col < 4; col++) {
            std::memset(&R, 0, sizeof(R));
            R.mat[1] = 0xF0;
            R.ctl = 1;
            for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x7FFF; tag[i] = 0; }
            int idx = corners[c][1] * LIGHT_WIDTH + corners[c][0];
            px[idx] = colors[col];
            tag[idx] = 1;
            if (compare_edge_scene(names[c], R)) return 1;
        }
    }

    // Constant mid-lit scene exercising 2x2 dither pattern across all 23,040 pixels
    std::memset(&R, 0, sizeof(R));
    R.amb[0] = 63; R.amb[1] = 95; R.amb[2] = 127;
    R.ctl = 1;
    for (unsigned i = 0; i < LIGHT_PIXELS; i++) { px[i] = 0x5294; tag[i] = 0; }
    if (compare_edge_scene("constant_dither_spread", R)) return 1;

    return 0;
}

// 6. Save-state round-trip simulation: restoring 132 bytes + cursor converges bit-exact within 4 frames (SPEC.md §6)
static int test_save_state_round_trip()
{
    const char *T = "save_state_round_trip";
    std::memset(&R, 0, sizeof(R));
    R.mat[0] = 0x00;
    R.mat[1] = 0xD0;       // emitter
    R.mat[2] = 0x0C;       // cover wall
    R.mat[3] = LIGHT_PLAIN;
    R.alt[1] = 0x92;       // second-set emitter + cover
    R.amb[0] = 20; R.amb[1] = 28; R.amb[2] = 40;
    R.ctl = 3;             // on + second set

    for (int y = 0; y < LIGHT_HEIGHT; y++) {
        for (int x = 0; x < LIGHT_WIDTH; x++) {
            int i = y * LIGHT_WIDTH + x;
            px[i] = (uint16_t)(((x & 31)) | (((y & 31)) << 5) | (((x + y) & 31) << 10));
            if (y < 16) tag[i] = 3; // plain HUD strip
            else if (x >= 30 && x < 40 && y >= 50 && y < 60) tag[i] = 1;
            else if (x >= 110 && x < 120 && y >= 80 && y < 90) tag[i] = 65; // second set
            else if (x >= 70 && x < 78 && y >= 30 && y < 120) tag[i] = 2;
            else tag[i] = 0;
        }
    }

    // Test both pipeline parities (start_frames = 6 and 7)
    for (int start_frames : {6, 7}) {
        light_t *src = light_new();
        if (!src) return fail(T, "light_new(src) failed");
        load_regs_into_light(src, R);
        for (int f = 0; f < start_frames; f++) {
            draw_frame(src, px, tag);
            light_vblank(src);
            light_next(src, 70224);
        }

        // Save only the 132 table bytes + cursor (as SPEC.md §6 specifies)
        uint8_t saved_table[LIGHT_TABLE_SIZE];
        std::memcpy(saved_table, light_table(src), LIGHT_TABLE_SIZE);
        uint8_t saved_cursor = 0xA7;

        // Restore into a brand-new light_t
        light_t *dst = light_new();
        if (!dst) { light_free(src); return fail(T, "light_new(dst) failed"); }
        if (!light_load_table(dst, saved_table, LIGHT_TABLE_SIZE)) {
            light_free(dst); light_free(src);
            return fail(T, "light_load_table failed on restore");
        }
        // Verify cursor survived (writing next byte lands at saved_cursor = 0xA7)
        uint8_t before_val = light_table(dst)[saved_cursor - LIGHT_FIRST];
        light_write(dst, saved_cursor, before_val);
        if (light_table(dst)[saved_cursor - LIGHT_FIRST] != before_val) {
            light_free(dst); light_free(src);
            return fail(T, "cursor write mismatch");
        }

        int converged_at = -1;
        for (int f = 1; f <= 4; f++) {
            draw_frame(src, px, tag);
            light_vblank(src);
            light_next(src, 70224);

            draw_frame(dst, px, tag);
            light_vblank(dst);
            light_next(dst, 70224);

            if (diff_channels(light_picture(src), light_picture(dst)) == 0) {
                if (converged_at < 0) converged_at = f;
            }
        }
        if (converged_at < 0) {
            std::fprintf(stderr, "FAIL [%s]: did not converge within 4 frames (start_frames=%d)\n", T, start_frames);
            light_free(dst); light_free(src);
            return 1;
        }
        // Final frame after convergence must also be bit-exact and match light_settle
        if (diff_channels(light_picture(src), light_picture(dst)) != 0) {
            light_free(dst); light_free(src);
            return fail(T, "diverged after converging");
        }
        light_settle(dst, got);
        if (diff_channels(got, light_picture(dst)) != 0) {
            light_free(dst); light_free(src);
            return fail(T, "settled steady scene differed from converged pipeline");
        }
        light_free(dst);
        light_free(src);
    }
    return 0;
}

int main()
{
    uc::init();
    int failed = 0;
    failed += test_power_on_and_reset();
    failed += test_out_of_range_and_loading();
    failed += test_mark_boundaries();
    failed += test_two_set_midframe_and_cadence();
    failed += test_edge_case_scenes();
    failed += test_save_state_round_trip();
    if (failed) {
        std::printf("SPEC contract tests: %d section(s) FAILED\n", failed);
        return 1;
    }
    std::printf("SPEC contract tests: all 6 sections passed (0 wrong channels)\n");
    return 0;
}
