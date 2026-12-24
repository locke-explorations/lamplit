// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Be the firefly: a light you move yourself, on an ordinary cartridge. No light chip, any Game Boy Color. Written for GBDK 4.5.0.
// A PC worked out the light for 525 places of the firefly, six dots apart, and for the end, when the moon comes up: 581 moments.
// Every moment is stored as TWO pictures that take turns, 60 times a second. The eye, a screen with frame blending or a slow
// LCD sees the average. The second picture is made to fit what the first one leaves over, and its squares sit half a square further left.
//   banks 1 to 28: the tiles of 28 groups of moments: first picture at 0x4000, second one at 0x58C0, each with its attributes
//   banks 29 on:   the colors, 2336 bytes for a moment, seven in a bank. First all first pictures, then all second ones
// An interrupt on every second line swaps 16 of the 32 background colors, and moves the water a little.
// Cross: fly. B: faster. A: it flies by itself. Select: second picture off, on. Start: pause. All four buttons together: from the start. Eight friends are asleep, touch them.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <stdint.h>
#include <string.h>
#include "places.h"
#include "title.h"

#define R8(a) (*(volatile uint8_t *)(a))
#define R16(a) (*(volatile uint16_t *)(a))
// 0xFFF0, 2 bytes: the colors that come next
#define h_bank_a R8(0xFFF2)     // the colors of the first picture: bank and address
#define h_bank_b R8(0xFFF3)     // and of the second
#define h_look_a R16(0xFFF4)
#define h_look_b R16(0xFFF6)
#define h_mode R8(0xFFF8)       // 0: both pictures in turns, 1: only the first, 2: only the second
#define h_stage R8(0xFFF9)      // 1 to 5: new tiles for the second picture come in, 7 to 11: for the first. 6 and 12: ready
#define h_tiles R8(0xFFFA)      // bank of the new tiles
#define h_shift R8(0xFFFB)      // which picture is on the screen, 0: first, 4: second, moved by 4 dots
#define h_low R8(0xFFFC)        // LCDC from line 48
#define h_time R8(0xFFFD)       // counts refreshes
#define h_scx R8(0xFFFE)
uint8_t __at(0xC600) wave[80];  // how far each pair of lines of the lake is moved: 16 for the first picture, and at 64 for the second
uint16_t saved_sp;
uint8_t copy_bank, copy_from_hi, copy_from_lo, copy_blocks; // one more copy to the sprites' tiles, 0 blocks: none
static uint8_t clock, keys, pressed, single, *o;
static uint16_t fx, fy;         // the firefly, 256 steps a dot
static int16_t vx, vy;
static uint8_t x, y;            // the same in dots
static uint8_t awake, woken = 255, woken_for; // which friends are awake, a bit each. The last one, and how long ago
static uint8_t idle;            // refreshes since the last button, in steps of 4
static uint8_t step;            // the end: 0: not yet, 1 to 24: the moon comes up, 25 to 56: everybody glows, round and round
static uint8_t back, step_clock;
static uint8_t dawn;            // after the title the light comes up in seven steps: 1 to 7, 0: done
static uint16_t rest;
static uint8_t group;           // whose tiles are in video memory
static uint8_t leaf_x = 60, leaf_y = 40, leaf_t;
static uint8_t seed = 91;
static uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }

