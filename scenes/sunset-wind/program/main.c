// The lakeside sunset with living water on any Game Boy Color, no light chip. Written for GBDK 4.5.0.
// SPDX-License-Identifier: GPL-3.0-only
// A PC worked out the light for 255 steps of a day. Steps that lie close together share their tiles and differ only in colors:
//   banks 1 to 8: 16 sets of tiles, two in a bank: 5824 bytes of tiles, 32 rows of 32 attributes, map rows 24 to 31
//   banks 9 to 45: 255 looks of 2336 bytes, seven in a bank: 73 groups of 16 colors
//   banks 48 to 239: wind. 48 pictures of the trees and the grass for each set of tiles, 240 tiles a picture, four in a bank
//   bank 46: 16 bytes for each hour, the light that leaves, geese and the stone are in, then the same for the 12 steps of the rise
//   bank 47: the title's program and its tiles. 240 and 241: the first hours in 12 steps out of the dark. 242 and 243: the title's 11 looks
// An interrupt on every second line swaps 16 of the 32 background colors. The lake, lines 80 to 111, draws itself: see ../../water.js.
// Up/down: the hour. B: time-lapse while held. A: skip a stone. Select: music. Start: pause. All four together: from the start. Left alone, a day and a night go by in 90 seconds.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <gb/gbdecompress.h>
#include <stdint.h>
#include <string.h>
#include "../../title/title.h"
void music_init(void);
void music_tick(void);
uint8_t splash(uint8_t near);     // borrows the drum voice between two drums, gives 0 if it was busy
void waves_even(uint8_t page); void waves_odd(uint8_t page); // from water.s, made by ../../water.js
void drop_big(uint8_t sliver, uint8_t line); void drop_mid(uint8_t sliver, uint8_t line); void drop_small(uint8_t sliver, uint8_t line);
extern const uint8_t live_sprites[], stone_path[];           // from art.c, made by art.js

#define R8(a) (*(volatile uint8_t *)(a))
#ifdef TIMING // for measuring in an emulator
#define MARK(n) R8(0xC6FC) = n;
#else
#define MARK(n)
#endif
#define STEPS 255
#define DAY 5376                // refreshes for a day and a night, what the music expects
#define h_show R8(0xFFF2)      // bank of the look on the screen
#define h_stage R8(0xFFF3)     // 0 nothing to do, 1 to 6 pieces to copy, 7 ready to show
#define h_load R8(0xFFF4)      // bank of the look that comes with the new tiles
#define h_top R8(0xFFF5)       // LCDC for lines 0 to 47
#define h_low R8(0xFFF6)       // LCDC from line 48
#define h_time R8(0xFFF7)      // counts refreshes
#define h_look (*(volatile uint16_t *)0xFFF8)  // address of the look on the screen
#define h_next (*(volatile uint16_t *)0xFFFA)  // and of the one that comes with the new tiles
#define h_half R8(0xFFFC)      // which half of video memory the new tiles go to
#define h_tiles R8(0xFFFD)     // bank of the new tiles
#define WATER 0xD0             // 9 pages of work memory for the waves, 0xD000 to 0xD8FF
uint16_t __at(0xC6FE) saved_sp;
uint8_t hour, clock;
int8_t hour_step = 1;
static uint8_t held, keys, pressed, quiet, geese_x = 176; // held: the buttons as they are. keys and pressed: what the scene hears of them
static uint8_t rise;            // the first refreshes, while the light comes up out of the dark. RISE_END: it's all there
#define RISE_END 48
#define TITLE_AND_TILES 47
#define RISE_BANK 240
static uint8_t seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }

// runs of tiles to copy between two pictures: where to (+0x80: from the wind frame), from, to, how much. 0xFF ends a list
#define SET(n, half, map, base) \
static const uint8_t n##1[] = {half + 0x80, 0x00, 0x00, 0x00, 0x00, 83, 0xFF}; \
static const uint8_t n##2[] = {half + 0x80, 0x05, 0x40, 0x05, 0x40, 27,  half + 0x80, 0x07, 0x00, 0x08, 0x00, 7,  half, base + 0x10, 0x80, 0x11, 0x80, 19,  half + 0x80, 0x0B, 0x40, 0x12, 0xC0, 19, 0xFF}; \
static const uint8_t n##3[] = {half, base + 0x07, 0x80, 0x08, 0x80, 83, 0xFF}; \
static const uint8_t n##4[] = {half + 0x80, 0x07, 0x80, 0x0D, 0xC0, 59,  half, base + 0x13, 0x00, 0x14, 0x00, 19, 0xFF}; \
static const uint8_t n##5[] = {half + 0x80, 0x0C, 0x80, 0x15, 0x40, 39,  0, base + 0x1A, 0xC0, map + 3, 0x00, 15, 0xFF}; \
static const uint8_t n##6[] = {1, base + 0x16, 0xC0, map, 0x00, 63, 0xFF}; \
static const uint8_t n##7[] = {half + 0x80, 0x00, 0x00, 0x00, 0x00, 59, 0xFF}; \
static const uint8_t n##8[] = {half + 0x80, 0x03, 0xC0, 0x03, 0xC0, 51,  half + 0x80, 0x07, 0x00, 0x08, 0x00, 7, 0xFF}; \
static const uint8_t n##9[] = {half + 0x80, 0x07, 0x80, 0x0D, 0xC0, 59, 0xFF}; \
static const uint8_t n##0[] = {half + 0x80, 0x0B, 0x40, 0x12, 0xC0, 19,  half + 0x80, 0x0C, 0x80, 0x15, 0x40, 39, 0xFF};
SET(a, 0, 0x18, 0x40)
SET(b, 1, 0x1C, 0x60)
const uint8_t * const runs[20] = {a1, a2, a3, a4, a5, a6, a7, a8, a9, a0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b0};
#define h_wbank R8(0xFFE0)     // bank of the wind frame
#define h_whigh R8(0xFFE1)     // and the high byte of its address
#define h_wind R8(0xFFE2)      // 1 to 4: the quarter of the wind frame to copy next, 0: none

void line(void) __interrupt __naked {
    __asm
    .globl _lake
.macro FOUR
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
.endm
    push af
    push hl
    push de
    push bc
    ldh a, (0x45)
    cp a, #144
    jp z, between_pictures
    cp a, #47                   ; the tiles of lines 0 to 47 and those below live in different places
    ldh a, (0xF5)
    jr c, 1$
    ldh a, (0xF6)
1$: ld b, a
    ld (_saved_sp), sp
    ldh a, (0xF0)
    ld l, a
    ldh a, (0xF1)
    ld h, a
    ld sp, hl
    ld hl, #0xFF41              ; sleep until this line is drawn
    ld (hl), #0x08
    ld l, #0x45                 ; the same line again: without this binjgb, the player on many web pages, sleeps a line too long
    ld a, (hl)
    ld (hl), a
    xor a, a
    ldh (0x0F), a
    ld l, #0x69
    halt
    nop
    ld a, b
    ldh (0x40), a
    FOUR
    FOUR
    FOUR
    FOUR
    ldh a, (0x45)
    cp a, #77                   ; the lake draws itself from here to its near shore
    jp z, _lake
    add a, #2
    cp a, #143
    jr c, 2$
    ld a, #144
2$: ldh (0x45), a
lake_out::
    ld (0xFFF0), sp
    ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ld a, #0x40
    ldh (0x41), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti

between_pictures:               ; between two pictures
    ldh a, (0xF3)
    cp a, #7
    jr nz, 51$
    xor a, a
    ldh (0xF3), a
    ldh a, (0xF4)
    ldh (0xF2), a
    ld (0x2000), a
    ldh a, (0xFA)
    ldh (0xF8), a
    ldh a, (0xFB)
    ldh (0xF9), a
    ldh a, (0xF5)
    xor a, #0x08
    ldh (0xF5), a
    ldh a, (0xF6)
    xor a, #0x08
    ldh (0xF6), a
51$:
    ldh a, (0xF2)
    ld (0x2000), a
    ld (_saved_sp), sp
    ldh a, (0xF8)
    ld l, a
    ldh a, (0xF9)
    ld h, a
    ld sp, hl
    ld a, #0xA0
    ldh (0x68), a
    ld hl, #0xFF69
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    ld (0xFFF0), sp
    ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ldh a, (0xF5)
    ldh (0x40), a
    call _refresh_OAM
    ldh a, (0xF3)               ; one more piece of the next picture
    or a, a
    jr nz, 53$
    ldh a, (0xE2)               ; or a quarter of the next wind frame
    or a, a
    jr z, 60$
    add a, #6
53$: dec a
    ld e, a
    ldh a, (0xFC)
    rrca
    ld a, e
    jr nc, 52$
    add a, #10
52$: add a, a
    ld e, a
    ld d, #0
    ld hl, #_runs
    add hl, de
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    call 70$
    ldh a, (0xF2)
    ld (0x2000), a
    xor a, a
    ldh (0x4F), a
    ldh (0xE2), a
    ldh a, (0xF3)
    or a, a
    jr z, 60$
    inc a
    ldh (0xF3), a
60$:
    ld hl, #0xFFF7
    inc (hl)
    ld a, #1
    ldh (0x45), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti
70$:                            ; where to, from, to, how much
    ld a, (hl+)
    cp a, #0xFF
    ret z
    ldh (0x4F), a
    add a, a
    jr c, 71$
    ldh a, (0xFD)
    ld (0x2000), a
    ld a, (hl+)
    jr 72$
71$: ldh a, (0xE0)
    ld (0x2000), a
    ldh a, (0xE1)
    add a, (hl)
    inc hl
72$: ldh (0x51), a
    ld a, (hl+)
    ldh (0x52), a
    ld a, (hl+)
    ldh (0x53), a
    ld a, (hl+)
    ldh (0x54), a
    ld a, (hl+)
    ldh (0x55), a
    jr 70$
    __endasm;
}
ISR_VECTOR(VECTOR_STAT, line)

