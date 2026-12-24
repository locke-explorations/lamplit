// A creature of light over the lake at dusk, on any Game Boy Color, no light chip. Written for GBDK 4.5.0.
// SPDX-License-Identifier: GPL-3.0-only
// The creature is not a film. It is a Lenia, a rule that turns light in a field of 32 x 32 cells into something that lives,
// and the Game Boy works the rule out anew about 15 times a second (life.bin, written by rule/machine_code.py, runs in work memory).
// The light it throws on the trees and the lake was worked out on a PC for 825 places, as colors only, and is looked up:
//   banks 1 to 27: 54 sets of tiles for 54 parts of the sky, two in a bank; bank 28: the rule; banks 29 to 146: 825 looks
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <stdint.h>
#include <string.h>
#include "life.h"
void music_init(void);
void music_tick(void);
#define R8(a) (*(volatile uint8_t *)(a))
#define h_tick R8(0xFFCC)      // refreshes the music has not heard of yet
#define h_shape R8(0xFFCE)     // 1: a new shape waits at C700
#define h_list R8(0xFFCF)      // which list of pieces: 0, 60, 120, 180
#define h_show R8(0xFFF2)      // bank of the look on the screen
#define h_stage R8(0xFFF3)     // 0 nothing to do, 1 to 5 pieces to copy, 6 ready to show
#define h_load R8(0xFFF4)      // bank of the look that comes with the new tiles
#define h_top R8(0xFFF5)       // LCDC for lines 0 to 47
#define h_low R8(0xFFF6)       // LCDC from line 48
#define h_time R8(0xFFF7)      // counts refreshes
#define h_look (*(volatile uint16_t *)0xFFF8)  // address of the look on the screen
#define h_next (*(volatile uint16_t *)0xFFFA)  // and of the one that comes with the new tiles
#define h_tiles R8(0xFFFD)     // bank of the new tiles
#define CELL ((uint8_t *)0xC800)
#define FLAG ((uint8_t *)0xCD00)
#define COLS ((uint8_t *)0xCD80)
#define ROWS ((uint8_t *)0xCE00)
#define cx R8(0xC620)          // the creature's middle in its cells
#define cy R8(0xC621)
#define wx R8(0xC622)          // and in the picture
#define wy R8(0xC623)
#define WALL ((uint8_t *)0xC624)
uint8_t __at(0xC600) wave[17]; // how far each pair of lines of the lake is moved
uint16_t __at(0xC6FE) saved_sp;
uint8_t hour, hour_step;       // the music asks
static uint8_t clock, frames, keys, was_keys, was_x, was_y, part, half, egg, age, quiet, over, want;
static int8_t dx, dy;            // which way it swims
static uint8_t seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }

#define PIECES(half, map, base, att) \
    half, base, 0x00, 0x80, 0x00, 79,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 5, 0x00, 0x85, 0x00, 23,  1, base + (att >> 8), att & 255, map, 0x00, 35, \
    half, base + 6, 0x80, 0x88, 0x00, 85,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 11, 0xE0, 0x8D, 0x60, 85,  0xFF, 0, 0, 0, 0, 0, \
    half, base + 17, 0x40, 0x92, 0xC0, 83,  0xFF, 0, 0, 0, 0, 0
const uint8_t pieces[240] = {PIECES(0, 0x98, 0x40, 0x1680), PIECES(0, 0x98, 0x60, 0x1680), PIECES(1, 0x9C, 0x40, 0x18C0), PIECES(1, 0x9C, 0x60, 0x18C0)};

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
    ldh a, (0xCE)               ; the new shape of the creature first: 8 tiles in each half of video memory
    or a, a
    jr z, 53$
    xor a, a
    ldh (0xCE), a
    ldh (0x4F), a
    ld hl, #0xFF51
    ld (hl), #0xC7
    inc l
    ld (hl), #0x00
    inc l
    ld (hl), #0x87
    inc l
    ld (hl), #0x80
    inc l
    ld (hl), #7
    ld a, #1
    ldh (0x4F), a
    ld l, #0x51
    ld (hl), #0xC7
    inc l
    ld (hl), #0x80
    inc l
    ld (hl), #0x87
    inc l
    ld (hl), #0x80
    inc l
    ld (hl), #7
    xor a, a
    ldh (0x4F), a
    jr 60$