// new tiles in five pieces for each picture, two copies a piece: half of video memory, from, to, blocks of 16 bytes less one
const uint8_t pieces[120] = {
    1, 0x58, 0xC0, 0x80, 0x00, 79,  0xFF, 0, 0, 0, 0, 0,
    1, 0x5D, 0xC0, 0x85, 0x00, 41,  1, 0x60, 0x60, 0x88, 0x00, 40,
    1, 0x62, 0xF0, 0x8A, 0x90, 82,  0xFF, 0, 0, 0, 0, 0,
    1, 0x68, 0x20, 0x8F, 0xC0, 82,  0xFF, 0, 0, 0, 0, 0,
    1, 0x6D, 0x50, 0x94, 0xF0, 48,  1, 0x70, 0x60, 0x9C, 0x00, 35,
    0, 0x40, 0x00, 0x80, 0x00, 79,  0xFF, 0, 0, 0, 0, 0,
    0, 0x45, 0x00, 0x85, 0x00, 23,  1, 0x56, 0x80, 0x98, 0x00, 35,
    0, 0x46, 0x80, 0x88, 0x00, 85,  0xFF, 0, 0, 0, 0, 0,
    0, 0x4B, 0xE0, 0x8D, 0x60, 85,  0xFF, 0, 0, 0, 0, 0,
    0, 0x51, 0x40, 0x92, 0xC0, 83,  0xFF, 0, 0, 0, 0, 0};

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
    ld (_saved_sp), sp
    ldh a, (0x45)
    cp a, #144
    jp z, 50$
    ldh a, (0xF0)
    ld l, a
    ldh a, (0xF1)
    ld h, a
    ld sp, hl
    ld hl, #0xFF41              ; sleep until this line is drawn
    ld (hl), #0x08
    xor a, a
    ldh (0x0F), a
    ld l, #0x69
    pop bc                      ; the first four bytes wait in registers, that leaves time for more sprites
    pop de
    ldh a, (0x45)
    ldh (0x45), a               ; the same line again: without this binjgb, the player on many web pages, sleeps a line too long
    cp a, #47                   ; the tiles of lines 0 to 47 and those below live in different places
    jr z, 4$
    ldh a, (0xFE)
    halt
    nop
    ldh (0x43), a
    jr 5$
4$: ldh a, (0xFC)
    halt
    nop
    ldh (0x40), a
5$: ld (hl), c
    ld (hl), b
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    FOUR
    FOUR
    FOUR
    ld (0xFFF0), sp
    ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ldh a, (0xFB)               ; how far this picture is moved, 0 or 4 dots
    ld c, a
    ldh a, (0x45)
    add a, #2
    cp a, #143
    jr c, 2$
    ld a, #144
2$: ldh (0x45), a
    sub a, #79                  ; the lake, lines 80 to 111: a little more or less
    jr c, 3$
    cp a, #32
    jr nc, 3$
    rrca
    ld l, a
    ld a, c
    swap a
    add a, l
    ld l, a
    ld h, #0xC6
    ld c, (hl)
3$: ld a, c
    ldh (0xFE), a
    ld a, #0x40
    ldh (0x41), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti

50$:                            ; between two pictures: which one comes now?
    ldh a, (0xFB)
    ld c, a
    ldh a, (0xF8)
    or a, a
    jr z, 51$
    ld c, #4
    dec a
    jr z, 51$
    ld c, #0
51$: ld a, c
    xor a, #4
    ldh (0xFB), a
    ldh (0x43), a
    ldh (0xFE), a
    ld hl, #0xFFF2
    jr z, 52$
    inc l
52$: ld a, (hl)                 ; its colors: bank and address
    ld b, a
    ld (0x2000), a
    ldh a, (0xFB)
    ld c, a
    rrca
    add a, #0xF4
    ld l, a
    ld a, (hl+)
    ld h, (hl)
    ld l, a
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
    ld a, c                     ; 0 or 4: map 9800 or 9C00
    add a, a
    or a, #0x87
    ldh (0xFC), a
    or a, #0x10
    ldh (0x40), a
    push bc
    call _refresh_OAM
    ld a, (_copy_blocks)        ; tiles for sprites
    or a, a
    jr z, 53$
    ld b, a
    ld a, (_copy_bank)
    ld (0x2000), a
    ld a, (_copy_from_hi)
    ldh (0x51), a
    ld a, (_copy_from_lo)
    ldh (0x52), a
    ld a, #0x86
    ldh (0x53), a
    ld a, #0x80
    ldh (0x54), a
    dec b
    ld a, b
    ldh (0x55), a
    xor a, a
    ld (_copy_blocks), a
