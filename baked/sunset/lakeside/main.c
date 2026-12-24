// SPDX-License-Identifier: GPL-3.0-only
// The lakeside walk: a sunset for the light part in 16 KB, made to sit inside the Chromatic's chip.
// The picture is drawn without any light in it. Trees and trunks only say how much light they stop.
// Only ROM 0x0000-0x1FFF and 0x4000-0x5FFF may be used, and work memory banks 0 to 3.
// Nobody has to touch it: day and night go by on their own, without an end. Left/right: walk. Up/down: the hour.
// A: stop, start walking. B: time-lapse while held. Select: light off, on. Start: not used.
// WAIT refreshes after the last button the day goes on by itself, the way it was last pushed.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <gb/gbdecompress.h>
#include <stdint.h>
#include <string.h>
#include "light.h"
#include "data.h"
#include "sound.h"

#define HORIZON 79
#define SHORE 112
#ifdef MIRROR_SKY
#define LAKE_END SHORE                             // the lake gets the light of the sky above it
#else
#define LAKE_END (HORIZON + 1)
#endif
#define EVENTS 44                                  // where the light or the scroll changes: every 4 lines, on the lake every 2
static uint8_t __at(0xC700) event[EVENTS * 5];     // scroll, line of the next event, light red green blue
static uint8_t __at(0xC600) sun_tiles[256];
static uint8_t __at(0xC500) mirror_tiles[256];
static uint8_t __at(0xC800) sky[512];              // for every second hour: height, color, glow of the sun or moon
static uint8_t __at(0xCA00) air[153];              // for every 16th hour: light at the top, at the horizon, at your feet
static uint8_t __at(0xCA99) nearness[36];
static uint8_t __at(0xCABD) discs[256];            // the sun, the moon
#define event_at (*(volatile uint8_t *)0xFFF0)

