// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The lakeside in 30 seconds, for the light part: the moon comes up, the sun breaks through, the day goes by, a meteor falls into the lake. For a 32 KB cartridge without banks.
// The picture is drawn without any light in it. Trees, trunks and clouds only say how much light they stop, and the rays come from that.
// Nobody has to touch it: it goes on by itself, without an end. Left/right: walk. Down/up: later, earlier.
// A: stop, start walking. B: time-lapse while held. Select: light off, on. Start: not used.
// WAIT refreshes after the last button it goes on by itself.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <stdint.h>
#include "light.h"
#include "data.h"
#include "sound.h"

#define HORIZON 79
#define SHORE 112
#define EVENTS 44                                  // where the light or the scroll changes: every 4 lines, on the lake every 2
static uint8_t __at(0xCA00) event[EVENTS * 5];     // scroll, line of the next event, light red green blue
static uint8_t __at(0xCB00) event2[EVENTS * 5];    // the same again: one list is shown while the light in the other one is mixed
#define event_page (*(volatile uint8_t *)0xFFF1)   // which one is shown. unpack() uses this place too, so nothing may be unpacked once this is set
#define OTHER 1                                    // from one to the other
#define START 255
#define TINT 254
static uint8_t __at(0xC900) sun_tiles[256];
static uint8_t __at(0xC800) mirror_tiles[256];
#define NOW(what) hour_##what[half]               // tables with one byte for every second hour: the sun or moon, the clouds, the sky
#define event_at (*(volatile uint8_t *)0xFFF0)