53$:
    ldh a, (0xF9)               ; one more piece of the new tiles. Stages 1 to 5 and 7 to 11
    or a, a
    jr z, 60$
    cp a, #6
    jr z, 60$
    jr c, 54$
    cp a, #12
    jr z, 60$
    dec a
54$: dec a
    ld e, a                     ; 12 bytes for each piece
    add a, a
    add a, e
    add a, a
    add a, a
    ld e, a
    ld d, #0
    ldh a, (0xFA)
    ld (0x2000), a
    ld hl, #_pieces
    add hl, de
    call 70$
    call 70$
    xor a, a
    ldh (0x4F), a
    ld hl, #0xFFF9
    inc (hl)
60$:
    pop bc
    ld a, b
    ld (0x2000), a
    ld hl, #0xFFFD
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
static const uint8_t BIT[8] = {1, 2, 4, 8, 16, 32, 64, 128};

// ---- sound: a slow harp, its echo and a soft bass. A friend who wakes up answers with a run of notes
static uint8_t beat, beat_wait = 40, run, run_at, echo[4];
static uint16_t loud;
static const uint8_t HARP[] = { // four bars of 16, notes of the scale in places.h, 255: none
    5, 255, 8, 10, 255, 12, 255, 10, 13, 255, 10, 255, 8, 255, 10, 255,
    3, 255, 6, 10, 255, 11, 255, 10, 13, 255, 11, 255, 10, 255, 6, 255,
    6, 255, 8, 9, 255, 11, 255, 13, 14, 255, 13, 255, 11, 255, 9, 255,
    4, 255, 7, 9, 255, 12, 255, 9, 13, 255, 12, 255, 9, 255, 7, 255};
static const uint8_t BASS[] = {0, 1, 2, 3};
static void pluck(uint8_t note, uint8_t volume) { uint16_t f = SCALE[note]; NR10_REG = 0; NR11_REG = 0x80; NR12_REG = volume; NR13_REG = (uint8_t)f; NR14_REG = 0x80 | f >> 8; }
static void music(void) {
    uint8_t n; uint16_t f;
    if (run && !(clock & 3)) { pluck(run_at + run + 7, 0xA3); if (++run == 6) run = 0; }
    if (--beat_wait) return;
    beat_wait = step ? 13 : 17; n = HARP[beat];
    if (!run && n != 255) pluck(n, step ? 0x94 : 0x74);
    echo[beat & 3] = n; n = echo[(beat + 1) & 3];
    if (n != 255) { f = SCALE[n + (step > 24 ? 5 : 0)] + 1; NR21_REG = 0x40; NR22_REG = step ? 0x53 : 0x33; NR23_REG = (uint8_t)f; NR24_REG = 0x80 | f >> 8; }
    n = beat & 15;
    if (!n) { f = BASSES[BASS[beat >> 4]]; NR30_REG = 0x80; NR32_REG = 0x40; NR33_REG = (uint8_t)f; NR34_REG = 0x80 | f >> 8; }
    else if (n == 14) NR32_REG = 0x60;
    beat = (beat + 1) & 63;
}
static void sound_on(void) {
    uint8_t i;
    NR52_REG = 0x80; NR51_REG = 0xF7; NR50_REG = 0x77; NR30_REG = 0;
    for (i = 0; i != 16; i++) R8(0xFF30 + i) = i < 8 ? i << 5 | (uint8_t)((i << 1) + 1) : ~((uint8_t)((i - 8) << 5 | (uint8_t)(((i - 8) << 1) + 1))); // a triangle
    NR31_REG = 0; for (i = 0; i != 4; i++) echo[i] = 255;
}