static const int8_t SWAY[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
static const uint8_t FLIES[8] = {52, 118, 92, 58, 112, 127, 140, 60};
static uint8_t leaf_x[3] = {134, 146, 128}, leaf_y[3] = {40, 60, 20}, leaf_t[3], leaf_g[3] = {20, 14, 24}, star; // leaf_g: the line of the lake a leaf lands on
static uint8_t stone, rest, turn, side, wet, wet_near; static const uint8_t *stone_at;
static uint16_t hour_clock;
#define S_LEAF 112
#define S_GEESE 116
#define S_FLY 112               // this and the stone are in the second half of video memory
#define S_STONE 116
typedef struct { uint8_t y, x, tile, att; } sprite;
#define PUT(X, Y, TILE, ATT) { p->y = (uint8_t)(Y) + 16; p->x = (uint8_t)(X) + 8; p->tile = (TILE); p->att = (ATT); p++; }
static uint8_t shown;           // how many sprites the last picture had
static void draw_sprites(void) {
    sprite *p = (sprite *)shadow_OAM; uint8_t i, t, x, y;
    if (geese_x != 176) {
        t = S_GEESE + ((clock >> 2) & 4); y = 24 + (geese_x >> 5); x = geese_x;
        PUT(x, y, t, 1) PUT(x + 8, y, t + 2, 1)
    }
    for (i = 0; i != 3; i++) { y = leaf_y[i]; if (y != 255) { t = leaf_t[i] >> 2; x = leaf_x[i] + SWAY[t & 15]; t = S_LEAF + ((t >> 1) & 2); PUT(x, y, t, 0) } }
    if (stone > 1) { x = stone_at[0]; y = stone_at[1]; t = y < 88 ? S_STONE + 2 : S_STONE; PUT(x, y, t, 9) }
    if (hour > 146) for (i = 0; i != 8; i += 2) {
        t = (clock >> 2) + i * 11;
        if ((t & 63) < 46) { x = SWAY[(t >> 1) & 15]; x += x << 1; x += FLIES[i]; y = FLIES[i + 1] + SWAY[(t >> 2) & 15]; PUT(x, y, S_FLY, 10) }
    }
    if (star) { // a shooting star with two sparks
        x = (star << 1) + star + ((hour & 32) ? 40 : 0); y = 20 + star;
        PUT(x, y, S_FLY + 2, 0x8B) if (star > 3) { x -= 5; y--; PUT(x, y, S_FLY, 0x8B) if (star > 6) { x -= 6; y -= 2; PUT(x, y, S_FLY, 0x8B) } }
    }
    i = (uint8_t)p; t = i; while (t < shown) { p->y = 0; p++; t += 4; } shown = i;
}
// The wind: 48 pictures of the trees and the grass for every set of tiles, 12 banks each from bank 48. How the leaves move was measured
// in a film of a real tree. A gust plays them fast, a calm slowly
#define WIND 48
static uint8_t frame, quarter = 4, hold, gust_at;
static const uint8_t CALM[32] = {6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 1, 1, 2, 3, 3, 4, 5, 5, 4, 3, 1, 0, 0, 1, 2, 3, 5, 6, 8, 9, 8, 7}; // refreshes to wait after each picture
static void wind_at(void) { uint8_t g = hour >> 4; h_wbank = WIND + (g << 3) + (g << 2) + (frame >> 2); g = frame & 3; h_whigh = 0x40 + (g << 4) - g; }
static void wind(void) {
    if (!(clock & 31)) gust_at = (gust_at + 1) & 31;
    if (h_stage || h_wind) return;
    if (quarter == 4) { if (hold) { hold--; return; } if (++frame == 48) frame = 0; hold = CALM[gust_at]; quarter = 0; wind_at(); }
    h_wind = ++quarter;
}
static uint16_t look_at(uint8_t h) { return 0x4000 + (uint16_t)(h % 7) * 2336; }
static void show(uint8_t old) { // the same tiles: only the colors. Other tiles: copy them first, then show both together
    uint8_t bank = 9 + hour / 7; uint16_t at = look_at(hour);
    if (rise != RISE_END) return;  // the rise has colors of its own for these hours
    if (((old ^ hour) & 0xF0) == 0) { __critical { h_show = bank; h_look = at; } return; } // interrupts are off for a moment only
    h_load = bank; h_next = at; h_half = (hour >> 4) & 1; h_tiles = 1 + (hour >> 5); wind_at(); h_wind = 0; quarter = 4; h_stage = 1;
}
static void think(void) {
    uint8_t i, old = hour, go = 0;
    clock++; i = held; held = joypad(); pressed = held & ~i; keys = held;
    if (keys == (J_A | J_B | J_SELECT | J_START)) reset();
    if (rise != RISE_END) keys = pressed = 0;
    if (keys & J_DOWN) hour_step = 1; else if (keys & J_UP) hour_step = -1;
    i = hour_clock >> 8; hour_clock += (uint16_t)(65536UL * 510 / DAY); if ((uint8_t)(hour_clock >> 8) < i) go = 1;
    if (keys & (J_B | J_UP | J_DOWN)) go = clock & 1;
    if (go && !h_stage) {
        if (hour == STEPS - 1 && hour_step > 0) { if (!(keys & J_DOWN)) hour_step = -1; }
        else if (!hour && hour_step < 0) { if (!(keys & J_UP)) hour_step = 1; }
        else hour += hour_step;
        if (hour != old) {
            if (hour == (hour_step > 0 ? 56 : 112)) geese_x = 168;
            if (hour == 204 || hour == 236) star = 1;
            show(old);
        }
    }
    if (geese_x != 176 && (clock & 1)) { if (--geese_x == 236) geese_x = 176; }
    if (star && ++star == 44) star = 0;
    for (i = 0; i != 3; i++) {                      // a leaf falls until it touches the water, and leaves a ring there
        leaf_t[i]++;
        if (leaf_y[i] == 255) { if (rnd() < 5) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 128 + (rnd() & 15) + (rnd() & 7); leaf_g[i] = 6 + (rnd() & 14); } }
        else if (leaf_t[i] & 1) { if (++leaf_y[i] == (uint8_t)(76 + leaf_g[i])) { leaf_y[i] = 255; drop_small((leaf_x[i] + 4) >> 3, leaf_g[i]); } }
    }
    if ((pressed & J_A) && !stone) { stone = 1; stone_at = side ? stone_path + STONE_STEPS * 3 : stone_path; side ^= 1; }
    if (stone) {
        if (stone > 1) stone_at += 3;               // x, y, and the line of the lake where it touches, or 0
        if (stone > STONE_STEPS) stone = 0;
        else { stone++; if ((go = stone_at[2])) { rest = 1; i = (stone_at[0] + 4) >> 3; wet = 8; wet_near = go > 13; if (wet_near) drop_big(i, go); else drop_mid(i, go); } }
    }
    if (wet) { if (splash(wet_near)) wet = 0; else wet--; } // for 8 pictures it waits for a pause between drums
    if (!(clock & 7)) { i = 7 + (rnd() & 7) + (rnd() & 3); drop_small(i, 4 + (rnd() & 22)); } // a little wind
}
static void waves(void) {                           // a quarter of the lake in every refresh
    uint8_t p = WATER + ((turn & 1) << 2);
    if (rest || (LY_REG > 60 && LY_REG < 144)) { rest = 0; return; } // a stone touching the water takes that long. And the music never waits for the water
    if (turn & 2) waves_odd(p); else waves_even(p);
    turn = (turn + 1) & 3;
}
static void hold_still(void) {                      // Start: everything stands still, and the music goes. Start again, and all of it goes on where it was
    uint8_t loud = NR50_REG, where = NR51_REG, now, last = held, t = h_time;
    do { while (t == h_time) ; t = h_time; now = NR50_REG; if (now & 0x70) now -= 0x10; if (now & 0x07) now--; NR50_REG = now; } while (now & 0x77); // the quietest step still isn't silence
    NR51_REG = 0;
    for (;; last = now) { while (t == h_time) ; t = h_time; now = joypad(); if (now & ~last & J_START) break; if (now == (J_A | J_B | J_SELECT | J_START)) reset(); }
    held = now; NR51_REG = where; NR50_REG = loud;
}
static void louder(void) { NR50_REG += 0x11; }      // the voices are silent, but one big step is heard as a click
void main(void) {
    static uint8_t row[21]; uint8_t i, r, c, k, was; uint16_t n; const uint8_t *p;
    R8(0x2000) = TITLE_AND_TILES; title();          // from here to the first picture the screen is on, but every color is black
    hour = 0; h_show = RISE_BANK; h_look = 0x4000; h_stage = 0; h_wind = 0; h_half = 0; R8(0x2000) = 1; music_init();
    vmemset((uint8_t *)0x9800, 0, 2048); louder();
    for (r = 0; r != 24; r++) { // rows 0 to 9 and 14 to 17: the picture. 19 to 22: the lake, 18 and 23: its first and last row again, upside down
        k = 20; if (r < 6) n = r * 20; else if (r < 10) n = 84 + r * 20; else if (r < 14) continue; else if (r < 18) n = 4 + r * 20;
        else { k = 21; n = 120 + (r == 18 ? 0 : r == 23 ? 3 : r - 19) * 21; }
        for (c = 0; c != k; c++, n++) row[c] = n < 112 ? n : n + 16;
        p = (uint8_t *)0x9800 + ((uint16_t)r << 5); vmemcpy((uint8_t *)p, row, k); vmemcpy((uint8_t *)p + 0x400, row, k);
    }
    louder(); vmemcpy((uint8_t *)0x9B00, (uint8_t *)0x5AC0, 256); vmemcpy((uint8_t *)0x9F00, (uint8_t *)0x5AC0, 256); // glints and dark dips
    louder(); for (r = 0; r != 2; r++) { VBK_REG = r; vmemcpy((uint8_t *)0x8700, r ? live_sprites + 256 : live_sprites, 256); }
    louder(); VBK_REG = 0; vmemcpy((uint8_t *)0x8000, (uint8_t *)0x4000, 1792); louder(); vmemcpy((uint8_t *)0x8800, (uint8_t *)0x4700, 4032);
    louder(); VBK_REG = 1; vmemset((uint8_t *)0x9800, 0, 2048); vmemcpy((uint8_t *)0x9800, (uint8_t *)0x56C0, 1024); VBK_REG = 0;
    for (i = WATER; i != WATER + 9; i++) { p = (uint8_t *)((uint16_t)i << 8); memset((uint8_t *)p, 0, 128); memset((uint8_t *)p + 128, 72, 128); }
    h_top = 0x80 | 0x10 | 0x04 | 0x02 | 0x01; h_low = h_top & ~0x10;
    memset(shadow_OAM, 0, 160); draw_sprites(); held = joypad();
    while (LY_REG != 1) ;
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = h_low; enable_interrupts();
    was = h_time;
    for (;;) {
        while (was == h_time) ; was = h_time;   // the pause between two pictures has just been used
        if (LY_REG > 143 && LY_REG < 152) { R8(0x2000) = 46; p = (uint8_t *)0x4000 + ((uint16_t)(rise != RISE_END ? STEPS + (rise >> 2) : hour) << 4); OCPS_REG = 0x80; for (i = 0; i != 16; i++) OCPD_REG = *p++; OCPS_REG = 0x92; OCPD_REG = 0xFB; OCPD_REG = 0x27; OCPS_REG = 0x9A; OCPD_REG = 0xFF; OCPD_REG = 0x7F; R8(0x2000) = h_show; }
        if (rise != RISE_END) {                 // 4 refreshes for each of 12 steps, then the colors of the hour itself
            if (++rise == RISE_END) show(hour);
            else if (!(rise & 3)) { i = rise >> 2; n = 0x4000 + (uint16_t)(i % 7) * 2336; i = RISE_BANK + i / 7; __critical { h_show = i; h_look = n; } }
        }
        if (pressed & J_START) hold_still();
        if (pressed & J_SELECT) {               // the player goes on while the sound part is off, so the music comes back at the right place, with its next bar
            quiet ^= 1; NR52_REG = quiet ? 0 : 0x80;
            if (!quiet) { NR51_REG = 0xFF; NR12_REG = NR22_REG = NR42_REG = 0x08; }
        }
        MARK(1) music_tick(); MARK(2) think(); wind(); MARK(3) draw_sprites(); MARK(4) waves(); MARK(5)
    }
}
