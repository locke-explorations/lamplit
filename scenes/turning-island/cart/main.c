// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The Turning Island, for an ordinary Game Boy Color. 24 December 2026.
//
// 460 pictures of a small island, two turns a year, lit beforehand on a PC. Two pictures share a 16 KB bank:
//   +0000 tiles (360 x 16)     +1680 colors (73 x 16, a new set of 16 for every second line)
// and the attributes stand in their own banks, 28 pictures in each.
//
// While a picture is shown, an interrupt on every odd line swaps 16 of the 32 colors straight from the cartridge. In the gap
// after every even line, 16 bytes of the next picture are copied, and the rest in the pause between two refreshes:
// 396 blocks in 3 refreshes, so the island turns with 20 new pictures a second.
//
// Left and right: turn. Up and down: whirl half a year on or back. A: stop and go. B: faster. Select: music. Start: pause. All four together: from the start.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <stdint.h>
#include <string.h>
#include "data.h"
#include "sound.h"
#include "title.h"

#define R8(a) (*(volatile uint8_t *)(a))
#define h_show R8(0xFFF2)   // bank of the picture on the screen
#define h_left R8(0xFFF3)   // blocks still to copy line by line
#define h_load R8(0xFFF4)   // bank the copying reads from
#define h_lcdc R8(0xFFF5)
#define h_colors R8(0xFFF6) // high byte of the colors of the picture on the screen
#define h_time R8(0xFFF7)   // counts refreshes
// What the next pause has to do. The main program writes it, the interrupt carries it out and clears "ready".
typedef struct { uint8_t vbk, bank, from_hi, from_lo, to_hi, to_lo, blocks; } piece_t;
typedef struct { uint8_t ready, flip, show, colors, lcdc, lines; piece_t p[2]; } job_t;
job_t __at(0xC6C0) job;
uint16_t __at(0xC6FE) saved_sp;
uint8_t __at(0xC700) ripple[144];   // how far each pair of lines is pushed sideways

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
    ld l, a
    ld h, #0xC7
    ld b, (hl)
    ldh a, (0xF2)
    ld (0x2000), a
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
    ld c, #0x43
    ld a, b
    halt
    nop
    ldh (c), a
    FOUR
    FOUR
    FOUR
    FOUR
    ld (0xFFF0), sp
    ldh a, (0xF4)               ; one block of the next picture goes over in the gap after the next line
    ld (0x2000), a
    ldh a, (0xF3)
    or a, a
    jr z, 1$
    dec a
    ldh (0xF3), a
    ld a, #0x80
    ldh (0x55), a
1$: ld hl, #_saved_sp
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

50$:                            ; between two refreshes
    ld hl, #_job
    ld a, (hl+)
    or a, a
    jr z, 51$
    ld a, (hl+)
    or a, a
    jr z, 51$
    ld a, (hl+)
    ldh (0xF2), a
    ld a, (hl+)
    ldh (0xF6), a
    ld a, (hl+)
    ldh (0xF5), a
51$:
    ldh a, (0xF2)
    ld (0x2000), a
    ld (_saved_sp), sp
    ldh a, (0xF6)
    ld h, a
    ld l, #0x80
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
    xor a, a
    ldh (0x43), a
    call _refresh_OAM
    ld hl, #_job
    ld a, (hl)
    or a, a
    jr z, 60$
    xor a, a
    ld (hl), a
    ld hl, #_job + 5
    ld a, (hl+)
    ldh (0xF3), a
    call 70$
    call 70$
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
70$:                            ; half of video memory, bank, from, to, how much
    ld a, (hl+)
    cp a, #0xFF
    ret z
    ldh (0x4F), a
    ld a, (hl+)
    ldh (0xF4), a
    ld (0x2000), a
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

static uint16_t view, next;            // on the screen, being copied
static uint8_t stage;                  // 0: the next picture is chosen, 1 to 3: copying, 4: it is ready
static uint8_t wait;                   // refreshes until it may be shown
static uint8_t rise;                   // the first pictures come up out of the dark, with colors of their own. RISE_END: all the light is there
static int8_t dir = 1; static uint8_t going = 1, held, keys, hit, whirl; static int8_t whirl_dir; // held: the buttons as they are. keys and hit: what the island hears of them
static uint8_t clock_, seed = 91, *o;
static uint8_t v_bank, v_hi, v_half;   // of the picture being copied
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }

static void piece(uint8_t k, uint8_t vbk, uint8_t bank, uint16_t from, uint16_t to, uint8_t blocks) {
    piece_t *p = &job.p[k]; p->vbk = vbk; p->bank = bank; p->from_hi = from >> 8; p->from_lo = from; p->to_hi = to >> 8; p->to_lo = to; p->blocks = blocks - 1;
}
static void choose(void) {             // where the next picture stands. neighbors never share a half of video memory
    v_bank = FIRST_BANK + (next >> 1); v_hi = (next & 1) ? 0x60 : 0x40; v_half = next & 1;
}
static void copy(void) {               // stage 1 to 3: 61 blocks in the pause and 71 between the lines
    uint16_t t = (uint16_t)v_hi << 8, d = v_half ? 0x9000 : 0x8000;
    if (stage == 1) {
        uint8_t b = FIRST_ATTR, n = 0; uint16_t k = next; while (k >= 28) { k -= 28; b++; } n = k;
        piece(0, 1, b, 0x4000 + (uint16_t)n * 576, v_half ? 0x9C00 : 0x9800, 36);
        piece(1, 0, v_bank, t, d, 25); job.lines = 71;
    } else if (stage == 2) {
        piece(0, 0, v_bank, t + 96 * 16, d + 96 * 16, 32); piece(1, 1, v_bank, t + 128 * 16, d, 29); job.lines = 71;
    } else {
        piece(0, 1, v_bank, t + 228 * 16, d + 100 * 16, 28); piece(1, v_half, v_bank, t + 256 * 16, 0x8800, 33); job.lines = 71;
    }
}
static void step(int8_t n) { int16_t v = view + n; if (v < 0) v += VIEWS; if (v >= VIEWS) v -= VIEWS; next = v; }