// ---- what is on the screen besides the picture: sprites. At most six on a line, that is all the time there is
#define T_ME 104
#define T_FRIEND 106
#define T_SLEEP 108
#define T_SPARK 110
#define T_STAR 112
#define T_LEAF 114
#define T_RING 118
static void put(uint8_t px, uint8_t py, uint8_t tile, uint8_t att) { if ((uint8_t)o >= 160) return; *o++ = py + 16; *o++ = px + 8; *o++ = tile; *o++ = att; }
static void dot(uint8_t px, uint8_t py, uint8_t tile, uint8_t att) { put(px - 3, att & 0x40 ? py - 13 : py - 1, tile, att); } // px, py: the dot's upper left corner. Upside down where a line would get too full
static void draw_sprites(void) {
    uint8_t i, k, t, a, b; static uint8_t old_x[16], old_y[16];
    o = (uint8_t *)shadow_OAM;
    a = x; b = y + (SWAY[(clock >> 2) & 15] >> 1);
    dot(a, b, T_ME, 4);
    old_x[clock & 15] = a; old_y[clock & 15] = b;
    i = (clock + 5) & 15; k = old_x[i]; t = old_y[i]; // where it was eleven refreshes ago
    if ((uint8_t)(k - a + 4) > 8 || (uint8_t)(t - b + 4) > 8) dot(k, t, T_SPARK, 4);
    if (b > 49 && b < 78) dot(a + (int8_t)WAVE[(clock >> 2) & 15], 158 - b, T_FRIEND, 0x45); // in the lake
    for (i = 0; i != 8; i++) {
        t = clock + i * 37; a = friends[i + i]; b = friends[i + i + 1];
        k = b & 128 ? 0x40 : 0; b &= 127;
        if (i == woken && woken_for < 24) { put(a - 3, k ? b - 11 : b - 3, T_RING + ((woken_for >> 2) & 6), k | 4); continue; }
        if (awake & BIT[i]) dot(a + (SWAY[(t >> 4) & 15] >> 1), b, (t & 63) < 50 || step ? T_ME : T_FRIEND, k | 2 | i & 1);
        else dot(a, b, T_SLEEP, k | ((t & 127) < 20 ? 7 : 6));
    }
    if (step < 14) for (i = 0; i != STARS * 2; i += 2) if ((clock >> 3) + i * 5 & 31) dot(stars[i], stars[i + 1] & 127, T_STAR, 1 | (stars[i + 1] & 128) >> 1);
    if (leaf_y < 140 && ((uint8_t)(leaf_y - y + 20) > 40)) put(leaf_x + SWAY[(leaf_t >> 2) & 15], leaf_y, T_LEAF + ((leaf_t >> 3) & 2), 0);
    while ((uint8_t)o < 160) { *o = 0; o += 4; }
}

