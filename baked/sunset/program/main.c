// The lakeside sunset on any Game Boy Color, no light chip. Written for GBDK 4.5.0.
// SPDX-License-Identifier: GPL-3.0-only
// A PC worked out the light for 255 steps of a day. Steps that lie close together share their tiles and differ only in colors:
//   banks 1 to 8: 16 sets of tiles, two in a bank: 5760 bytes of tiles, then 18 rows of 32 attributes
//   banks 9 to 45: 255 looks of 2336 bytes, seven in a bank: 73 groups of 16 colors
// An interrupt on every second line swaps 16 of the 32 background colors, and moves the water a little.
// Up/down: the hour. B: time-lapse while held. Left alone, a day and a night go by in 90 seconds.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <gb/gbdecompress.h>
#include <stdint.h>
#include <string.h>
void music_init(void);
void music_tick(void);

#define STEPS 255
#define DAY 5376                // refreshes for a day and a night, what the music expects
#define R8(a) (*(volatile uint8_t *)(a))
#define h_show R8(0xFFF2)      // bank of the look on the screen
#define h_stage R8(0xFFF3)     // 0 nothing to do, 1 to 5 pieces to copy, 6 ready to show
#define h_load R8(0xFFF4)      // bank of the look that comes with the new tiles
#define h_top R8(0xFFF5)       // LCDC for lines 0 to 47
#define h_low R8(0xFFF6)       // LCDC from line 48
#define h_time R8(0xFFF7)      // counts refreshes
#define h_look (*(volatile uint16_t *)0xFFF8)  // address of the look on the screen
#define h_next (*(volatile uint16_t *)0xFFFA)  // and of the one that comes with the new tiles
#define h_half R8(0xFFFC)      // which half of video memory the new tiles go to
#define h_tiles R8(0xFFFD)     // bank of the new tiles
uint8_t __at(0xC600) wave[17]; // how far each pair of lines of the lake is moved
uint16_t __at(0xC6FE) saved_sp;
uint8_t hour, clock;
int8_t hour_step = 1;
static uint8_t keys, tick, geese_x = 176, *o;
static uint8_t seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }

#define PIECES(half, map, base) \
    half, base, 0x00, 0x80, 0x00, 79,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 5, 0x00, 0x85, 0x00, 23,  1, base + 0x16, 0x80, map, 0x00, 35, \
    half, base + 6, 0x80, 0x88, 0x00, 85,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 11, 0xE0, 0x8D, 0x60, 85,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 17, 0x40, 0x92, 0xC0, 83,  0xFF, 0, 0, 0, 0, 0
const uint8_t pieces[120] = {PIECES(0, 0x98, 0x40), PIECES(1, 0x9C, 0x60)};

void line(void) __interrupt __naked {
    __asm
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
    jp z, 50$
    ld bc, #0x0043              ; what else to write: nothing sideways, or
    cp a, #47                   ; the tiles of lines 0 to 47 and those below live in different places
    jr nz, 1$
    ld c, #0x40
    ldh a, (0xF6)
    ld b, a
    jr 3$
1$: sub a, #79                  ; the lake: lines 80 to 111
    jr c, 3$
    cp a, #32
    jr nc, 3$
    rrca
    ld l, a
    ld h, #0xC6
    ld b, (hl)
3$:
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
    ldh (c), a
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
    ldh a, (0x45)
    add a, #2
    cp a, #143
    jr c, 2$
    ld a, #144
2$: ldh (0x45), a
    ld a, #0x40
    ldh (0x41), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti

50$:                            ; between two pictures
    ldh a, (0xF3)
    cp a, #6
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
    jr z, 60$
    dec a                       ; 12 bytes for each piece, 60 for each half of video memory
    ld e, a
    add a, a
    add a, e
    add a, a
    add a, a
    ld e, a
    ldh a, (0xFD)
    ld (0x2000), a
    ldh a, (0xFC)
    rrca
    ld a, e
    jr nc, 52$
    add a, #60
52$: ld e, a
    ld d, #0
    ld hl, #_pieces
    add hl, de
    call 70$
    call 70$
    ldh a, (0xF2)
    ld (0x2000), a
    xor a, a
    ldh (0x4F), a
    ld hl, #0xFFF3
    inc (hl)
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
70$:                            ; half of video memory, from, to, how much
    ld a, (hl+)
    cp a, #0xFF
    ret z
    ldh (0x4F), a
    ld a, (hl+)
    ldh (0x51), a
    ld a, (hl+)
    ldh (0x52), a
    ld a, (hl+)
    ldh (0x53), a
    ld a, (hl+)
    ldh (0x54), a
    ld a, (hl+)
    ldh (0x55), a
    ret
    __endasm;
}
ISR_VECTOR(VECTOR_STAT, line)

