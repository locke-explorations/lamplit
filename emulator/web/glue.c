/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* What a web page or a tool calls: SameBoy with the light part, one picture at a time. Built as lightcore.js. */
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>
#include "Core/gb.h"
#include "cgb_boot.h"

#define KEEP __attribute__((used, visibility("default")))
#define SOUND 8192

typedef struct {
    GB_gameboy_t *gb;
    uint32_t screen[160 * 144];
    float sound[SOUND * 2];
    unsigned sounds, type;
    bool done;
} machine_t;

static uint32_t encode(GB_gameboy_t *gb, uint8_t r, uint8_t g, uint8_t b) { return 0xFF000000u | b << 16 | g << 8 | r; }
static void quiet(GB_gameboy_t *gb, const char *text, GB_log_attributes_t attributes) {}
static void picture_done(GB_gameboy_t *gb, GB_vblank_type_t type)
{
    machine_t *m = GB_get_user_data(gb);
    m->done = true;
    m->type = type;
}
static void sample(GB_gameboy_t *gb, GB_sample_t *s)
{
    machine_t *m = GB_get_user_data(gb);
    if (m->sounds == SOUND) return;
    m->sound[m->sounds * 2] = s->left / 32768.0f;
    m->sound[m->sounds * 2 + 1] = s->right / 32768.0f;
    m->sounds++;
}

KEEP machine_t *lc_new(bool light, unsigned sample_rate)
{
    machine_t *m = calloc(1, sizeof(*m));
    if (!m) return NULL;
    GB_gameboy_t *gb = GB_alloc();
    if (!gb) {
        free(m);
        return NULL;
    }
    m->gb = GB_init(gb, GB_MODEL_CGB_E);
    if (!m->gb) {
        free(gb);
        free(m);
        return NULL;
    }
    GB_set_user_data(m->gb, m);
    GB_set_log_callback(m->gb, quiet);
    GB_set_pixels_output(m->gb, m->screen);
    GB_set_rgb_encode_callback(m->gb, encode);
    GB_set_color_correction_mode(m->gb, GB_COLOR_CORRECTION_DISABLED);
    GB_set_vblank_callback(m->gb, picture_done);
    GB_apu_set_sample_callback(m->gb, sample);
    GB_set_sample_rate(m->gb, sample_rate);
    GB_set_highpass_filter_mode(m->gb, GB_HIGHPASS_ACCURATE);
    GB_set_rtc_mode(m->gb, GB_RTC_MODE_SYNC_TO_HOST);
    GB_set_turbo_mode(m->gb, true, true); /* the page keeps the time */
    GB_load_boot_rom_from_buffer(m->gb, cgb_boot, sizeof(cgb_boot));
    GB_set_light_enabled(m->gb, light);
    return m;
}
KEEP void lc_free(machine_t *m)
{
    if (!m) return;
    if (m->gb) {
        GB_free(m->gb);
        free(m->gb);
    }
    free(m);
}
KEEP void lc_load(machine_t *m, const uint8_t *rom, size_t size)
{
    if (!m || !rom) return;
    GB_load_rom_from_buffer(m->gb, rom, size);
    GB_reset(m->gb);
}
KEEP void lc_reset(machine_t *m) { if (m) GB_reset(m->gb); }
KEEP void lc_keys(machine_t *m, unsigned mask) { if (m) GB_set_key_mask(m->gb, mask); }
KEEP unsigned lc_frame(machine_t *m)
{
    if (!m) return 0;
    m->done = false;
    while (!m->done) GB_run(m->gb);
    return m->type;
}
KEEP uint32_t *lc_screen(machine_t *m) { return m? m->screen : NULL; }
KEEP float *lc_sound(machine_t *m) { return m? m->sound : NULL; }
KEEP unsigned lc_sounds(machine_t *m) { if (!m) return 0; unsigned n = m->sounds; m->sounds = 0; return n; }
KEEP void lc_color_mode(machine_t *m, unsigned mode) { if (m) GB_set_color_correction_mode(m->gb, mode); }