// ---- which light. A place: 25 across, 21 down
static uint8_t cell(uint8_t v, uint8_t from, uint8_t most) { uint8_t c = v > from ? SIXTH[(uint8_t)(v - from)] : 0; return c > most ? most : c; }
static uint8_t inside(uint8_t c, uint8_t a, uint8_t b) { return c < a ? a : c >= b ? b - 1 : c; }
static uint16_t look(uint8_t g) { // the nearest place that has these tiles
    uint8_t i, j;
    if (dawn) return DAWN - 1 + dawn;
    if (g >= PLACES) { g -= PLACES; i = step ? step - 1 : 0; return PLACE_MOMENTS + (g ? g == 1 ? inside(i, 10, 24) : inside(i, 24, 56) : inside(i, 0, 10)); }
    for (i = g, j = 0; i > 4; i -= 5) j++;
    i = inside(cell(x + 3, X0, 24), split_x[i], split_x[i + 1]); j = inside(cell(y + 3, Y0, 20), split_y[j], split_y[j + 1]);
    return (uint16_t)j * 25 + i;
}
static uint8_t which_group(void) { // stay with the tiles until the firefly is well inside the next block
    uint8_t i, j, a, b, c;
    if (step) return step > 24 ? PLACES + 2 : step > 10 ? PLACES + 1 : PLACES;
    if (group < PLACES) {
        for (i = group, j = 0; i > 4; i -= 5) j++;
        a = X0 - 3 + split_x[i] * 6; b = X0 - 3 + split_x[i + 1] * 6; c = Y0 - 3 + split_y[j] * 6;
        if ((x + 3 >= a || !i) && (x < b + 3 || i == 4) && (y + 3 >= c || !j) && (y < (uint8_t)(Y0 - 3 + split_y[j + 1] * 6) + 3 || j == 4)) return group;
    }
    a = cell(x + 3, X0, 24); b = cell(y + 3, Y0, 20);
    for (i = 0; a >= split_x[i + 1]; i++) ; for (j = 0; b >= split_y[j + 1]; j++) ;
    return i + j * 5;
}
static uint8_t at_bank; static uint16_t at_look;
static void find(uint16_t m) { uint8_t b = 0; while (m >= 56) { m -= 56; b += 8; } while ((uint8_t)m >= 7) { m -= 7; b++; } at_bank = LOOKS_BANK + b; at_look = 0x4000 + (uint16_t)(uint8_t)m * 2336; }
static uint16_t now_a = 0xFFFF, now_b = 0xFFFF;
static void use_a(uint16_t m) { if (m == now_a) return; now_a = m; find(m); __critical { h_bank_a = at_bank; h_look_a = at_look; } } // interrupts are off for a moment only
static void use_b(uint16_t m) { if (m == now_b) return; now_b = m; find(m); __critical { h_bank_b = at_bank + LOOKS_BANKS; h_look_b = at_look; } }
static void show(void) { // the same tiles: only the colors change. Other tiles: they come in for one picture while the other one is on the screen, then the other way round
    static uint8_t next; uint8_t g, stage = h_stage;
    if (!stage) {
        g = which_group();
        if (g != group) { next = g; h_tiles = 1 + g; h_mode = 1; h_stage = 1; }
        else { use_a(look(g)); use_b(look(g)); return; } // both at the same place. One of them a step ahead would be smoother, but it flickers where screens don't mix them
    }
    if (stage < 6) { use_a(look(group)); return; } // the old tiles
    if (stage == 6) { use_b(look(next)); group = next; h_mode = 2; h_stage = 7; return; }
    if (stage == 12) { use_a(look(group)); use_b(look(group)); h_stage = 0; h_mode = single; return; }
    use_b(look(group));
}