#define DAY 5376                                   // refreshes for one day and night: 90 seconds, 48 bars of the music
#define WAIT 180
uint8_t hour, clock;
int8_t hour_step = 1;                              // 1: toward the night, -1: toward the morning
static uint8_t keys, pressed, waiting, lit = 1, water, band, moved, walk = 1;
static uint16_t hour_clock;
static uint8_t geese_x = 176, star;                // geese cross the golden sky, a shooting star the night: both twice a day
static uint16_t lake_x, ground_x[8], trunk_x = 40 << 8; // trunk_x: the trunk close by stands at trunk_x + 48 on the screen
static uint8_t trunk_kind;
static uint8_t *o;
static const int8_t WAVE[16] = {0, 0, 1, 1, 1, 1, 1, 0, 0, 0, -1, -1, -1, -1, -1, 0};
static const int8_t SWAY[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
static const uint8_t FLIES[] = {20, 108, 52, 122, 84, 104, 112, 127, 140, 111, 34, 134, 100, 137, 150, 130};
static const uint8_t STARS[] = {14, 30, 36, 38, 62, 27, 88, 33, 108, 42, 131, 28, 149, 36, 74, 45};

void next_event(void) __interrupt __naked { // the scroll first: it has to be there before the line is drawn
    __asm
    push af
    push hl
    ldh a, (0xF0)
    ld l, a
    ld h, #0xC7
    ld a, (hl+)
    ldh (0x43), a
    ld a, (hl+)
    ldh (0x45), a
    ld a, #0xC0
    ldh (0x78), a
    ld a, (hl+)
    ldh (0x79), a
    ld a, (hl+)
    ldh (0x79), a
    ld a, (hl+)
    ldh (0x79), a
    ld a, l
    cp a, #220
    jr nz, 1$
    xor a, a
1$:
    ldh (0xF0), a
    pop hl
    pop af
    reti
    __endasm;
}
ISR_VECTOR(VECTOR_STAT, next_event)

static uint8_t blend(uint8_t v, uint8_t w, uint8_t f) { // f = 0: v, 255: almost w
    return w >= v ? v + (uint8_t)((uint16_t)((uint8_t)(w - v) * f) >> 8) : v - (uint8_t)((uint16_t)((uint8_t)(v - w) * f) >> 8);
}
static void mix_air(void) { // two events of the 44 in every refresh
    static uint8_t now[9], left;
    const uint8_t *a; uint8_t i, f, line, *d;
    if (!band) { a = air + (hour >> 4) * 9; f = hour << 4; for (i = 0; i != 9; i++) now[i] = blend(a[i], a[i + 9], f); }
    for (left = 0; left != 4; left++) {
        line = band < 20 ? band << 2 : band < 36 ? (band << 1) + 40 : (band << 2) - 32; f = nearness[line >> 2];
        d = event + (uint8_t)(band * 5) + 2; a = line < LAKE_END ? now : now + 6;
        for (i = 0; i != 3; i++) *d++ = blend(a[i], now[3 + i], f);
        if (++band == EVENTS) { band = 0; return; }
    }
}
static void scroll(void) {
    uint8_t *e = event, i, y = clock >> 2, s = lake_x >> 8;
    for (i = 6; i; i--) { *e = 176 - (trunk_x >> 8); e += 5; }   // the crowns over your head move with the trunk
    for (i = 14; i; i--) { *e = s; e += 5; }
    for (i = 0; i != 16; i++) { *e = s; e += 5; }
    for (i = 0; i != 8; i++) { *e = ground_x[i] >> 8; e += 5; }
}
static void step(void) { // one step: the far shore slowly, the grass at your feet fast, the near trees with it
    uint8_t i; int16_t v = 128;
    if (!moved) return;
    for (i = 0; i != 8; i++) { if (moved == 1) ground_x[i] += v; else ground_x[i] -= v; v += 22; }
    if (moved == 1) { lake_x += 32; trunk_x -= 300; } else { lake_x -= 32; trunk_x += 300; }
}
static void near_trees(void) { // every second one is turned around
    static uint8_t was;
    uint8_t x = trunk_x >> 8;
    if ((uint8_t)(x - was) > 128 && x > was) trunk_kind++; else if ((uint8_t)(was - x) > 128 && x < was) trunk_kind--;
    was = x;
}
static uint8_t sun_was = 255, water_was = 255;
static uint8_t draw_sun(void) { // the sun or moon, cut off at the horizon, and its picture in the water. Returns 1 if there was anything to draw
    const uint8_t *r = hour < 148 ? discs : discs + 128; uint8_t *d, *m, c, y, p, top = sky[(uint16_t)(hour >> 1) << 2] - 16, rows = 0;
    if (top != sun_was) {
        sun_was = top; water_was = 255; d = sun_tiles;
        if (top <= HORIZON) { rows = HORIZON + 1 - top; if (rows > 32) rows = 32; }
        c = 4;
        do { for (y = rows; y; y--) { *d++ = *r++; d++; } for (y = 32 - rows; y; y--) { *d++ = 0; d++; } r += (uint8_t)(32 - rows); } while (--c);
        return 1;
    }
    if (water == water_was) return 0;
    water_was = water; m = mirror_tiles; rows = SHORE - (2 * HORIZON + 1 - 16) + top + 16; // lines above the shore
    for (c = 0; c != 4; c++) {
        d = sun_tiles + ((uint16_t)c << 6) + 62; p = water;
        for (y = 32; y; y--) { if (++p == 5) p = 0; if ((uint8_t)(32 - y) >= rows || p == 0 || (p == 2 && y < 14)) *m++ = 0; else *m++ = *d; m++; d -= 2; }
    }
    return 1;
}
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att) { if ((uint8_t)o == 160) return; *o++ = y + 16; *o++ = x + 8; *o++ = tile; *o++ = att; }
static uint8_t leaf_x[3], leaf_y[3] = {150, 150, 150}, leaf_t[3];
static uint8_t seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }
static void draw_sprites(void) {
    uint8_t i, t, x, y, h = sky[(uint16_t)(hour >> 1) << 2], tx = (trunk_x >> 8) - 48, flip = trunk_kind & 1 ? 0x20 : 0;
    o = (uint8_t *)shadow_OAM;
    if (hour > 140) for (i = 0; i != 16; i += 2) {
        t = (clock >> 2) + i * 11;
        put(FLIES[i] - (uint8_t)(ground_x[3] >> 8), FLIES[i + 1], T_FLY + (i & 2), 2 + ((i >> 1) & 1));
    }
    if ((uint8_t)(tx + 32) < 192) { // a tree close by, tall enough that you only see its trunk and one bough
        for (y = 0, t = T_TRUNK; y != 128; y += 16) { put(tx, y, flip ? t + 8 : t, 1 | flip); put(tx + 8, y, flip ? t : t + 8, 1 | flip); t += 2; if (t == T_TRUNK + 8) t = T_TRUNK; }
        x = tx - 8; t = flip ? T_FOOT + 6 : T_FOOT;
        for (i = 0; i != 4; i++) { put(x, 128, t, 1 | flip); x += 8; if (flip) t -= 2; else t += 2; }
    }
    if (star) { // its head glows, two sparks follow
        x = (star << 1) + star + ((hour & 32) ? 40 : 0); y = 20 + star;
        put(x, y, T_FLY + 2, 0x80 | 7); if (star > 3) put(x - 5, y - 1, T_FLY, 0x80 | 7); if (star > 6) put(x - 11, y - 3, T_FLY, 0x80 | 4);
    }
    if (geese_x != 176) {
        t = T_GEESE + ((clock >> 2) & 4); y = 24 + (geese_x >> 5);
        put(geese_x, y, t, 1); put(geese_x + 8, y, t + 2, 1);
    }
    for (i = 0; i != 3; i++) if (leaf_y[i] < 140) put(leaf_x[i] + SWAY[(leaf_t[i] >> 2) & 15], leaf_y[i], T_LEAF + ((leaf_t[i] >> 3) & 2), 5);
    if (h < HORIZON + 14) {
        x = 64; t = T_SUN; y = h - 16;
        for (i = 0; i != 4; i++) { put(x, y, t, 0x80); put(x, y + 16, t + 2, 0x80); t += 4; x += 8; }
        x = 64; t = T_SUN; y = 2 * HORIZON + 1 - h - 16;
        for (i = 0; i != 4; i++) { put(x, y, t, 0x88 | 6); put(x, y + 16, t + 2, 0x88 | 6); t += 4; x += 8; }
    }
    if (hour > 156) for (i = 0; i != 16; i += 2) put(STARS[i], STARS[i + 1], T_FLY, 0x80 | 4);
    while ((uint8_t)o < 160) { *o = 0; o += 4; }
}
static void sprite_color(uint8_t at, uint8_t lo, uint8_t hi) { OCPS_REG = 0x80 | at; OCPD_REG = lo; OCPD_REG = hi; }
static void light_the_hour(void) { // in the pause between two pictures
    const uint8_t *now = sky + ((uint16_t)(hour >> 1) << 2);
    uint8_t g = hour < 140 ? 0 : hour > 163 ? 6 : (hour - 140) >> 2, a = (hour >> 1) & 7;
    sprite_color(2, now[1], now[2]); sprite_color(6 * 8 + 2, now[1], now[2]);
    light_mark(LIGHT_SPRITE(0, 1), now[3]); light_mark(LIGHT_SPRITE(6, 1), now[3] > 0x30 ? now[3] - 0x30 : 0);
    light_mark(LIGHT_SPRITE(7, 1), star ? LIGHT_GLOW(star < 34 ? 9 : 43 - star) : 0);
    if (a > 3) a = 7 - a;
    light_mark(LIGHT_SPRITE(2, 1), LIGHT_GLOW(g > a ? g - a : 0)); a = 3 - a; light_mark(LIGHT_SPRITE(3, 1), LIGHT_GLOW(g > a ? g - a : 0));
}
static void copy_now(uint16_t from, uint16_t to, uint8_t blocks) { HDMA1_REG = from >> 8; HDMA2_REG = (uint8_t)from; HDMA3_REG = to >> 8; HDMA4_REG = (uint8_t)to; HDMA5_REG = blocks - 1; }
static void next_hour(void) { // the sun goes down, the moon comes up, and then all of it backward
    if (hour_step > 0) { if (hour == 255) hour_step = -1; } else if (!hour) hour_step = 1;
    hour += hour_step;
    if (hour == (hour_step > 0 ? 56 : 112)) geese_x = 168;
    if (hour == 204 || hour == 236) star = 1;
}
static void think(void) {
    uint8_t i, was = keys;
    clock = 0; water = 0; keys = joypad(); pressed = keys & ~was; moved = 0;
    if (pressed & J_A) walk = !walk;
    if (keys & J_RIGHT) moved = 1; else if (keys & J_LEFT) moved = 2; 
    if (keys & J_B) { waiting = 0; next_hour(); }
    else if (keys & J_DOWN) { waiting = WAIT; hour_step = 1; if (hour != 255) hour++; }
    else if (keys & J_UP) { waiting = WAIT; hour_step = -1; if (hour) hour--; }
    else if (waiting) waiting--;
    else if (0) { i = hour_clock >> 8; hour_clock += (uint16_t)(65536UL * 510 / DAY); if ((uint8_t)(hour_clock >> 8) < i) next_hour(); }
    geese_x = 176; star = 0;
    
    
    for (i = 0; i != 3; i++) {
        leaf_t[i]++;
        if (leaf_y[i] >= 140) { if (0) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 10 + (rnd() & 127); } }
        else if (leaf_t[i] & 1) leaf_y[i]++;
    }
}
static const uint16_t OBJ[] = { // colors 1 to 3 of the 8 sprite palettes
    0, 0, 0,  RGB(5, 3, 4), RGB(12, 8, 6), 0,  RGB(24, 31, 8), 0, 0,  RGB(27, 31, 9), 0, 0,  RGB(31, 31, 31), 0, 0,  RGB(22, 9, 3), RGB(31, 17, 4), RGB(6, 4, 5),  0, 0, 0,  RGB(24, 29, 31), 0, 0};