#define TICKS 7                                    // refreshes for an hour. 256 hours are 30 seconds, 16 bars of the music
#define SUNRISE 448                                // when things happen, in refreshes. The first drop of the music is here
#define HIT 1338                                   // and a little before the second one, because the light follows the picture a little later
#define WALK 140                                   // the walk begins, and 1,024 steps later the far shore and the trunks stand as before
#define WAIT 180
#define STAND 110                                  // the far shore where the moon comes up and the meteor falls
uint8_t hour, clock;
static uint8_t tick, keys, pressed, waiting, lit = 1, water, band = START, moved, walk = 2;
static uint16_t time;                              // refreshes since the beginning of the night
static uint8_t night, flash;                       // night: how many stars and fireflies there are
static uint8_t high, low;                          // where the middle of the sun or moon stands, and where in the lake
static uint8_t comet, near, splash, rest;          // comet: the time since the meteor showed up, 0: not there. near: how close it has come, and then how much of its light is left. splash: the time since it hit the lake, 0: not yet, up to 255. rest: half of that time, up to the end of the night
static uint8_t dawn = 252;                         // when the console is switched on, the light rises out of the dark
static uint8_t look;                               // the hour whose sky you see. The clouds come a little before the sun
static uint8_t fire;                               // how much the colors of the meteor and of everything that burns glow
static uint16_t lake_x = STAND << 8, ground_x[8], trunk_x = 14 << 8; // trunk_x: the trunk close by stands at trunk_x + 48 on the screen
static uint8_t trunk_kind, hit_x;                  // hit_x: where the far shore stood when the meteor hit
static const int8_t WAVE[16] = {0, 0, 1, 1, 1, 1, 1, 0, 0, 0, -1, -1, -1, -1, -1, 0};
static const int8_t SWAY[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
static int8_t wave(uint8_t t) { return WAVE[t & 15]; }
static int8_t sway(uint8_t t) { return SWAY[t & 15]; }
#ifdef CHIP_FILE
#define SHAKE (clock << 2)                         // as in the chip file of 24 December 2026. On a large screen it flashes far more than three times a second
#else
#define SHAKE (clock >> 1)
#endif
static const uint8_t FLIES[] = {20, 108, 52, 122, 84, 104, 112, 127, 140, 111, 34, 134, 100, 137, 150, 130};
static const uint8_t STARS[] = {14, 30, 36, 23, 62, 27, 88, 18, 108, 42, 131, 13, 149, 36, 74, 30}; // every second one is the last line of its sprite, so that they don't fill the same lines

void next_event(void) __interrupt __naked { // the scroll first: it has to be there before the line is drawn
    __asm
    push af
    push hl
    ldh a, (0xF0)
    ld l, a
    ldh a, (0xF1)
    ld h, a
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

uint16_t mul(uint8_t a, uint8_t b); // the one in the C library is four times as long
static uint8_t blend(uint8_t v, uint8_t w, uint8_t f) { // f = 0: v, 255: almost w
    return w >= v ? v + (uint8_t)(mul(w - v, f) >> 8) : v - (uint8_t)(mul(v - w, f) >> 8);
}
uint8_t now[18];                                   // the light at six heights
void toward(const uint8_t *to, uint8_t f);         // all of it blended with another light
static void mix_air(void) { // the light at six heights first, then one event of the 44 after the other, as many as there is time for. When all are ready the main loop shows them
    static uint8_t was;
    const uint8_t *a; uint8_t i, f, p, *d;
    if (flash > 250 && !was) band = START; // the flash can't wait
    was = flash > 250; if (LY_REG > 114) return;
    do {
        if (band == START) {
            uint8_t half = look >> 1; if (LY_REG > 100) return; // too late for all this, the next refresh has more time
            i = NOW(key); a = air + (uint8_t)(i * 18); if (i > 14) a += 256; f = NOW(part);
            for (i = 0; i != 18; i++) now[i] = *a++; toward(a, f); band = TINT;
        } else if (band == TINT) {
            if (LY_REG > 100) return;
            toward(air + WARM, splash ? near - (near >> 2) : near >> 1); toward(WHITE, flash); toward(BLACK, dawn); if (dawn) dawn -= 12;
            band = 0;
        } else {
            i = band < 20 ? band : band < 36 ? (band >> 1) + 10 : band - 8;
            a = stops + (uint8_t)(i << 1); p = band * 5; d = (uint8_t *)((uint16_t)(event_page ^ OTHER) << 8 | (uint8_t)(p + 2)); f = a[1]; a = now + a[0];
            for (i = 3; i; i--) { *d++ = blend(a[0], a[3], f); a++; }
            band++;
        }
    } while (band != EVENTS && LY_REG < 112);
}
static void scroll(uint8_t page) {
    uint8_t *e = (uint8_t *)((uint16_t)page << 8), i, y = 176 - (trunk_x >> 8), s, shock;
    for (i = 0; i != 6; i++) { *e = i < 2 ? y : y + (i < 4 ? wave((clock >> 4) - i) : sway((clock >> 4) - i)); e += 5; } // the crowns over your head move with the trunk, and the wind moves their leaves, the lowest ones most. They come first, because the screen starts with them
    y = (clock >> 2) - 4; s = lake_x >> 8; if (splash && splash < 32) s += sway(SHAKE); // the ground shakes
    shock = splash && splash < 160 ? splash >> 2 : 0;
    for (i = 14; i; i--) { *e = s; e += 5; }
    for (i = 0; i != 16; i++) { y += 4; *e = s; if (i) { *e += wave(y + (i & 2)); if (i < shock) *e += wave(y + y - clock); } e += 5; } // after the hit the waves are twice as high
    for (i = 0; i != 8; i++) { *e = ground_x[i] >> 8; e += 5; }
}
static void slide(uint16_t *x, int16_t v) { if (moved == 1) *x += v; else if (moved) *x -= v; }
static void step(void) { // one step: the far shore slowly, the grass at your feet fast, the near trees with it
    uint8_t i; int16_t v = 128;
    for (i = 0; i != 8; i++) { slide(&ground_x[i], v); v += 24; }
    slide(&lake_x, 64); slide(&trunk_x, -320);
}
static void near_trees(void) { // every second one is turned around
    static uint8_t was;
    uint8_t x = trunk_x >> 8;
    if ((uint8_t)(x - was) > 128 && x > was) trunk_kind++; else if ((uint8_t)(was - x) > 128 && x < was) trunk_kind--;
    was = x;
}
void stamp(const uint8_t *shape, uint16_t place);
void fill_disc(void);
void ripple(const uint8_t *gaps, const uint8_t *from);
uint8_t stamp_to;
static uint8_t __at(0xCE00) edges[13 * 4];         // for each row from the middle outward: the left and right edge of the disc, then of what lies on it
#define MOON (hour < 62)                           // later it is the sun
#define ROUND(size) (rounds + (size) * 13)
void edge(uint8_t *e, const uint8_t *w, uint16_t x);
static void draw_sun(void) { // the sun or moon, cut off at the horizon, and its picture in the water
    static uint8_t gap[32], sun_was = 1, water_was, turn;
    uint8_t i, p, rows, *to;
    uint8_t hidden = comet && !splash || splash > 103 || !MOON && look < 64; // the fire where the meteor hits has to be ready before the meteor is gone, because the light follows the picture a little later
    p = hidden ? 1 : splash ? 3 + (splash >> 3) : high;
    if ((turn ^= 1) && p != sun_was) {
        sun_was = p; water_was = 255; rows = HORIZON + 17 - high; if (rows > 128 || hidden) rows = 0;
        p = splash ? 8 - ((splash & 127) >> 4) : MOON ? 1 : high < 46 ? 2 : high > 67 ? 8 : 2 + ((uint8_t)(high - 44) >> 2); // the lower the sun, the larger it looks. The fire where the meteor hit goes out slowly
        edge(edges, ROUND(p), 132);
        edge(edges + 2, ROUND(MOON || splash ? 9 : 0), 132);
        fill_disc();
        for (to = sun_tiles + (rows << 1); rows < 32; rows++) { for (i = 4; i; i--) { to[0] = to[1] = 0; to += 64; } to += 2 - 256; }
        return;
    }
    if (water == water_was) return;
    water_was = water; rows = SHORE + 16 - low; // lines above the shore
    for (i = 0, p = water; i != 32; i++) { if (++p == 5) p = 0; gap[i] = i < rows && p && (p != 2 || i < 19); }
    ripple(gap, sun_tiles + 62);
}
void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att); // one more sprite, if there is still room for it
static uint8_t leaf_x[3], leaf_y[3] = {40, 90, 130}, leaf_t[3];
static uint8_t seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }
#define PLACE(x, y) ((uint16_t)(x) << 8 | (uint8_t)(y))
static void drop(uint8_t x, uint8_t y, uint8_t tile, uint8_t att) { if (y < 80) put(x, y - 14, tile, att | 0x40); } // only above the lake. Upside down, to keep the lines below free
static void column(uint8_t x, uint8_t y, uint8_t tile, uint8_t high, uint8_t att, uint8_t wet) { // sprites under each other, and in the water. The leaves above you hide them
    do { put(x, y, tile, y < 20 || y > 200 ? att | 0x80 : att); if (y > 47 && y < 80) put(x, 144 - y, tile, wet); tile += 2; y += 16; } while (--high);
}
static void burn(void) { // the meteor: a rock that tumbles and grows while it comes closer, and the fire behind it. All of it shows in the water
    uint8_t c, r, x, y, wide, high, t, k, at = 140 - (mul(near, 66) >> 8), up = 26 + (mul(near, 46) >> 8);
    if (comet < 96) put(at - 4, up - 7, T_FLARE, 4); // from far away it is a new star
    else {
        k = comet < 160 ? (comet >> 5) - 3 : 2 + (mul(comet - 160, 43) >> 8); t = rock[k];
        wide = rock[k + 18]; high = k < 9 ? 1 : 2; x = at - (wide << 2);
        do { column(x, up - (high << 3), t, high, 0x08, 0x48 | 6); t += high << 1; x += 8; } while (--wide);
    }
    k = 7 - (near >> 5); x = at - 4; y = up - 8; if (k) { x += 6; y -= 4; } t = T_FIRE;
    for (c = 0; c != 9; c++) {
        wide = c < 5 ? 2 : 1;
        if (c >= k) {
            r = y; if (c - k > 1) r += wave((clock >> 1) - (c << 1));
            if (wide == 2) r -= 8;
            column(x, r, t, wide, 4, 0x40 | 7); x += 8; y -= 6;
        }
        t += wide << 1;
    }
    if (comet > 95) for (c = 0; c != 4; c++) { // sparks stay behind and fall
        r = (clock + (c << 3)) & 31; drop(at + 8 + r + (c << 1), up - r + ((uint8_t)mul(r, r) >> 5) + sway((c << 2) + (r >> 2)), r < 18 ? T_SPARK : T_SPARK + 2, 4);
    }
}
typedef struct { int8_t aside; uint8_t near, land, out; } piece_t; // how fast it flies to the side and toward you, when it comes down and when it has burned out
static const piece_t PIECES[] = {{-24, 9, 44, 120}, {25, 12, 52, 150}, {-28, 16, 64, 180}, {8, 15, 60, 205}, {28, 17, 72, 165}, {-13, 7, 34, 90}, {-9, 19, 80, 215}, {13, 32, 92, 200}};
static const uint8_t BURNS[] = {46, 24, 180, 106, 40, 200, 28, 60, 130, 134, 52, 150}; // on the shore: where, from when, until when
static void flame(uint8_t x, uint8_t y, uint8_t i) { // it flickers, and so does its light in the water
    uint8_t t = (clock + (i << 4)) & 63; put(x + sway(t >> 2), y - 8 - (t >> 1), T_SPARK + 2, 4); // and an ember goes up
    i = (((clock >> 2) + i) & 1) << 1; put(x, y - 14, T_FLAME + i, 4); if (y < 108) put(x, y + 1 + (i >> 1), T_FLAME + i, 0x40 | 7);
}
typedef struct { uint8_t x, y, up, x2, y2; } place_t;
static place_t __at(0xCD00) places_[8];
static void burst(void) { // the meteor breaks when it hits. Its pieces fly in arcs over the lake, and wherever one of them comes down it throws up water and burns on
    const piece_t *p = PIECES; const uint8_t *b = BURNS; place_t *q = places_; uint8_t i, t = splash, x, y, up, from = (uint8_t)(hit_x - (lake_x >> 8));
    if (t < 72) for (i = t < 40 ? T_DASH : T_DASH + 2, y = 83, x = t; y != 86 + (t >> 3) + (t >> 4); ) { // light runs over the water in a ring
        put(76 + x, y, i, 7); put(76 - x, y, i, 7);
        if (y == 83) { y += 1 + (t >> 4) + (t >> 5); x -= x >> 2; } else if (y == 84 + (t >> 4) + (t >> 5)) { y = 85 + (t >> 3); x >>= 1; } else break;
    }
    for (i = 0; i != 8; i++, p++, q++) {
        if (splash < (uint8_t)(p->land + 2) ? (clock ^ i) & 1 : (clock & 7) == i) { // half of those in the air take a step, there isn't time for all
            t = splash; if (t > p->land) t = p->land;
            q->x2 = q->x; q->y2 = q->y - q->up;
            q->x = p->aside < 0 ? 78 - (mul(t, -p->aside) >> 5) : 78 + (mul(t, p->aside) >> 5); q->y = 82 + (mul(t, p->near) >> 6); q->up = mul(t, p->land - t) >> 4;
        }
        x = q->x + from; y = q->y; up = q->up;
        if (splash < p->land) {
            if (up < y) { put(x, y - up - 8, i & 1 ? rock[1] : rock[0], 0x08); if (splash > 5) put(q->x2 + from, q->y2 - 6, T_SPARK, 4); }
            if (up + y < 124) put(x, y + up - 8, T_SPARK, 0x40 | 7);
            continue;
        }
        t = splash - p->land;
        if (t < 20) put(x, y - 14, t < 7 ? T_SPLASH : T_SPLASH + 2, y < 108 ? 7 : 4);
        if (t > 3 && t < 40 && y < 108) { t >>= 1; put(x - t, y - 1, T_DASH, 7); put(x + t, y - 1, T_DASH, 7); }
        if (rest < p->out) flame(x, y, i);
    }
    for (i = 4; i; i--, b += 3) if (splash > b[1] && rest < b[2]) flame(b[0] + from, 80, i);
}
static void leaves(void) {
    uint8_t i;
    for (i = 0; i != 3; i++) if (leaf_y[i] < 140) put(leaf_x[i] + sway(leaf_t[i] >> 2), leaf_y[i], T_LEAF + ((leaf_t[i] >> 3) & 2), 5);
}
static void draw_sprites(void) {
    uint8_t i, t, h = high, tx = (trunk_x >> 8) - 48;
    stamp_to = 0;
    if (night > 127) for (i = 0; i != 16 && i <= (uint8_t)(night - 128) >> 1; i += 2) { // they wake up one by one
        t = (clock >> 2) + i * 11;
        if ((t & 63) < 46) put(FLIES[i] - (uint8_t)(ground_x[3] >> 8) + sway(t >> 1), FLIES[i + 1] + sway(t >> 2), T_FLY + 2, 2 + ((i >> 1) & 1));
    }
    if ((uint8_t)(tx + 32) < 192) stamp(trunk_kind & 1 ? shape_trunk2 : shape_trunk, PLACE(tx, 0)); // a tree close by, tall enough that you only see its trunk and one bough
    if (comet) burn();
    if (splash && !comet) { if (splash < 104) stamp(shape_sun, PLACE(64, h - 16)); burst(); }
    if (!MOON && !splash) leaves();
    i = MOON ? 16 : 0; if (h < HORIZON + 14 && !comet && !splash) { stamp(shape_sun + i, PLACE(64, h - 16)); stamp(shape_sun + 33 + i, PLACE(64, low - 16)); } // the moon is small enough for half of them
    if (MOON) leaves(); // by day they fall in front of the sun, at night the moon comes first, in case the list gets full
    if (night > 143) for (i = 0; i != 16 && i <= (uint8_t)(night - 144) >> 1; i += 2) if (((clock >> 3) + i * 5 & 31)) put(STARS[i], STARS[i + 1], T_FLY, 0x80 | 4 | (i & 2) << 5);
    for (; stamp_to != 160; stamp_to += 4) *((uint8_t *)shadow_OAM + stamp_to) = 0;
}
static void sprite_color(uint8_t at, uint16_t c) { OCPS_REG = 0x80 | at; OCPD_REG = (uint8_t)c; OCPD_REG = c >> 8; }
#define RGB15(r, g, b) ((uint16_t)((uint8_t)((b) << 2 | (g) >> 3)) << 8 | (uint8_t)((g) << 5 | (r)))
static uint16_t color_of(const uint8_t *p) { return (uint16_t)p[128] << 8 | *p; } // the high bytes stand 128 places behind the low ones
static void light_the_hour(void) { // in the pause between two pictures. There isn't time for everything, so the sky and the sun take turns
    uint8_t half = hour >> 1, s, k, g, a; const uint8_t *p; uint16_t c;
    if (clock & 1) {
        half = look >> 1; c = flash > 190 && splash ? 0xFFFF : color_of(hour_sky_lo + half);
        for (a = 0; a != SKY_PALETTES * 8; a += 8) { BCPS_REG = 0x80 | a; BCPD_REG = (uint8_t)c; BCPD_REG = c >> 8; }
        p = hour_c1_lo + half; BCPS_REG = 0x80 | CLOUD_COLORS; for (a = 6; a; a--) { BCPD_REG = *p; p += 128; }
        light_mark(LIGHT_BKG(CLOUD_COLORS / 8, 3), *p);
        g = night > 179 ? 10 : night > 127 ? 5 + ((uint8_t)(night - 128) >> 3) : 0; if (g > 10) g = 10; if (g) g -= 3;
        a = (clock >> 3) & 7; if (a > 3) a = 7 - a;
        light_mark(LIGHT_SPRITE(2, 1), LIGHT_GLOW(g + 3 - a)); light_mark(LIGHT_SPRITE(3, 1), LIGHT_GLOW(g + a));
        return;
    }
    c = comet || splash ? RGB15(7, 2, 2) : color_of(hour_heart_lo + half); sprite_color(6 * 8 + 6, c); sprite_color(6, c);
    c = color_of(hour_color_lo + half); if (comet || splash) { g = 27 - (splash >> 4) - (splash >> 5); c = RGB15(31, g, g >> 1); } sprite_color(2, c); sprite_color(6 * 8 + 2, c);
    s = NOW(glow); k = NOW(heart_glow);
        g = ~dawn & 0xF0; if (s > g) s = g; if (k > g) k = g;
    if (splash) { s = splash < 104 ? (uint8_t)(LIGHT_GLOW(13) - (splash << 1)) & 0xF0 : 0; k = 14; } // the fire where it hit
    else if (comet) { s = LIGHT_GLOW(10) + (flash >> 1 & 0x70); k = 14; }
    light_mark(LIGHT_SPRITE(0, 1), s); light_mark(LIGHT_SPRITE(6, 1), s > 0x30 ? s - 0x30 : 0);
    light_mark(LIGHT_SPRITE(0, 3), k); light_mark(LIGHT_SPRITE(6, 3), k > 0x30 ? k - 0x30 : 0);
    a = fire; light_mark(LIGHT_SPRITE(4, 2), a); light_mark(LIGHT_SPRITE(4, 3), a);
    light_mark(LIGHT_SPRITE(7, 1), LIGHT_GLOW(4));
}
static void copy_now(uint16_t from, uint16_t to, uint8_t blocks) { HDMA1_REG = from >> 8; HDMA2_REG = (uint8_t)from; HDMA3_REG = to >> 8; HDMA4_REG = (uint8_t)to; HDMA5_REG = blocks - 1; }
static uint8_t buttons(void) { // as joypad(), without the parts of it that aren't needed here
    uint8_t a, b;
    P1_REG = 0x20; a = P1_REG; a = P1_REG; P1_REG = 0x10; b = P1_REG; b = P1_REG; b = P1_REG; b = P1_REG; P1_REG = 0x30;
    return ~((b << 4) | (a & 15));
}
static void heavens(void) { // what happens in the sky at this moment
    uint8_t d, half = hour >> 1; uint16_t t;
    time = mul(hour, TICKS) + tick;
    high = blend(hour_height[half], hour_height[(half + 1) & 127], (uint8_t)(hour & 1 ? tick + TICKS : tick) * 18); d = 159 - high; low = d > 100 ? 100 : d; // a high sun or moon still shows in the lake
    night = hour < 40 ? 255 : hour < 61 ? 255 - ((uint8_t)(hour - 40) << 2) - ((uint8_t)(hour - 40) << 1) : hour < 140 || splash && hour < 222 ? 0 : hour < 164 ? 110 + ((uint8_t)(hour - 140) << 2) + ((uint8_t)(hour - 140) << 1) : hour < 192 ? 255 : 128 + (uint8_t)(hour - 222);
    comet = near = splash = rest = flash = fire = 0; look = hour;
    t = time - (HIT - 256);
    if (t < 258) { comet = t > 255 ? 255 : t; near = mul(comet, mul(comet, comet) >> 8) >> 8; fire = LIGHT_GLOW(6) - (near >> 2 & 0x30); if (comet > 252) flash = 252; }
    t -= 256;
    if (t < 448) { // for a moment you still see it in its own flash
        if (!t) hit_x = lake_x >> 8;
        rest = t >> 1; splash = t > 254 ? 255 : t + 1;
        if (splash < 11) flash = 252 - (splash << 4) - (splash << 3); // one flash, which fades at once, and a warm light that stays longer
        if (!comet) near = 255 - splash;
        fire = rest < 96 ? LIGHT_GLOW(6) : (uint8_t)(LIGHT_GLOW(6) - ((uint8_t)(rest - 96) >> 1)) & 0xF0;
        high = 72 + (splash >> 3);
    }
    t = time - (SUNRISE - 5);
    if (t < 32) { flash = 110 - (t << 1) - t; if (hour < 64) look = 64; } // the sun breaks out
}
static void think(void) {
    uint8_t i, was = keys;
    clock++; keys = buttons(); pressed = keys & ~was; moved = 0;
    if (pressed & J_A) walk = !walk;
    if (keys & J_RIGHT) walk = 1; else if (keys & J_LEFT) walk = 2;
    moved = keys & J_RIGHT ? 1 : keys & J_LEFT ? 2 : (uint16_t)(time - WALK) < 1024 ? walk : 0;
    // The walk stops for the moon and for the meteor
    if (keys & (J_B | J_DOWN)) { waiting = keys & J_B ? 1 : WAIT; hour++; }
    else if (keys & J_UP) { waiting = WAIT; hour--; }
    else if (waiting > 1) waiting--;
    else if (waiting) { if (music_row == (hour & 15) && music_left == 7) { waiting = 0; tick = 2; } } // it goes on in time with the music
    else if (++tick == TICKS) { tick = 0; hour++; }
    if (!(clock & 7)) { if (++water == 5) water = 0; }
    for (i = 0; i != 3; i++) {
        leaf_t[i]++;
        if (leaf_y[i] >= 140) { if (rnd() < 5) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 10 + (rnd() & 127); } }
        else if (leaf_t[i] & 1) leaf_y[i]++;
    }
}
void unpack(const uint8_t *from, uint8_t *to);
void finish_tables(void);
void to_tiles(const uint8_t *from, const uint8_t *places);
static void at_pause(void) { while (LY_REG != 144); }
static uint8_t __at(0xC800) map[1152];             // while the scene is made ready: the attributes and then the tiles of the background
static void show_map(uint16_t to) { at_pause(); VBK_REG = 1; copy_now((uint16_t)map, to, 36); VBK_REG = 0; copy_now((uint16_t)map + 576, to, 36); }
void main(void) {
    uint8_t i, n, *p; const uint8_t *c;
    disable_interrupts(); IE_REG = 0; NR52_REG = 0;
    if (!(KEY1_REG & 0x80)) { KEY1_REG = 1; P1_REG = 0x30; __asm__("stop"); } // double speed
    at_pause(); BCPS_REG = 0x80; for (i = 64; i; i--) BCPD_REG = 0; LCDC_REG = 0x81; // unpacking takes a few seconds. Until then the screen is on and black, because one that is off is white
    unpack(z_tables, (uint8_t *)TABLES); light_set((const light_table_t *)marks); to_tiles(z_pixels, places); finish_tables(); // the hours are stored as steps from one to the next
    unpack(z_att, map); unpack(z_map, map + 576); for (p = map + 576, i = 0; p != map + 1152; ) { i += *p; *p++ = i; } show_map(0x9800); // the tiles are stored as steps too
    p = map; do if ((*p & 7) == CLOUD_PALETTE) { *p = 0; p[576] = T_PLAIN ^ 0x80; } while (++p != map + 576); show_map(0x9C00); // a second map without clouds, for the hours when they can't be seen, so that they never hide the sun or the moon
    for (i = 0, n = 0, p = event + 1; i != EVENTS; i++) { n += (uint8_t)(i - 19) < 16 ? 2 : 4; if (n == 144) n = 0; p[0] = p[256] = n; p += 5; }
    p = mirror_tiles; do *p = 0; while (++p != sun_tiles + 256);
    unpack(z_notes, (uint8_t *)NOTES); music_init(); draw_sun(); draw_sun(); draw_sprites();
    event_page = 0xCB; do mix_air(); while (band != EVENTS); scroll(0xCA); event_page = 0xCA; band = START; event_at = 0;
    c = colors + 64; at_pause(); OCPS_REG = 0x80; for (i = 64; i; i--) OCPD_REG = *c++;
    while (LY_REG == 144); at_pause(); c = colors; BCPS_REG = 0x80; for (i = 64; i; i--) BCPD_REG = *c++;
    LYC_REG = 0; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = 0x8F; enable_interrupts();
    for (;;) {
        music_tick(); think(); heavens(); step(); near_trees(); draw_sprites(); draw_sun(); mix_air();
        if (band == EVENTS) scroll(event_page ^ OTHER);
#ifdef MEASURE
        *(volatile uint8_t *)0xFF72 = LY_REG; WY_REG = hour;
#endif
        while (LY_REG == 144); while (LY_REG != 144);
        refresh_OAM(); copy_now((uint16_t)sun_tiles, 0x8000 + T_SUN * 16, 16); VBK_REG = 1; copy_now((uint16_t)mirror_tiles, 0x8000 + T_SUN * 16, 16); VBK_REG = 0;
        LCDC_REG = look >= CLOUDS_FROM && look <= CLOUDS_TO ? 0x87 : 0x8F; // the map with or without clouds
        light_the_hour();
        if (pressed & J_SELECT) { lit ^= 1; if (lit) light_on(); else light_off(); }
        if (band == EVENTS) { event_page ^= OTHER; band = START; } else scroll(event_page);
    }
}