// ---- sprites: at most four on a line, or the colors come too late
#define T_FALL 232
#define T_SMOKE 240
#define T_FLY 244
#define T_GOOSE 246
#define T_STAR 250
static const int8_t SWAY[32] = {0, 1, 2, 3, 4, 5, 5, 6, 6, 6, 5, 5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5, -5, -6, -6, -6, -5, -5, -4, -3, -2, -1};
static uint8_t fall_x[16], fall_y, fall_y2, geese_x, star_t, star_x, star_y, puff, amount;
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att) { *o++ = y + 16; *o++ = x + 8; *o++ = tile; *o++ = att; }
static void draw_sprites(void) {
    uint8_t i, x, y, k; const uint8_t *m = meta + ((uint16_t)view << 2); uint8_t part = view >> 2; k = kind_of[part];
    o = (uint8_t *)shadow_OAM;
    // what falls: petals in spring, leaves in autumn, snow in winter. two layers, each evenly spread down the screen
    if (k) {
        if (amount < 16) { if (!(clock_ & 7)) amount++; }
    } else if (amount) { if (!(clock_ & 3)) amount--; }
    if (clock_ & 1) fall_y++;
    if (!(clock_ & 3)) fall_y2++;
    if (fall_y >= 160) fall_y = 0;
    if (fall_y2 >= 160) fall_y2 = 0;
    if (amount) {
        static uint8_t last; if (k) last = k; k = last;
        for (i = 0, y = fall_y; i != 8; i++) {
            if (i < amount && y < 150) { x = fall_x[i] + SWAY[(uint8_t)(y >> 1) + (i << 2) & 31]; if (x < 160) put(x, y - 8, T_FALL + (k - 1) * 2 + (((uint8_t)(clock_ >> 3) + i) & 1), 0); }
            y += 20; if (y >= 160) { y -= 160; }
        }
        for (i = 8, y = fall_y2; i != 16; i++) {
            if (i < amount && y < 150) { x = fall_x[i] + (SWAY[(uint8_t)y + (i << 2) & 31] >> 1); if (x < 160) put(x, y - 8, k == 3 ? T_FALL + 6 : T_FALL + (k - 1) * 2 + (((uint8_t)(clock_ >> 4) + i) & 1), 1); }
            y += 20; if (y >= 160) y -= 160;
        }
    }
    // smoke from the chimney, while something is lit inside
    if (smoke_of[part]) {
        puff++;
        for (i = 0; i != 3; i++) {
            y = (uint8_t)(puff >> 1) + i * 11; while (y >= 33) y -= 33;
            k = y >> 3; if (k > 3) k = 3;
            if (m[3] & (1 << k)) put(m[1] - 4 + (y >> 2) + (SWAY[(uint8_t)(puff >> 3) + (y >> 1) & 31] >> 2), m[2] - 6 - y, T_SMOKE + (y >> 3 > 3 ? 3 : y >> 3), 2);
        }
    }
    // fireflies at dusk
    if (fly_of[part]) for (i = 0; i != 3; i++) {
        static uint8_t t[3] = {0, 90, 170}; t[i]++; k = (t[i] >> 2) + i * 20;
        if (t[i] & 64) put(46 + i * 24 + SWAY[k & 31], 78 + i * 13 + (SWAY[(k + (k >> 1) + 9) & 31] >> 1), T_FLY + ((t[i] >> 3) & 1), 3);
    }
    // geese before the sunset
    if (geese_x) { geese_x--; if (geese_x < 162) { k = T_GOOSE + ((clock_ >> 2) & 2); put(geese_x - 2, 20 + (geese_x >> 4), k, 4); put(geese_x + 6, 20 + (geese_x >> 4), k + 1, 4); } }
    else if (geese_of[part]) geese_x = 200;
    while ((uint8_t)o < 160) { *o = 0; o += 4; }
}
static uint8_t top_line = 144, ph;
static void make_ripple(void) {        // the open water in front moves, also while the island stands still
    static uint8_t half; uint8_t y, a, from = meta[(uint16_t)view << 2], b = meta[(uint16_t)next << 2]; uint8_t *r;
    static uint8_t was; if (b > from) from = b;
    b = was; was = from; if (b > from) from = b;    // the picture before is on the screen a moment longer
    for (y = top_line | 1; y < from; y += 2) ripple[y] = 0; // lines that the island has taken back
    top_line = from; if (half ^= 1) return;
    a = ++ph >> 2; r = ripple + (from | 1);
    for (; (uint8_t)(r - ripple) < 144; r += 2) { a += 5; *r = 1 + (int8_t)(SWAY[a & 31] >> 2); if (*r > 2) *r = 2; }
}
static uint8_t rise_sprites[RISE_END * 30];    // a copy: while the picture is drawn, only the interrupt may choose the bank, because copying goes on in the gaps
static uint8_t rise_hi(void) { uint8_t i = rise >= RISE_IN_BANK ? rise - RISE_IN_BANK : rise; return 0x40 + (i << 3) + (i << 1); }
static void colors(void) {             // sprites are not in the painted light: their colors come from a table, one palette a refresh
    static uint8_t k; uint8_t i; const uint8_t *c = sprite_colors + (uint16_t)(view >> 2) * 30 + k * 6;
    if (rise != RISE_END) c = rise_sprites + (uint16_t)rise * 30 + k * 6;
    __asm__("di"); OCPS_REG = 0x82 + (k << 3); __asm__("ei");
    for (i = 0; i != 6; i++) for (;;) {
        __asm__("di"); if (!(STAT_REG & 2)) { OCPD_REG = *c++; __asm__("ei"); break; } __asm__("ei"); __asm__("nop");
    }
    if (++k == 5) k = 0;
}
static void think(void) {
    int8_t n; clock_++; hit = held; held = joypad(); hit = held & ~hit; keys = held;
    if (keys == (J_A | J_B | J_SELECT | J_START)) reset();
    if (rise != RISE_END) keys = hit = 0;
    if (hit & J_A) going ^= 1;
    if (hit & J_SELECT) sound_switch();
    if (keys & J_RIGHT) dir = 1; else if (keys & J_LEFT) dir = -1;
    if (!whirl && (hit & (J_UP | J_DOWN))) { whirl = 21; whirl_dir = (hit & J_UP) ? 11 : -11; } // 21 steps of 11: once around, and half a year away
    if (wait) wait--;
    if (stage == 3 && !job.ready) stage = 4;
    if (stage == 4 && !wait) {         // show it, and begin with the one after it in the same pause
        view = next; job.show = v_bank; job.colors = v_hi + 0x16; if (rise != RISE_END && ++rise != RISE_END) { job.show = RISE_BANK + (rise >= RISE_IN_BANK); job.colors = rise_hi(); }
        job.lcdc = 0x83 | (v_half ? 8 : 0x10); job.flip = 1; stage = 0;
    } else job.flip = 0;
    if (!stage) {
        n = 0;
        if (whirl) { n = whirl_dir; whirl--; wait = 3; }
        else if (keys & J_B) { n = dir * 3; wait = 3; }
        else if (keys & (J_LEFT | J_RIGHT)) { n = dir; wait = 3; }
        else if (going) { n = dir; wait = 4; }
        if (n) { step(n); choose(); stage = 1; copy(); }
        else { job.lines = 0; if (job.flip) { job.p[0].vbk = job.p[0].bank = 0xFF; job.ready = 1; } return; }
        job.ready = 1; return;
    }
    if (stage < 3) { stage++; copy(); job.ready = 1; }
}
static void hold_still(void) {         // Start: everything stands still, and the sound goes. Start again, and all of it goes on where it was
    uint8_t loud = NR50_REG, where = NR51_REG, now, last = held, t = h_time;
    do { while (t == h_time) ; t = h_time; now = NR50_REG; if (now & 0x70) now -= 0x10; if (now & 0x07) now--; NR50_REG = now; } while (now & 0x77); // the quietest step still isn't silence
    NR51_REG = 0;
    for (;; last = now) { while (t == h_time) ; t = h_time; now = joypad(); if (now & ~last & J_START) break; if (now == (J_A | J_B | J_SELECT | J_START)) reset(); }
    held = now; NR51_REG = where; NR50_REG = loud;
}
void main(void) {
    static uint8_t row[21]; uint8_t i, r, c, was; uint16_t n = 0; uint8_t *to;
    R8(0x2000) = 1;                    // after a restart another bank may be chosen, and the title's tiles are in this one
    title();                           // from here to the first picture the screen is on, but every color is black
    // the two maps never change: 360 cells, and a mirrored column on either side for the ripples
    VBK_REG = 0; vmemset((uint8_t *)0x9800, 0, 0x800);
    for (r = 0; r != 18; r++) {
        for (c = 0; c != 20; c++, n++) row[c] = n < 256 ? n & 127 : (uint8_t)(n - 128);
        row[20] = row[19]; to = (uint8_t *)0x9800 + ((uint16_t)r << 5); vmemcpy(to, row, 21); vmemcpy(to + 0x400, row, 21);
    }
    vmemcpy((uint8_t *)0x8E80, sprite_tiles, 384);
    for (i = 0; i != 16; i++) fall_x[i] = (uint8_t)(i * 97) % 156 + 2;
    memset(ripple, 0, 144); memset(shadow_OAM, 0, 160); memset(&job, 0, sizeof job);
    // the first picture
    view = next = START; choose(); R8(0x2000) = v_bank;
    VBK_REG = 0; vmemcpy((uint8_t *)(v_half ? 0x9000 : 0x8000), (uint8_t *)((uint16_t)v_hi << 8), 2048);
    VBK_REG = 1; vmemcpy((uint8_t *)(v_half ? 0x9000 : 0x8000), (uint8_t *)((uint16_t)v_hi << 8) + 2048, 2048);
    VBK_REG = v_half; vmemcpy((uint8_t *)0x8800, (uint8_t *)((uint16_t)v_hi << 8) + 4096, 1664);
    VBK_REG = 1; vmemset((uint8_t *)0x9800, 0, 0x800); R8(0x2000) = FIRST_ATTR + START / 28; vmemcpy((uint8_t *)(v_half ? 0x9C00 : 0x9800), (uint8_t *)(0x4000 + (START % 28) * 576), 576); VBK_REG = 0;
    h_load = v_bank; h_show = RISE_BANK; h_colors = 0x40; h_lcdc = 0x83 | (v_half ? 8 : 0x10); h_left = 0; stage = 0; wait = 0;
    for (i = 0; i != RISE_END; i++) { rise = i; R8(0x2000) = RISE_BANK + (i >= RISE_IN_BANK); memcpy(rise_sprites + (uint16_t)i * 30, (uint8_t *)((uint16_t)rise_hi() << 8) + 0x9A0, 30); }
    rise = 0; draw_sprites(); sound_init(); held = joypad();
    while (LY_REG != 1) ;
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = h_lcdc; enable_interrupts();
    was = h_time;
    for (;;) {
        while (was == h_time) ; was = h_time;   // a pause between two refreshes has just been used
        if (hit & J_START) { hold_still(); was = h_time; } // or this loop runs twice in one refresh, and pieces of the next picture are lost
        colors(); think(); draw_sprites(); make_ripple(); sound();
    }
}