// ---- flying
static uint8_t size(int16_t v) { if (v < 0) v = -v; return v > 255 ? 255 : (uint8_t)v; }
static void ease(int16_t *v, int16_t to) { int16_t d = to - *v; if (d > 7 || d < -7) *v += d >> 3; else *v = to; }
static int16_t go_x, go_y;
static uint8_t fly_to(uint8_t tx, uint8_t ty, uint8_t near) { // there? The way is a little crooked, it is a firefly
    int16_t dx = (int16_t)tx - x, dy = (int16_t)ty - y; uint8_t a = size(dx), b = size(dy), m = a > b ? a : b; int16_t s;
    if (m < near) { ease(&vx, 0); ease(&vy, 0); return 1; }
    if ((clock & 3) == 2) { // four refreshes in turn: dividing takes a while
        s = m > 24 ? 200 : 60 + (uint16_t)m * 6; // slower when it is close
        if (m > 1) { dx = dx * s / m; dy = dy * s / m; }
        go_x = dx; go_y = dy;
        if (m > 12) { go_x += SWAY[(clock >> 3) & 15] * 44; go_y += SWAY[((clock >> 3) + 5) & 15] * 44; }
    }
    ease(&vx, go_x); ease(&vy, go_y); return 0;
}
static void think(void) {
    uint8_t i, was = keys, best, d; int16_t s;
    clock++; keys = joypad(); pressed = keys & ~was;
    if (keys == (J_A | J_B | J_SELECT | J_START)) reset();
    if (pressed & J_SELECT) { single ^= 1; if (!h_stage) h_mode = single; }
    if (woken_for != 255) woken_for++;
    if (step) { // the end plays by itself
        if (back && step < 25) { if (++step_clock > 3) { step_clock = 0; if (!--step) { awake = 0; back = 0; idle = 0; rest = 0; woken = 255; } } }
        else if (++step_clock > (step < 24 ? 7 : 7)) { step_clock = 0; if (++step == 57) { step = 25; if (back) step = 24; } }
        if (rest < 1500) rest++; if (rest == 1500 || (rest > 400 && pressed & (J_A | J_B | 0x0F))) back = 1;
        fly_to(HOME_X, HOME_Y, 1);
    } else if (awake == 255) { if (fly_to(HOME_X, HOME_Y, 2) && ++rest > 40) { step = 1; step_clock = 0; back = 0; rest = 0; run = 1; run_at = 3; } }
    else {
        if (pressed & J_A) idle = idle == 255 ? 0 : 255;
        else if (keys & 0x2F) idle = 0; else if (idle != 255 && !(clock & 3)) idle++;
        if (idle > 75) { // left alone for five seconds: to the next friend
            for (i = 0; awake & BIT[route[i]]; i++) ; i = route[i]; if (!woken_for || woken_for > 60 || woken == 255) fly_to(friends[i + i], friends[i + i + 1] & 127, 2); else { ease(&vx, 0); ease(&vy, 0); }
            if (idle == 255) ; else if (idle > 200) idle = 100;
        } else {
            s = keys & J_B ? 420 : 250;
            ease(&vx, keys & J_RIGHT ? s : keys & J_LEFT ? -s : 0); ease(&vy, keys & J_DOWN ? s : keys & J_UP ? -s : 0);
        }
        for (i = 0; i != 8; i++) if (!(awake & BIT[i])) { d = x - friends[i + i] + 6; best = y - (friends[i + i + 1] & 127) + 6; if (d < 13 && best < 13) { awake |= BIT[i]; woken = i; woken_for = 0; run = 1; run_at = i & 3; } }
    }
    fx += vx; fy += vy; // stay in the picture
    if (fx < 12u << 8) { fx = 12u << 8; vx = 0; } if (fx > 156u << 8) { fx = 156u << 8; vx = 0; }
    if (fy < 11u << 8) { fy = 11u << 8; vy = 0; } if (fy > 132u << 8) { fy = 132u << 8; vy = 0; }
    x = fx >> 8; y = fy >> 8;
    leaf_t++;
    if (leaf_y >= 140) { if (rnd() < 3) { leaf_y = 10 + (rnd() & 31); leaf_x = 10 + (rnd() & 127); } } else if (leaf_t & 1) leaf_y++;
}
static void waves(void) { // the water
    uint8_t i, t = clock >> 2, v, w;
    for (i = 0; i != 16; i++) { v = 0; if (i) { w = (i << 2) + (i & 2); v = WAVE[(uint8_t)(t + w) & 15]; } wave[i] = v; wave[i + 64] = v + 4; }
}
static void hold_still(void) { // Start: everything stands still, and the sound goes. Start again, and all of it goes on where it was
    uint8_t loud = NR50_REG, where = NR51_REG, now, last = keys, t = h_time;
    do { while (t == h_time) ; t = h_time; now = NR50_REG; if (now & 0x70) now -= 0x10; if (now & 0x07) now--; NR50_REG = now; } while (now & 0x77); // the quietest step still isn't silence
    NR51_REG = 0;
    for (;; last = now) {
        while (t == h_time) ; t = h_time; now = joypad();
        if (now == (J_A | J_B | J_SELECT | J_START)) reset();
        if (now & ~last & J_START) break;
        if (now & ~last & J_SELECT) { single ^= 1; if (!h_stage) h_mode = single; }
    }
    keys = now; NR51_REG = where; NR50_REG = loud;
}
static void copy(uint8_t bank, const uint8_t *p) { // the screen is on, and black: only in the pause between two pictures. bank: of the tiles, p: half of video memory, from, to, blocks of 16 bytes less one
    while (LY_REG == 144) ; while (LY_REG != 144) ;
    R8(0x2000) = bank; VBK_REG = p[0]; HDMA1_REG = p[1]; HDMA2_REG = p[2]; HDMA3_REG = p[3]; HDMA4_REG = p[4]; HDMA5_REG = p[5]; VBK_REG = 0;
}
static const uint8_t SPRITES[6] = {0, 0x73, 0x00, 0x86, 0x80, 23};         // to tile 104, T_ME
static const uint16_t OBJ[] = { // 0: leaf, 1: stars, 2 and 3: friends, 4: you, 5: you in the water, 6 and 7: asleep
    0, RGB(15, 7, 2), RGB(19, 10, 2), RGB(4, 3, 3),  0, RGB(24, 26, 31), RGB(24, 26, 31), RGB(24, 26, 31),  0, RGB(26, 16, 4), RGB(31, 25, 7), RGB(31, 31, 20),  0, RGB(14, 20, 4), RGB(23, 30, 8), RGB(30, 31, 19),
    0, RGB(30, 19, 5), RGB(31, 27, 11), RGB(31, 31, 26),  0, RGB(20, 13, 7), RGB(27, 20, 9), RGB(31, 28, 19),  0, RGB(12, 12, 6), RGB(12, 12, 6), RGB(15, 15, 7),  0, RGB(20, 19, 8), RGB(20, 19, 8), RGB(24, 23, 9)};
