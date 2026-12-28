// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Films a cartridge in SameBoy with the light part added (../emulator/sameboy-1.0.5-light.patch).
#include "Core/gb.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint32_t screen[160 * 144];
static bool done;

static uint32_t encode(GB_gameboy_t *gb, uint8_t r, uint8_t g, uint8_t b) { return r | g << 8 | b << 16; }
static void picture_done(GB_gameboy_t *gb, GB_vblank_type_t type) { done = true; }
static void quiet(GB_gameboy_t *gb, const char *text, GB_log_attributes_t attributes) {}

// keys: "from-to:mask,from-to:mask", pictures in decimal and the mask in hex (SameBoy's GB_key_mask_t)
static unsigned keys_at(const char *keys, int picture)
{
    unsigned held = 0, mask;
    int from, to;
    for (const char *p = keys; p && *p; p = strchr(p, ','), p = p ? p + 1 : p) {
        if (sscanf(p, "%d-%d:%x", &from, &to, &mask) == 3 && picture >= from && picture < to) held = mask;
    }
    return held;
}

int main(int argc, char **argv)
{
    if (argc < 5) {
        fprintf(stderr, "usage: run game.gbc cgb_boot.bin light(0 or 1) pictures [skip] [keys]\n"
                        "  writes raw rgb24, 160x144, 60 a second\n"
                        "  TABLE=file    a light table for a game that brings none (68 or 132 bytes)\n"
                        "  DUMP=file     what the light part is given: colors, labels, table. EVERY=n keeps one picture in n\n");
        return 2;
    }
    bool light = atoi(argv[3]);
    int pictures = atoi(argv[4]), skip = argc > 5 ? atoi(argv[5]) : 0;
    const char *keys = argc > 6 ? argv[6] : NULL;

    GB_gameboy_t *gb = GB_init(GB_alloc(), GB_MODEL_CGB_E);
    GB_set_log_callback(gb, quiet);
    GB_set_pixels_output(gb, screen);
    GB_set_rgb_encode_callback(gb, encode);
    GB_set_color_correction_mode(gb, GB_COLOR_CORRECTION_DISABLED);
    GB_set_vblank_callback(gb, picture_done);
    GB_set_turbo_mode(gb, true, true);
    if (GB_load_boot_rom(gb, argv[2])) return 1;
    GB_random_seed(1); // the same leftovers in memory every time, so every film can be repeated
    if (GB_load_rom(gb, argv[1])) return 1;
    GB_reset(gb);
    GB_set_light_enabled(gb, light);

    if (light && getenv("TABLE")) {
        uint8_t table[133];
        FILE *f = fopen(getenv("TABLE"), "rb");
        size_t size = f ? fread(table, 1, sizeof(table), f) : 0;
        if (f) fclose(f);
        if (!GB_set_light_table(gb, table, size)) {
            fprintf(stderr, "a light table is 68 or 132 bytes\n");
            return 1;
        }
    }
    const char *dump_path = light ? getenv("DUMP") : NULL;
    FILE *dump = NULL;
    if (dump_path && *dump_path) {
        dump = fopen(dump_path, "wb");
        if (!dump) {
            perror(dump_path);
            GB_free(gb);
            return 1;
        }
    }
    int every = getenv("EVERY") ? atoi(getenv("EVERY")) : 1;
    if (every <= 0) {
        fprintf(stderr, "EVERY must be >= 1\n");
        if (dump) fclose(dump);
        GB_free(gb);
        return 1;
    }

    for (int n = 0; n < pictures; n++) {
        GB_set_key_mask(gb, keys_at(keys, n));
        for (done = false; !done;) GB_run(gb);
        if (dump && n % every == 0) {
            const light_t *l = GB_get_light(gb);
            fwrite(light_plain(l), 2, LIGHT_PIXELS, dump);
            fwrite(light_labels(l), 1, LIGHT_PIXELS, dump);
            fwrite(light_table(l), 1, LIGHT_TABLE_SIZE, dump);
        }
        if (n < skip) continue;
        for (int i = 0; i < 160 * 144; i++) fwrite(&screen[i], 1, 3, stdout);
    }
    if (dump) fclose(dump);
    GB_free(gb);
    return 0;
}