53$:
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
    ldh a, (0xCF)               ; which of the four lists: half of the bank, half of video memory
    add a, e
    ld e, a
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
    ld l, #0xCC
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
static const uint8_t DIV7[31] = {0,0,0,0,0,0,0,1,1,1,1,1,1,1,2,2,2,2,2,2,2,3,3,3,3,3,3,3,4,4,4};
static const uint16_t AT[7] = {0x4000, 0x4920, 0x5240, 0x5B60, 0x6480, 0x6DA0, 0x76C0};
static uint8_t row_bank[33], row_rest[33];
static uint8_t leaf_x[2] = {60, 110}, leaf_y[2] = {40, 130}, leaf_t[2];
extern const uint8_t live_sprites[];
#define S_LEAF 104
#define S_FLY 116

static uint8_t clear_of(uint8_t y) { return (uint8_t)(y - wy + 28) > 56; }  // never more than four sprites on a line
static void leaf(uint8_t i) {
    uint8_t *s = (uint8_t *)shadow_OAM + 64 + (i << 2), y = leaf_y[i], t = ++leaf_t[i];
    if (y >= 140) { if (rnd() < 9) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 10 + (rnd() & 127); } *s = 0; return; }
    leaf_y[i] = ++y; if (!clear_of(y)) { *s = 0; return; }
    *s++ = y + 16; *s++ = leaf_x[i] + SWAY[(t >> 1) & 15] + 8; *s = S_LEAF + ((t >> 2) & 2);
}
static void fly(uint8_t i) {
    uint8_t *s = (uint8_t *)shadow_OAM + 72 + (i << 2), t = (clock >> 2) + i * 22, y = FLIES[(i << 1) + 1] + SWAY[(t >> 2) & 15];
    if ((t & 63) >= 46 || !clear_of(y)) { *s = 0; return; }
    *s++ = y + 16; y = SWAY[(t >> 1) & 15]; *s = FLIES[i << 1] + y + y + y + 8;
}
static void small_things(void) { // what moves by itself: a leaf on every refresh, and the water or two fireflies in turns
    uint8_t i, t;
    clock++; leaf(clock & 1); if (clock & 1) return;
    if (clock & 2) { i = (clock >> 1) & 2; fly(i); fly(i + 1); }
    else { t = clock >> 2; for (i = 0; i != 16; i++) { wave[i] = WAVE[t & 15]; t += 4; if (i & 1) t += 1; } }
}
void service(void) {                // called from inside the rule, whenever a refresh has gone by
    do { h_tick--; frames++; music_tick(); small_things(); } while (h_tick);
}
static void look(uint8_t now) {     // the light for the creature's place
    uint8_t j = (uint8_t)(wy + 18) >> 2, i, p, r, bank; uint16_t at;
    i = (uint8_t)(wx + ((j & 1) ? 16 : 20)) >> 3; if (i > 24) i = 24; if (j > 32) j = 32;
    if (h_stage) return;            // tiles are on their way: the last light stays for a moment
    p = i / 3; r = j; while (r > 5) { r -= 6; p += 9; }
    r = row_rest[j] + i; bank = row_bank[j] + DIV7[r]; at = AT[r - (DIV7[r] << 3) + DIV7[r]];
    if (p == part && !now) { __critical { h_show = bank; h_look = at; } return; }
    part = p; half ^= 1; h_load = bank; h_next = at; h_tiles = 1 + (p >> 1); h_list = (half ? 120 : 0) + ((p & 1) ? 60 : 0); h_stage = 1;
}
// what is under the water isn't drawn: the lake closes over it line by line, with a broken edge
static const uint8_t EDGE[4] = {0xEE, 0xDB, 0x99, 0x42};
static void sink(void) {
    uint8_t t, i, y, m, *p;
    for (t = 0; t != 32; t += 8) {
        y = (uint8_t)(wy + ((t + 19 - cy) & 31) - 19 + 32); p = (uint8_t *)0xC700 + ((uint16_t)t << 3);  // 32 more, so that it can't be negative
        for (i = 0; i != 8; i++, y++, p += 2) {
            if (y < WATER + 32 - 3) continue;
            if (y >= WATER + 32) m = 0; else { m = EDGE[y - (WATER + 32 - 3)]; if (clock & 16) m = m << 1 | m >> 7; }
            p[0] &= m; p[1] &= m; p[16] &= m; p[17] &= m; p[32] &= m; p[33] &= m; p[48] &= m; p[49] &= m;
        }
    }
}
static void show(void) {            // the new shape: 16 sprites, and the light of its place. All of it appears with the next picture
    if ((int8_t)wy > WATER - 24) sink();
    ((void (*)(void))PLACE_AT)();
    look(0);
    h_shape = 1;
}
static void hatch(void) {           // light condenses out of random sparks
    uint16_t s = EGGS[egg]; uint8_t x, y, k; uint8_t *p;
    if (++egg == sizeof(EGGS) / 2) egg = 0;
    memset(CELL, 0, 512); if (h_tick) service(); memset(CELL + 512, 0, 512); if (h_tick) service();
    for (y = 9; y != 23; y++) {
        p = CELL + ((uint16_t)y << 5) + 9;
        for (x = 0; x != 14; x++) { for (k = 0; k != 5; k++) if (s & 1) s = s >> 1 ^ 0xB400; else s >>= 1; *p++ = (s & 0x100) ? ENC[s & 63] : 0; }
        if (h_tick) service();
    }
    memset(FLAG, 1, 128); cx = cy = 16; age = 0; quiet = over = want = 0; dx = dy = 0;
    wx = START_X; wy = START_Y;     // always the same place: these eggs were tried there on the PC, and live longest from there
}
static void sparks(void) {          // grown over everything: in every step another half of its cells goes out. It burns out as it began, in sparks
    uint16_t s = 0xAC00 | over; uint8_t x, y, *p = CELL;
    for (y = 32; y; y--) {
        for (x = 32; x; x--, p++) if (s & 1) { s = s >> 1 ^ 0xB400; *p = 0; } else s >>= 1;
        if (h_tick) service();
    }
    memset(FLAG, 1, 128);
}
static void mirror(uint8_t down) {  // exactly its mirror image, around its own middle: the rule doesn't know left from right, so it swims on as before
    uint8_t i, j, a, b, q; uint8_t *p, *r;
    for (i = 1; i != 16; i++) {
        if (down) { a = (cy + i) & 31; b = (cy - i) & 31; p = CELL + ((uint16_t)a << 5); r = CELL + ((uint16_t)b << 5); j = 32; do { q = *p; *p++ = *r; *r++ = q; } while (--j); }
        else { a = (cx + i) & 31; b = (cx - i) & 31; p = CELL + a; r = CELL + b; j = 32; do { q = *p; *p = *r; *r = q; p += 32; r += 32; } while (--j); }
        if (h_tick) service();
    }
    memset(FLAG, 1, 128);
    if (down) dy = -dy; else dx = -dx;
}
static void bite(void) {            // take a piece out of its back: it grows back. (Without its front it would fall apart)
    uint8_t x, y, i, j; uint8_t *p;
    for (y = 0; y != 10; y++) {
        j = dy < 0 ? cy + 9 - y : cy + y - 9; p = CELL + ((uint16_t)(j & 31) << 5);
        for (x = 0; x != 10; x++) { i = dx < 0 ? cx + 9 - x : cx + x - 9; p[i & 31] = 0; }
    }
}
static uint8_t turning(uint8_t k) { // the buttons in k that still mean something: a bite, or a way it isn't swimming already
    if (dx >= 0) k &= ~J_RIGHT; if (dx <= 0) k &= ~J_LEFT; if (dy >= 0) k &= ~J_DOWN; if (dy <= 0) k &= ~J_UP;
    return k & 0x1F;
}
static uint8_t safe(void) {         // the buttons that don't hurt it now. Bending at a wall it is easily hurt, but in two seconds it is out in the open again
    int16_t l = (int16_t)wx - ROOM_L, r = (int16_t)ROOM_R - wx; uint8_t k = J_UP | J_DOWN, near = l < r, to = near ? dx < 0 : dx > 0; if (near) r = l;
    if (r >= (to ? 18 : 12)) k |= J_A; if (r >= (to ? 6 : 18)) k |= J_LEFT | J_RIGHT;
    return k;
}
static uint8_t dist(int16_t d) { return d < 0 ? 0 : d > 16 ? 255 : (uint8_t)d; }
void run(void) {
    uint8_t i, r, c, n8; uint16_t n = 0;
    DISPLAY_OFF; disable_interrupts(); cpu_fast(); IE_REG = 0; NR52_REG = 0;
    R8(0x2000) = LIFE_BANK; for (i = 0; i != 3; i++) { SVBK_REG = 2 + i; memcpy((uint8_t *)0xD000, (uint8_t *)0x4000 + ((uint16_t)i << 12), 4096); *(uint16_t *)0xD004 = (uint16_t)service; }
    for (i = 0; i != 33; i++) { n = (uint16_t)i * 25; row_bank[i] = LOOK_BANK + n / 7; row_rest[i] = n % 7; }
    h_tick = h_shape = h_stage = h_time = 0; n = 0; part = 255;
    for (r = 0; r != 18; r++) for (c = 0; c != 20; c++, n++) {
        i = n < 104 ? n : n + 24;
        VBK_REG = 0; R8(0x9800 + ((uint16_t)r << 5) + c) = i; R8(0x9C00 + ((uint16_t)r << 5) + c) = i;
    }
    for (r = 0; r != 18; r++) { n = (uint16_t)r << 5; R8(0x9814 + n) = R8(0x9813 + n); R8(0x9C14 + n) = R8(0x9813 + n); R8(0x981F + n) = R8(0x9800 + n); R8(0x9C1F + n) = R8(0x9800 + n); }
    for (r = 0; r != 2; r++) { VBK_REG = r; memcpy((uint8_t *)0x8680, live_sprites, 256); memset((uint8_t *)0x8780, 0, 128); }
    wx = was_x = START_X; wy = was_y = START_Y;
    // the first look, straight into video memory
    half = 1; look(1); h_stage = 0; R8(0x2000) = h_tiles; { const uint8_t *q = (const uint8_t *)((h_list & 4) ? 0x6000 : 0x4000);
      VBK_REG = 0; memcpy((uint8_t *)0x8000, q, 1664); memcpy((uint8_t *)0x8800, q + 0x680, 4096); VBK_REG = 1; memcpy((uint8_t *)0x9800, q + 0x1680, 576); VBK_REG = 0; }
    h_show = h_load; h_look = h_next;
    h_top = 0x80 | 0x10 | 0x02 | 0x01; h_low = h_top & ~0x10;
    OCPS_REG = 0x80; for (i = 0; i != 40; i++) OCPD_REG = PALETTE[i];
    memset(wave, 0, 17); memset(shadow_OAM, 0, 160); for (i = 0; i != 6; i++) { shadow_OAM[16 + i].tile = i < 2 ? S_LEAF : S_FLY; shadow_OAM[16 + i].prop = i < 2 ? 0 : 2; } music_init(); memset((uint8_t *)0xC200, 0, 1024); hatch();
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = h_low; enable_interrupts();
    for (;;) {
        for (n8 = 2; n8 != 5; n8++) { SVBK_REG = n8; ((void (*)(void))0xD000)(); }
        if (age != 255) age++;
        if (wx != was_x) { dx = (int8_t)(wx - was_x); was_x = wx; }
        if (wy != was_y) { dy = (int8_t)(wy - was_y); was_y = wy; }
        WALL[0] = WALL[1] = WALL[2] = WALL[3] = 255;
        if (age > 60) {
            // high above the leaves or deep in the lake, where nobody sees it, it turns into its mirror image and comes back
            if (dy < 0 && (int8_t)wy <= ROOM_T) mirror(1); else if (dy > 0 && (int8_t)wy >= ROOM_B) mirror(1);
            // left and right stand soft walls, where its cells fade a little. That it turns there is its own doing
            WALL[0] = dist((int16_t)wx - ROOM_L); WALL[1] = dist((int16_t)ROOM_R - wx);
            SVBK_REG = 4; ((void (*)(void))WALLS_AT)();
        }
        keys = joypad(); n8 = keys & ~was_keys;
        if (n8 & ~J_B) want = n8;
        if (want) {
            want = turning(want); r = want & safe(); want &= ~r;    // what would hurt it waits a moment
            if (r & J_A) bite();
            if (r & (J_LEFT | J_RIGHT)) mirror(0);
            if (r & (J_UP | J_DOWN)) mirror(1);
        }
        // grown over everything, or gone: then a new egg
        r = R8(0xFFD4); if (over > 2 || r > 22) { if (++over > 2) sparks(); } else over = 0;
        if (!r) quiet++; else quiet = 0;
        if ((n8 & J_B) || over > 12) quiet = 200;
        was_keys = keys;
        while (frames < PACE - 1) if (h_tick) service();
        while (LY_REG > 125) if (h_tick) service();
        show(); 
        while (h_shape) if (h_tick) service();
        if (h_tick) service();
        frames = 0;
        if (quiet > 10) { hatch(); was_x = wx; was_y = wy; }
    }
}
void main(void) __naked {           // the stack moves out of the banked half of work memory
    __asm
    ld sp, #0xD000
    jp _run
    __endasm;
}