void main(void) {
    uint8_t i, r, c, was; uint16_t n = 0, m = 0; const uint8_t *p;
    R8(0x3000) = 0; R8(0x2000) = TITLE_AT; title(); // from here to the first picture the screen is on, but every color is black
    IE_REG = 0; NR52_REG = 0; h_stage = 0; h_mode = 0; h_shift = 0; h_time = 0; h_scx = 0; copy_blocks = 0;
    x = START_X; y = START_Y; fx = START_X << 8; fy = START_Y << 8; dawn = 1; woken_for = group = 255; group = which_group();
    for (r = 0; r != 18; r++) {
        VBK_REG = 0;
        for (c = 0; c != 20; c++, n++) set_vram_byte((uint8_t *)0x9800 + ((uint16_t)r << 5) + c, n < 104 ? n : n + 24);
        for (c = 0; c != 32; c++) if (c < 21) { set_vram_byte((uint8_t *)0x9C00 + ((uint16_t)r << 5) + c, m < 122 ? m : m + 6); m++; } else set_vram_byte((uint8_t *)0x9C00 + ((uint16_t)r << 5) + c, 0);
        set_vram_byte((uint8_t *)0x9800 + ((uint16_t)r << 5) + 20, n + 23 < 128 ? n - 1 : n + 23); set_vram_byte((uint8_t *)0x9800 + ((uint16_t)r << 5) + 31, n - 20 < 104 ? n - 20 : n + 4); // the water moves by a dot or two: a turned copy hides the seam at the sides
    }
    for (p = pieces; p != pieces + 120; p += 6) if (*p != 0xFF) copy(1 + group, p);
    copy(1, SPRITES);
    use_a(look(group)); use_b(look(group));
    memset(shadow_OAM, 0, 160); waves(); sound_on();
    while (LY_REG != 145) ; OCPS_REG = 0x80; for (i = 0; i != 32; i++) { OCPD_REG = (uint8_t)OBJ[i]; OCPD_REG = OBJ[i] >> 8; }
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = 0x87; enable_interrupts();
    was = h_time;
    for (;;) {
        while (was == h_time) ; was = h_time;   // the pause between two pictures has just been used
        if (dawn) { clock++; if (!(clock & 3)) { waves(); if (++dawn == 8) dawn = 0; } show(); if (!dawn) draw_sprites(); continue; }
        music(); if (!(clock & 3)) waves(); think(); show(); draw_sprites();
        if (pressed & J_START) { hold_still(); was = h_time; }
#ifdef MEASURE
        R8(0xFF72) = LY_REG; R8(0xFF73) = h_time - was; // when the work is done, and how many pauses it has missed
#endif
    }
}