static const int8_t SWAY[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
static const uint8_t WAVE[16] = {0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 255, 255, 255, 255, 255, 0};
static const uint8_t FLIES[8] = {52, 118, 84, 96, 112, 127, 30, 106};
static uint8_t leaf_x[3] = {60, 110, 30}, leaf_y[3] = {40, 90, 130}, leaf_t[3], star;
static uint16_t hour_clock;
extern const uint8_t live_sprites[];
extern const uint8_t live_colors[]; // 16 bytes for each hour: what light the leaves and geese are in
#define S_LEAF 104
#define S_GEESE 108
#define S_FLY 116
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att) { *o++ = y + 16; *o++ = x + 8; *o++ = tile; *o++ = att; }
static void draw_sprites(void) {
    uint8_t i, t, x, y;
    o = (uint8_t *)shadow_OAM;
    if (geese_x != 176) {
        t = S_GEESE + ((clock >> 2) & 4); y = 24 + (geese_x >> 5);
        put(geese_x, y, t, 1); put(geese_x + 8, y, t + 2, 1);
    }
    for (i = 0; i != 3; i++) if (leaf_y[i] < 140) put(leaf_x[i] + SWAY[(leaf_t[i] >> 2) & 15], leaf_y[i], S_LEAF + ((leaf_t[i] >> 3) & 2), 0);
    if (hour > 146) for (i = 0; i != 8; i += 2) {
        t = (clock >> 2) + i * 11;
        if ((t & 63) < 46) put(FLIES[i] + SWAY[(t >> 1) & 15] * 3, FLIES[i + 1] + SWAY[(t >> 2) & 15], S_FLY, 2);
    }
    if (star) { // a shooting star with two sparks
        x = (star << 1) + star + ((hour & 32) ? 40 : 0); y = 20 + star;
        put(x, y, S_FLY + 2, 0x80 | 3); if (star > 3) put(x - 5, y - 1, S_FLY, 0x80 | 3); if (star > 6) put(x - 11, y - 3, S_FLY, 0x80 | 3);
    }
    while ((uint8_t)o < 64) { *o = 0; o += 4; }
}
static uint16_t look_at(uint8_t h) { return 0x4000 + (uint16_t)(h % 7) * 2336; }
static void show(uint8_t old) { // the same tiles: only the colors. Other tiles: copy them first, then show both together
    uint8_t bank = 9 + hour / 7; uint16_t at = look_at(hour);
    if (((old ^ hour) & 0xF0) == 0) { __critical { h_show = bank; h_look = at; } return; } // interrupts are off for a moment only
    h_load = bank; h_next = at; h_half = (hour >> 4) & 1; h_tiles = 1 + (hour >> 5); h_stage = 1;
}
static void think(void) {
    uint8_t i, old = hour, go = 0;
    clock++; keys = joypad();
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
    if (!(clock & 3)) { go = clock >> 2; for (i = 0; i != 16; i++) wave[i] = WAVE[(uint8_t)(go + (i << 2) + (i & 2)) & 15]; }
    for (i = 0; i != 3; i++) {
        leaf_t[i]++;
        if (leaf_y[i] >= 140) { if (rnd() < 5) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 10 + (rnd() & 127); } }
        else if (leaf_t[i] & 1) leaf_y[i]++;
    }
}
static void edge(uint8_t at, uint8_t from) { // the water moves by a dot: hide the seam behind a turned copy
    uint8_t r; uint8_t *d = (uint8_t *)0x9800 + at, *s = (uint8_t *)0x9800 + from;
    for (r = 0; r != 18; r++) { *d = *s; *(d + 0x400) = *(s + 0x400); d += 32; s += 32; }
}
void main(void) {
    uint8_t i, r, c, was; uint16_t n = 0; const uint8_t *p;
    DISPLAY_OFF; disable_interrupts(); cpu_fast(); IE_REG = 0; NR52_REG = 0;
    hour = 0; h_show = 9; h_look = 0x4000; h_stage = 0; R8(0x2000) = 1;
    for (r = 0; r != 18; r++) for (c = 0; c != 20; c++, n++) {
        i = n < 104 ? n : n + 24;
        VBK_REG = 0; R8(0x9800 + ((uint16_t)r << 5) + c) = i; R8(0x9C00 + ((uint16_t)r << 5) + c) = i;
    }
    edge(20, 19); edge(31, 0);
    for (r = 0; r != 2; r++) { VBK_REG = r; memcpy((uint8_t *)0x8680, live_sprites, 256); }
    VBK_REG = 0; memcpy((uint8_t *)0x8000, (uint8_t *)0x4000, 1664); memcpy((uint8_t *)0x8800, (uint8_t *)0x4680, 4096);
    VBK_REG = 1; memcpy((uint8_t *)0x9800, (uint8_t *)0x5680, 576); VBK_REG = 0;
    h_top = 0x80 | 0x10 | 0x04 | 0x02 | 0x01; h_low = h_top & ~0x10;
    memset(wave, 0, 17); memset(shadow_OAM, 0, 160); draw_sprites(); music_init();
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = h_low; enable_interrupts();
    was = h_time;
    for (;;) {
        while (was == h_time) ; was = h_time;   // the pause between two pictures has just been used
        if (LY_REG > 143 && LY_REG < 153) { p = live_colors + ((uint16_t)hour << 4); OCPS_REG = 0x80; for (i = 0; i != 16; i++) OCPD_REG = *p++; OCPS_REG = 0x92; OCPD_REG = 0xFB; OCPD_REG = 0x27; OCPS_REG = 0x9A; OCPD_REG = 0xFF; OCPD_REG = 0x7F; }
        music_tick(); think(); draw_sprites();
    }
}