/* the light */
KEEP bool lc_is_lit(machine_t *m) { return m && GB_is_light_enabled(m->gb) && light_is_lit(GB_get_light(m->gb)); }
KEEP const uint16_t *lc_pixels(machine_t *m) { const light_t *l = m? GB_get_light(m->gb) : NULL; return l? light_plain(l) : NULL; }
KEEP const uint8_t *lc_labels(machine_t *m) { const light_t *l = m? GB_get_light(m->gb) : NULL; return l? light_labels(l) : NULL; }
KEEP const uint8_t *lc_picture(machine_t *m) { const light_t *l = m? GB_get_light(m->gb) : NULL; return l? light_picture(l) : NULL; }
KEEP const uint8_t *lc_table(machine_t *m) { const light_t *l = m? GB_get_light(m->gb) : NULL; return l? light_table(l) : NULL; }
KEEP bool lc_set_table(machine_t *m, const uint8_t *table, size_t size) { return m && GB_set_light_table(m->gb, table, size); }
static const uint32_t *settle(const light_t *l)
{
    if (!l) return NULL;
    static uint8_t six[160 * 144 * 3];
    static uint32_t out[160 * 144];
    light_settle(l, six);
    for (unsigned i = 0; i < 160 * 144; i++) {
        uint8_t *p = six + i * 3;
        out[i] = encode(NULL, p[0] << 2 | p[0] >> 4, p[1] << 2 | p[1] >> 4, p[2] << 2 | p[2] >> 4);
    }
    return out;
}
KEEP const uint32_t *lc_settle(machine_t *m) { const light_t *l = m? GB_get_light(m->gb) : NULL; return l? settle(l) : NULL; }
/* the light alone, no console */
KEEP const uint32_t *lc_render(const uint16_t *colors, const uint8_t *labels, const uint8_t *table, size_t size)
{
    if (!colors || !labels || !table) return NULL;
    if (size != LIGHT_TABLE_SIZE && size != LIGHT_SHORT_TABLE_SIZE) return NULL;
    static light_t *l;
    if (!l) {
        l = light_new();
        if (!l) return NULL;
    }
    light_reset(l);
    if (!light_load_table(l, table, size)) return NULL;
    for (unsigned i = 0; i < 160 * 144; i++) light_pixel(l, i, colors[i], labels[i]);
    return settle(l);
}
/* Two consoles given the same number before load() start from the same memory */
KEEP void lc_seed(unsigned seed) { GB_random_seed(seed); }

/* memory, saves */
KEEP const uint8_t *lc_memory(machine_t *m, unsigned what, size_t *size)
{
    static const GB_direct_access_t kinds[] = {GB_DIRECT_ACCESS_VRAM, GB_DIRECT_ACCESS_IO, GB_DIRECT_ACCESS_OAM, GB_DIRECT_ACCESS_BGP, GB_DIRECT_ACCESS_OBP, GB_DIRECT_ACCESS_ROM};
    if (!m || what >= sizeof(kinds) / sizeof(kinds[0])) {
        if (size) *size = 0;
        return NULL;
    }
    return GB_get_direct_access(m->gb, kinds[what], size, NULL);
}
KEEP size_t lc_state_size(machine_t *m) { return m? GB_get_save_state_size(m->gb) : 0; }
KEEP void lc_save_state(machine_t *m, uint8_t *to) { if (m && to) GB_save_state_to_buffer(m->gb, to); }
KEEP int lc_load_state(machine_t *m, const uint8_t *from, size_t size) { return (m && from)? GB_load_state_from_buffer(m->gb, from, size) : -1; }
KEEP int lc_battery_size(machine_t *m) { return m? GB_save_battery_size(m->gb) : 0; }
KEEP void lc_save_battery(machine_t *m, uint8_t *to, size_t size) { if (m && to) GB_save_battery_to_buffer(m->gb, to, size); }
KEEP void lc_load_battery(machine_t *m, const uint8_t *from, size_t size) { if (m && from) GB_load_battery_from_buffer(m->gb, from, size); }