static light_table_t __at(0xD000) table;
void main(void) {
    uint8_t i, n, *e; const uint16_t *c;
    DISPLAY_OFF; disable_interrupts(); cpu_fast(); IE_REG = 0; NR52_REG = 0;
    VBK_REG = 0; gb_decompress(z_tiles0, (uint8_t *)0x8800); gb_decompress(z_sprites, (uint8_t *)0x8000); gb_decompress(z_map, (uint8_t *)0x9800);
    VBK_REG = 1; gb_decompress(z_tiles1, (uint8_t *)0x8800); gb_decompress(z_att, (uint8_t *)0x9800); VBK_REG = 0;
    gb_decompress(z_tables, sky);
    BCPS_REG = 0x80; for (c = bg_colors, i = 32; i; i--) { BCPD_REG = (uint8_t)*c; BCPD_REG = *c >> 8; c++; }
    OCPS_REG = 0x80; for (c = OBJ, i = 0; i != 32; i++) { if (i & 3) { OCPD_REG = (uint8_t)*c; OCPD_REG = *c >> 8; c++; } else { OCPD_REG = 0; OCPD_REG = 0; } }
    memset(&table, 0, sizeof table); memcpy(table.first, bg_marks, 32); memcpy(table.second, bg_marks, 32);
    for (i = 1; i != 4; i++) table.first[9][i] = 14;
    table.first[12][1] = LIGHT_PLAIN; table.first[13][3] = 6;
    table.control = LIGHT_ON; light_set(&table);
    for (i = 0, n = 0, e = event; i != EVENTS; i++, e += 5) { n = i < 19 ? n + 4 : i < 35 ? n + 2 : n + 4; e[1] = i == EVENTS - 1 ? 0 : n; }
    for (i = 0; i != 11; i++) mix_air();
    memset(sun_tiles, 0, 256); memset(mirror_tiles, 0, 256);
    sound_init(); draw_sun(); draw_sun(); draw_sprites(); scroll();
    event_at = 0; LYC_REG = 0; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2;
    LCDC_REG = 0x80 | 0x04 | 0x02 | 0x01; enable_interrupts();
    for (;;) {
        think(); step(); near_trees(); draw_sprites(); if (!draw_sun()) mix_air(); sound();
#ifdef MEASURE
        *(volatile uint8_t *)0xFF72 = LY_REG; WY_REG = hour;
#endif
        while (LY_REG == 144); while (LY_REG != 144);
        refresh_OAM(); copy_now((uint16_t)sun_tiles, 0x8000 + T_SUN * 16, 16); VBK_REG = 1; copy_now((uint16_t)mirror_tiles, 0x8000 + T_SUN * 16, 16); VBK_REG = 0;
        light_the_hour();
        if (pressed & J_SELECT) { lit ^= 1; if (lit) light_on(); else light_off(); }
        scroll();
    }
}
