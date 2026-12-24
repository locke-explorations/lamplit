// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The lakeside in the light, for an ordinary Game Boy Color. 24 December 2026.
// The far shore is stored lit, one set of tiles for every 4 dots of the way and 13 parts of the day. The crowns and the ground carry 8 steps of light in
// their palettes, chosen while you walk. When the near trunk passes the sun, the light changes sides behind it, in one refresh.
// Left/right: walk. Up/down: the hour. A: stop, walk on. B: time-lapse. Select: music. Start: pause. All four buttons together: from the start.
// Left alone, the day goes by on its own.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gb/isr.h>
#include <stdint.h>
#include <string.h>
#include "data.h"
#include "title.h"
#define R8(a) (*(volatile uint8_t *)(a))
#define h_event R8(0xFFF0)  // where the interrupt reads its next event, low and high
#define h_page R8(0xFFF1)
#define h_colors R8(0xFFF2) // bank of the colors on show
#define h_bank R8(0xFFF5)   // bank of the main program
#define h_time R8(0xFFF6)
#define h_late R8(0xFFF7)   // for measuring: line on which the pause's work ended
#define h_used R8(0xFFF8)   // line on which the main program was ready
#undef BANK
#define BANK(b) do { h_bank = (b); R8(0x2000) = h_bank; } while (0)
typedef struct { uint8_t vbk, bank, from_lo, from_hi, to_lo, to_hi, map_lo, map_hi, att[12]; } col_t;
typedef struct { uint8_t ready, bank, at_lo, at_hi, page, ncols, nrows, sun, obj_at, obj[8]; } job_t;
job_t __at(0xD800) job;
col_t __at(0xD820) cols[5];
row_t __at(0xD890) rows[8];
uint16_t __at(0xD8F0) saved_sp;
uint8_t __at(0xD400) events[512];          // two pages, one on show and one being written. an event: next line, kind, scroll, LCDC
uint8_t __at(0xC800) row_att[11][32];      // palettes of crowns (3 rows) and ground (8 strips)
uint8_t __at(0xCA00) row_base[11][32];     // their other bits, always 512 bytes further
uint8_t __at(0xC600) sun_tiles[256];
uint8_t __at(0xC500) mirror_tiles[256];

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
.macro TWO
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
.endm
.macro COLORS_READY
    ldh a, (0xF2)
    ld (0x2000), a
    ld (_saved_sp), sp
    ldh a, (0xF3)
    ld l, a
    ldh a, (0xF4)
    ld h, a
    ld sp, hl
.endm
.macro ON_TIME                      ; for measuring: were the colors in before the next line began to be drawn?
#ifdef MEASURE
    ldh a, (0x41)
    and a, #3
    cp a, #3
    jr nz, .+12
    ldh a, (0x44)
    ldh (0x49), a
    ldh a, (0x48)
    inc a
    ldh (0x48), a
    nop
#endif
.endm
.macro FIRST                        ; two colors that wait in the registers
    ld (hl), e
    ld (hl), d
    ld (hl), c
    ld (hl), b
.endm
.macro SLEEP_READY
    ld hl, #0xFF41
    ld (hl), #0x08
    xor a, a
    ldh (0x0F), a
    ld l, #0x69
.endm
    push af
    push hl
    push de
    push bc
    ldh a, (0xF0)
    ld l, a
    ldh a, (0xF1)
    ld h, a
    ld a, (hl+)
    ldh (0x45), a
    ld a, (hl+)
    ld e, a
    ld a, (hl+)
    ld b, a
    ld a, (hl+)
    ld d, a
    ld a, l
    ldh (0xF0), a
    ld a, e
    or a, a
    jp nz, 10$
    ; 0: the far shore. 14 colors, then the scroll: if a line with many sprites leaves too little time, the lake may come one dot off, but no color is lost
    COLORS_READY
    SLEEP_READY
    ld a, b
    pop de
    pop bc
    halt
    nop
    FIRST
    FOUR
    FOUR
    FOUR
    ldh (0x43), a
    ON_TIME
    add sp, #4
8$: ld (0xFFF3), sp
    ldh a, (0x68)
    add a, #4
    or a, #0x80
    ldh (0x68), a
9$: ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ldh a, (0xF5)
    ld (0x2000), a
99$: ld a, #0x40
    ldh (0x41), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti
10$: dec a
    jp nz, 20$
    ; 1: only the scroll, for the water
    SLEEP_READY
    ld a, b
    halt
    nop
    ldh (0x43), a
    jp 99$
20$: dec a
    jp nz, 30$
    ; 2: scroll and 16 colors
    COLORS_READY
    SLEEP_READY
    ld a, b
    pop de
    pop bc
    halt
    nop
    ldh (0x43), a
    FIRST
    FOUR
    FOUR
    FOUR
    TWO
    ON_TIME
    ld (0xFFF3), sp
    jp 9$
30$: dec a
    jp nz, 40$
    ; 3: into another part of the picture. scroll, map and 12 colors, the last palette one line later: nothing there uses it at once
    COLORS_READY
    ld e, d
    SLEEP_READY
    ld c, #0x43
    ld a, b
    halt
    nop
    ldh (c), a
    ld a, e
    ldh (0x40), a
    FOUR
    FOUR
    FOUR
    ON_TIME
    xor a, a
    ldh (0x0F), a
    halt
    nop
    FOUR
    ld (0xFFF3), sp
    jp 9$
40$: dec a
    jp nz, 50$
    ; 4: a strip of ground. 12 colors one line early, then scroll, map and the last four
    COLORS_READY
    ld a, b
    ldh (0xEE), a
    ld a, d
    ldh (0xEF), a
    SLEEP_READY
    pop de
    pop bc
    halt
    nop
    FIRST
    FOUR
    FOUR
    TWO
    ON_TIME
    xor a, a
    ldh (0x0F), a
    pop de
    ldh a, (0xEF)
    ld c, a
    ldh a, (0xEE)
    halt
    nop
    ldh (0x43), a
    ld a, c
    ldh (0x40), a
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    TWO
    ON_TIME
    ld (0xFFF3), sp
    jp 9$
50$: dec a
    jr z, 60$
    ; 6: into the far shore. two colors one line early, then scroll and 14 colors
    COLORS_READY
    ld a, #0x80 | 28
    ldh (0x68), a
    SLEEP_READY
    halt
    nop
    TWO
    ld a, #0x80
    ldh (0x68), a
    xor a, a
    ldh (0x0F), a
    ld a, b
    pop de
    pop bc
    halt
    nop
    ldh (0x43), a
    FIRST
    FOUR
    FOUR
    FOUR
    ON_TIME
    jp 8$
60$:                                ; 5: the pause between two pictures
    ld (_saved_sp), sp
    ld hl, #_job
    ld a, (hl+)
    or a, a
    jr z, 51$
    ld a, (hl+)
    ldh (0xF2), a
    ld a, (hl+)
    ldh (0xF8 + 1), a
    ld a, (hl+)
    ldh (0xF8 + 2), a
    ld a, (hl+)
    ldh (0xF1), a
51$:
    ldh a, (0xF2)
    ld (0x2000), a
    ldh a, (0xF8 + 1)
    ld l, a
    ldh a, (0xF8 + 2)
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
    ld (0xFFF3), sp
    ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ldh a, (0xF1)
    ld h, a
    ld l, #0xFE                     ; the scroll of the crowns, and the map
    ld a, (hl+)
    ldh (0x43), a
    ld a, (hl)
    ldh (0x40), a
    call _refresh_OAM
    ld hl, #_job
    ld a, (hl)
    or a, a
    jp z, 70$
    ld sp, #_cols
    ld a, (_job + 5)
    or a, a
    jr z, 62$
61$: ld b, a                         ; columns of the far shore: 11 tiles and their palettes
    pop de
    ld a, e
    ldh (0x4F), a
    ld a, d
    ld (0x2000), a
    pop de
    ld a, d
    ldh (0x51), a
    ld a, e
    ldh (0x52), a
    pop de
    ld a, d
    ldh (0x53), a
    ld a, e
    ldh (0x54), a
    ld a, #10
    ldh (0x55), a
    ld a, #1
    ldh (0x4F), a
    ld a, b
    ldh (0xF8 + 3), a
    pop hl
    ld bc, #32
    .rept 5
    pop de
    ld (hl), e
    add hl, bc
    ld (hl), d
    add hl, bc
    .endm
    pop de
    ld (hl), e
    ldh a, (0xF8 + 3)
    dec a
    jr nz, 61$
62$: ld sp, #_rows
    ld a, #1
    ldh (0x4F), a
    ld a, (_job + 6)
    or a, a
    jr z, 64$
    ld b, a
63$: pop de                         ; palettes of a row of crowns or a strip of ground
    ld a, d
    ldh (0x53), a
    ld a, e
    ldh (0x54), a
    pop de
    ld a, d
    ldh (0x51), a
    ld a, e
    ldh (0x52), a
    ld a, #1
    ldh (0x55), a
    dec b
    jr nz, 63$
64$: ld hl, #_saved_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ld a, (_job + 7)
    or a, a
    jr z, 65$
    ld hl, #0xFF51                  ; the sun, then its picture in the water
    ld a, #0xC5
    ld (hl+), a
    xor a, a
    ld (hl+), a
    ld a, #SUN_HI
    ld (hl+), a
    ld a, #SUN_LO
    ld (hl+), a
    ld a, #15
    ld (hl+), a
    xor a, a
    ldh (0x4F), a
    ld l, #0x51
    ld a, #0xC6
    ld (hl+), a
    xor a, a
    ld (hl+), a
    ld a, #SUN_HI
    ld (hl+), a
    ld a, #SUN_LO
    ld (hl+), a
    ld a, #15
    ld (hl+), a
65$: xor a, a
    ldh (0x4F), a
    ld hl, #_job + 8                ; one palette of the sprites
    ld a, (hl+)
    ldh (0x6A), a
    ld c, #0x6B
    .rept 8
    ld a, (hl+)
    ldh (c), a
    .endm
    xor a, a
    ld (_job), a
70$: xor a, a
    ldh (0xF0), a
#ifdef MEASURE
    ldh a, (0x44)
    ldh (0x72), a
#endif
    ld hl, #0xFFF6
    inc (hl)
    ldh a, (0xF5)
    ld (0x2000), a
    ld a, #3
    ldh (0x45), a
    xor a, a
    ldh (0x0F), a
    pop bc
    pop de
    pop hl
    pop af
    reti
    __endasm;
}
ISR_VECTOR(VECTOR_STAT, line)

#define HORIZON 79
#define SHORE 112
#define DAY 5376
#define WAIT 180
#include "sound.h"
uint8_t hour, clock;
int8_t hour_step = 1;
static uint8_t held, keys, pressed, waiting, water, moved, walk = 1, quiet; // held: the buttons as they are. keys: what the walk hears of them
static uint8_t rise;                        // the first refreshes, while the light comes up out of the dark. RISE_END: it's all there
uint16_t ground_x[8];
static uint16_t hour_clock;
uint16_t lake_x, trunk_x = 40 << 8;   // the trunk stands at trunk_x - 48 on the screen
static uint8_t trunk_kind, tx, geese_x = 176, star, *o;
const int8_t WAVE[32 + 16] = {0,0,1,1,1,1,1,0,0,0,-1,-1,-1,-1,-1,0,0,0,1,1,1,1,1,0,0,0,-1,-1,-1,-1,-1,0,0,0,1,1,1,1,1,0,0,0,-1,-1,-1,-1,-1,0};
const int8_t SWAY[16] = {0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -2, -2, -2, -1, -1};
const uint8_t FLY_SPRITE[4] = {T_FLYA, A_FLYA, T_FLYB, A_FLYB};
const uint8_t FLIES[] = {20, 108, 52, 122, 84, 104, 112, 127, 140, 111, 34, 134, 100, 137, 150, 130};
static uint8_t fly_glow; // where the flies are stands at 0xD8C0 for the ground: row (0x80: none) and x for each of 8
// ---- the far shore: two halves of video memory, one on show and one being filled
static uint8_t shown, place[2], group[2], have[2][21];       // have: 0 lit, 1 in the shadow, 255 nothing yet

void light_row(const uint8_t *light, uint8_t *to);
void sky_row(const uint8_t *light, uint8_t *to);
void copy_map(const uint8_t *from, uint8_t to);
void glow_row(uint8_t *row);
void flies(uint8_t t, uint8_t scroll);
void clear_sprites(void);
uint8_t glow_r, glow_scx;
void copy_att(const uint8_t *from, uint8_t *to);
void slide(uint8_t right);
void scrolls(uint8_t *events, uint16_t crowns_and_shore, uint8_t wave);
uint8_t row_dark, row_lit, row_dark2, att_or;
static void next_hour(void) {
    if (hour_step > 0) { if (hour == 255) hour_step = -1; } else if (!hour) hour_step = 1;
    if (hour_step > 0 ? hour == group_last[group[shown]] : hour == group_first[group[shown]]) return; // the tiles of the next part of the day aren't there yet
    hour += hour_step;
    if (hour == (hour_step > 0 ? 94 : 119)) geese_x = 168;
    if (hour == 204 || hour == 236) star = 1;
}
static uint8_t leaf_x[3], leaf_y[3] = {40, 90, 130}, leaf_t[3], seed = 91;
uint8_t rnd(void) { seed = seed * 5 + 73; return seed ^ (seed >> 3); }
static void think(void) {
    uint8_t i, was = held;
    clock++; held = joypad(); pressed = held & ~was; keys = held; moved = 0;
    if (keys == (J_A | J_B | J_SELECT | J_START)) reset();
    if (rise != RISE_END) keys = pressed = 0;
    if (pressed & J_A) walk = !walk;
    if (keys & J_RIGHT) { moved = 1; walk = 1; } else if (keys & J_LEFT) { moved = 2; walk = 2; } else if (walk) moved = walk;
    if (keys & J_B) { waiting = 0; next_hour(); }
    else if (keys & J_DOWN) { waiting = WAIT; hour_step = 1; if (hour != group_last[group[shown]]) hour++; }
    else if (keys & J_UP) { waiting = WAIT; hour_step = -1; if (hour != group_first[group[shown]]) hour--; }
    else if (waiting) waiting--;
    else { i = hour_clock >> 8; hour_clock += (uint16_t)(65536UL * 510 / DAY); if ((uint8_t)(hour_clock >> 8) < i) next_hour(); }
    if (geese_x != 176 && (clock & 1)) { if (--geese_x == 236) geese_x = 176; }
    if (star && ++star == 44) star = 0;
    if (!(clock & 7)) { if (++water == 5) water = 0; }
    for (i = 0; i != 3; i++) {
        leaf_t[i]++;
        if (leaf_y[i] >= 140) { if (rnd() < 5) { leaf_y[i] = 10 + (rnd() & 31); leaf_x[i] = 10 + (rnd() & 127); } }
        else if (leaf_t[i] & 1) leaf_y[i]++;
    }
    if (moved) { // the far shore slowly, the grass at your feet fast, the near trees with it
        static uint8_t was_x; uint8_t x;
        slide(moved == 1);
        if (moved == 1) { lake_x += 32; trunk_x -= 300; } else { lake_x -= 32; trunk_x += 300; }
        x = trunk_x >> 8; if ((uint8_t)(x - was_x) > 128 && x > was_x) trunk_kind++; else if ((uint8_t)(was_x - x) > 128 && x < was_x) trunk_kind--; was_x = x;
    }
    tx = trunk_x >> 8;
}
// ---- the trunk's shadow: the light reaches one side of the trunk. side 0: right of it, side 1: left of it. trunk_c counts from 48 dots left of the screen
static uint8_t trunk_c, side, edge; // side: where the light should be now. edge: the first dot right of the trunk's middle
static void shadow_now(void) { trunk_c = tx + 8; side = trunk_c > 132; edge = trunk_c == 255 ? 255 : trunk_c + 1; }
static uint8_t cells(uint8_t x, uint8_t first, uint8_t n) { // how many of n cells, the first with its middle at first, lie left of x
    if (x <= first) return 0;
    x = (uint8_t)(x - first + 7) >> 3; return x > n ? n : x;
}
static uint8_t ncols, nrows, sun_job;
static const uint16_t TIMES_176[32] = {0, 176, 352, 528, 704, 880, 1056, 1232, 1408, 1584, 1760, 1936, 2112, 2288, 2464, 2640, 2816, 2992, 3168, 3344, 3520, 3696, 3872, 4048, 4224, 4400, 4576, 4752, 4928, 5104, 5280, 5456};
static const uint16_t LIT_AT[4] = {0x4000, 0x4000 + 3696, 0x4000 + 7392, 0x4000 + 11088}, LIT_ATT[4] = {0x4000 + 14784, 0x4000 + 15015, 0x4000 + 15246, 0x4000 + 15477};
static uint8_t done_at[2], half_side[2], turning, stale, dark; // stale: the hidden map still has leaves lit from the other side. half_side: which side of the trunk is lit in this half. turning: the other half is lit from the other side and ready, only the leaves are missing
// dark: no sunlight at all, for the moment before the pink breaks through
static void column(uint8_t half, uint8_t i, uint8_t dark) {
    col_t *c = cols + ncols; uint16_t from, to, att; uint8_t n, g = group[half], j = place[half];
    if (dark) { n = ((j >> 1) + i) & 31; from = SHADE_AT + TIMES_176[n]; att = SHADE_AT + 5632 + (TIMES_176[n] >> 4); if (g & 1) { from += 5984; att += 5984; } c->bank = SHADE_BANK + (g >> 1); }
    else { from = LIT_AT[j & 3] + TIMES_176[i]; att = LIT_ATT[j & 3] + (TIMES_176[i] >> 4); c->bank = LIT_BANK + (g << 4) + (j >> 2); }
    c->from_lo = from; c->from_hi = from >> 8;
    if (i > 10) { c->vbk = 1; att_or = 8; to = TIMES_176[i - 11]; } else { c->vbk = 0; att_or = 0; to = TIMES_176[i]; }
    to += half ? 0x8000 : 0x9000; c->to_lo = to; c->to_hi = to >> 8;
    c->map_lo = 0x60 + i; c->map_hi = half ? 0x9C : 0x98;
    BANK(c->bank); copy_att((const uint8_t *)att, c->att); BANK(1); have[half][i] = dark; ncols++;
}
static uint8_t mend(uint8_t half, uint8_t f, uint8_t room) { // columns whose light is not the one they need. Returns 1 if none is left
    uint8_t i, at = cells(edge, 52 - f, 21), in = half_side[half] ^ 1; const uint8_t *h = have[half];
    if (done_at[half] == at) return 1;
    done_at[half] = 255;
    for (i = 0; i != 21; i++) { if (i == at) in ^= 1; if (*h++ != in) { if (ncols == room) return 0; column(half, i, in); } }
    done_at[half] = at; return 1;
}
static uint8_t fine, row_next, sky_step = 255; // row_next: the row of crowns or ground that gets its light next. sky_step: for which hours row 2 was made
static uint8_t fine_in(uint8_t j) { uint8_t f = (uint8_t)(lake_x >> 8) - (uint8_t)((j >> 1) << 3); return f > 128 ? 0 : f > 7 ? 7 : f; }
static uint8_t part_at(uint8_t h, uint8_t g) { // at the border hour between two parts of the day the next one takes over
    if (hour_step > 0) { if (h == group_last[g] && g != GROUPS - 1) return g + 1; } else if (h == group_first[g] && g) return g - 1;
    return g;
}
static void far_shore(void) { // what is on show changes in one piece: another place, another part of the day, or the light on the other side of the trunk
    uint8_t j = lake_x >> 10, g = group[shown], w = part_at(hour, g), hide = !shown, now = 1, load = 1, rest = 0, l = side, room = fly_glow ? (sun_job ? 1 : 3) : sun_job ? 2 : 4;
    if (turning) { shown = hide; hide = !hide; turning = 0; sky_step = 255; row_next = 0; stale = 1; rest = 1; g = w = group[shown]; j = place[shown]; }
    else if (stale && row_next > 1) stale = 0;
    if (l != half_side[shown]) { uint8_t e = cells(edge, 52, 21); if (!e || e == 21) half_side[shown] = l; } // the trunk is off the screen: the same picture on both sides
    if (w == g && j == place[shown] && l == half_side[shown]) { // nothing new is needed now, so prepare what comes next
        now = 0;
        if (moved == 1 && trunk_c > 132 && trunk_c < 173) l = 0; else if (moved == 2 && trunk_c < 133 && trunk_c > 92) l = 1; // the trunk will pass the sun
        else { w = part_at(hour + hour_step, g); if (w == g) { if (moved) j = moved == 1 ? (j + 1) & 63 : (j - 1) & 63; else load = 0; } }
    }
    if (rest) load = 0; // enough to do in this refresh
    if (load && (place[hide] != j || group[hide] != w || half_side[hide] != l)) {
        if (place[hide] != j || group[hide] != w) memset(have[hide], 255, 21);
        place[hide] = j; group[hide] = w; half_side[hide] = l; done_at[hide] = 255;
    }
    if (now && mend(hide, fine_in(j), room)) { if (l != half_side[shown]) turning = 1; else if (!stale) shown = hide; }
    fine = fine_in(place[shown]); mend(shown, fine, room);
    if (load && !now) mend(hide, (j >> 1) == (place[shown] >> 1) ? fine : moved == 1 ? 0 : 7, room);
}
// ---- crowns and ground: 8 steps of light, chosen for every cell where it is on the screen now
const uint8_t GLOW[98] = {4, 2, 4, 2, 6, 3, 7, 7, 6, 3, 4, 2, 4, 2, 0, 0, 4, 2, 6, 3, 7, 7, 6, 3, 4, 2, 0, 0, 0, 0, 4, 2, 5, 6, 6, 3, 5, 6, 4, 2, 0, 0, 0, 0, 4, 2, 5, 6, 5, 6, 5, 6, 4, 2, 0, 0, 0, 0, 4, 2, 4, 2, 4, 2, 4, 2, 4, 2, 0, 0, 0, 0, 0, 0, 4, 2, 4, 2, 4, 2, 0, 0, 0, 0, // step and palette of 7 cells, for a strip 0 to 5 strips away
    0, 0, 4, 2, 4, 2, 4, 2, 4, 2, 4, 2, 0, 0}; // the first strip has only palettes 0 to 2 for its first line
static uint8_t light_bank, trunk_bank; static uint16_t light_at, trunk_at;
static uint8_t open_now[2] = {160, 160}, map_next; // how free the sun is of the far trees now, for the leaves and for the grass. It glides
static void open_sun(void) {
    uint8_t h = hour >> 1, b, t, n; const uint8_t *q;
    if (++map_next > 7) map_next = 0;
    if (!(map_next & 1)) {
        t = map_next >> 1; if (t > 1) return;
        q = (const uint8_t *)(0x7000 + ((uint16_t)(h & 31) << 7) + (lake_x >> 10)); if (t) q += 64;
        BANK(OPEN_BANK + (h >> 5)); b = *q; BANK(1); n = open_now[t]; if (n < b) open_now[t] = b - n > 24 ? n + 24 : b; else open_now[t] = n - b > 24 ? n - 24 : b;
    } else {
        t = map_next >> 1; b = MAP_BANK; while (h >= 32) { h -= 32; b++; }
        q = (const uint8_t *)(0x4000 + ((uint16_t)h << 9) + ((open_now[t ? 1 : 0] >> 4) << 3)); if (t & 1) q += 128; if (t & 2) q += 256; BANK(b); copy_map(q, 0xC0 + (t << 3)); BANK(1);
    }
}
static const uint8_t ROW_SKIP[8] = {5, 4, 4, 4, 4, 3, 3, 3};
static void make_row(uint8_t r) { // while the light changes sides, only for the map that is not on show yet
    uint8_t scx = r < 3 ? 176 - tx : ground_x[r - 3] >> 8, f = scx & 7, a, b, *t = row_att[r]; row_t *q; const uint8_t *l;
    a = cells(edge, 44 - f, 23); if (half_side[turning ? !shown : shown]) { row_dark = 0; row_lit = a; row_dark2 = 23 - a; a = 0; } else { row_dark = a; row_lit = 23 - a; row_dark2 = 0; }
    q = (row_t *)(t + (((scx >> 3) - 1) & 31));
    if (r == 2) { // the sky under the leaves: its own table for every place
        uint8_t k = hour >> 2; b = SKY_BANK; while (k >= 10) { k -= 10; b++; }
        l = (const uint8_t *)(0x4000 + (uint16_t)k * 1536 + (uint16_t)(uint8_t)(lake_x >> 10) * 24 + 1 + a); if (f > 4) l--;
        BANK(b); sky_row(l, (uint8_t *)q);
    } else { l = (const uint8_t *)light_at + ROW48[r] - 2 + ROW_SKIP[f] + (a << 1); BANK(light_bank); light_row(l, (uint8_t *)q); }
    BANK(1);
    if (fly_glow && r > 2) { glow_r = r; glow_scx = scx; glow_row(t); }
    q = rows + nrows; *q = ROW_COPY[r]; nrows++;
    if (r < 3) { if (turning) { if (!shown) q[0].to_hi += 4; } else { q[1] = q[0]; q[1].to_hi += 4; nrows++; } }
}
// ---- sprites
void stamp(const uint8_t *shape, uint16_t place);
void cut_disc(const uint8_t *disc, uint8_t *to);
void ripple(const uint8_t *gaps, const uint8_t *from);
uint8_t sun_row_count, stamp_to;
static uint8_t sun_was = 255, water_was = 255, top;
static uint8_t draw_sun(void) {
    static uint8_t gap[32], moon_was; uint8_t i, p, rows, t = top - 16, moon = hour > 149;
    if (t != sun_was) {
        sun_was = t; water_was = 255; rows = 0;
        if (t <= HORIZON) { rows = HORIZON + 1 - t; if (rows > 32) rows = 32; }
        if (rows != sun_row_count || moon != moon_was) { sun_row_count = rows; moon_was = moon; cut_disc(moon ? discs + 256 : discs, sun_tiles); return 1; }
    }
    if (water == water_was) return 0;
    water_was = water; rows = SHORE - (2 * HORIZON + 1 - 16) + t + 16;
    for (i = 0, p = water; i != 32; i++) { if (++p == 5) p = 0; gap[i] = i < rows && p && (p != 2 || i < 19); }
    ripple(gap, sun_tiles + 62); return 1;
}
#define PLACE(x, y) ((uint16_t)(x) << 8 | (uint8_t)(y))
// a sprite with only its first column on the screen (167 in the list) makes the pause of its lines shorter in one emulator and not in another. So none stands there
static uint8_t clear_of_edge(uint8_t x) { return x > 142 && x < 168 && (x & 7) == 7 ? x + 1 : x; }
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att) { if ((uint8_t)o == 160) return; *o++ = y + 16; *o++ = x == 159 ? 168 : x + 8; *o++ = tile; *o++ = att; }
static void draw_sprites(void) {
    uint8_t i, t, y, x = tx - 48, *p;
    stamp_to = 0; if (hour > 140) flies(clock >> 2, ground_x[3] >> 8);
    if ((uint8_t)(x + 24) < 192) stamp(trunk_kind & 1 ? shape_trunk2 : shape_trunk, PLACE(clear_of_edge(x), 0));
    if (star) {
        i = (star << 1) + star + ((hour & 32) ? 40 : 0); y = 20 + star; o = (uint8_t *)shadow_OAM + stamp_to;
        put(i, y, T_STARB, A_STARB | 0x80); if (star > 3) put(i - 5, y - 1, T_STAR, A_STAR | 0x80); if (star > 6) put(i - 11, y - 3, T_STAR, A_STAR | 0x80);
        stamp_to = (uint8_t)o;
    }
    if (geese_x != 176) stamp(clock & 16 ? shape_geese + 9 : shape_geese, PLACE(clear_of_edge(geese_x), 24 + (geese_x >> 5)));
    if (stamp_to < 149) {
        p = (uint8_t *)shadow_OAM + stamp_to;
        for (i = 0; i != 3; i++) { y = leaf_y[i]; if (y < 140) { t = leaf_t[i]; x = leaf_x[i] + SWAY[(t >> 2) & 15] + 8; *p++ = y + 16; *p++ = x == 167 ? 168 : x; if (t & 16) { *p++ = T_LEAF2; *p++ = A_LEAF2; } else { *p++ = T_LEAF; *p++ = A_LEAF; } } }
        stamp_to = (uint8_t)p;
    }
    t = stamp_to;
    if (hour > 149) { if (top < HORIZON + 8) { stamp(shape_moon, PLACE(64, top - 16)); if (top > 2 * HORIZON - SHORE - 7) stamp(shape_moon + 17, PLACE(64, 2 * HORIZON + 1 - top - 16)); } }
    else if (top < HORIZON + 14) { stamp(shape_sun, PLACE(64, top - 16)); stamp(shape_sun + 33, PLACE(64, 2 * HORIZON + 1 - top - 16)); }
    if (stamp_to != t && stamp_to != 160 && edge > 115 && edge < 142) { // the part of the sun in the trunk's shadow only glows through the leaves. the moon isn't seen there
        uint8_t n = hour > 149 ? 2 : 4; i = cells(edge, hour > 149 ? 124 : 116, n); p = (uint8_t *)shadow_OAM + t; if (half_side[shown]) { p += i << 3; i = n - i; }
        if (hour < 141) for (; i; i--) { p[3] |= 2; p[7] |= 2; p[35] |= 2; p[39] |= 2; p += 8; }
        else for (n <<= 3; i; i--) { p[0] = 0; p[4] = 0; if ((uint8_t)(stamp_to - t) > n) { p[n] = 0; p[n + 4] = 0; } p += 8; }
    }
    if (hour > 156 && stamp_to < 129) { // the stars in open sky. one after the other goes out for a moment
        const uint8_t *q = STARS; p = (uint8_t *)shadow_OAM + stamp_to; t = STAR_OPEN[lake_x >> 10] & STAR_ON[(clock >> 3) & 31]; if (hour > 195) t &= 0x77; // two of them would stand right at the moon
        for (; t; t >>= 1) { if (t & 1) { *p++ = *q++; *p++ = *q++; *p++ = T_STAR; *p++ = A_STAR; } else q += 2; }
        stamp_to = (uint8_t)p;
    }
    clear_sprites();
}
// ---- everything the next pause needs
static uint8_t page, pal_next;
static void events_now(void) {
    uint8_t *e; page ^= 1; e = page ? events + 256 : events; e[0xFE] = 176 - tx; e[0xFF] = e[27] = shown ? 0x9F : 0x87; // e[27]: line 27 sets the map once more
    scrolls(e, (uint16_t)(uint8_t)(176 - tx) << 8 | fine, (clock >> 2) & 15);
}
static void sprite_palette(void) { // one of eight in every refresh
    uint8_t *d = job.obj, i, k = pal_next; const uint8_t *c; job.obj_at = 0x80 | (k << 3); d[0] = d[1] = 0;
    if (k == 0) { BANK(job.bank); c = (const uint8_t *)((uint16_t)job.at_hi << 8 | job.at_lo) + (dark ? 1194 : 1184); d[2] = c[0]; d[3] = c[1]; d[4] = 0; d[5] = 0; d[6] = c[2]; d[7] = c[3]; }
    else if (k == 5) { BANK(job.bank); c = (const uint8_t *)((uint16_t)job.at_hi << 8 | job.at_lo) + 1188; for (i = 2; i != 8; i++) d[i] = *c++; }
    else if (k == 2 && hour < 141) { BANK(job.bank); c = (const uint8_t *)((uint16_t)job.at_hi << 8 | job.at_lo) + 1198; d[2] = c[0]; d[3] = c[1]; d[4] = d[5] = 0; d[6] = c[2]; d[7] = c[3]; }
    else if (k == 2) { c = fly_colors; i = (clock >> 3) & 7; if (i > 3) i = 7 - i; c += i << 1; d[2] = c[0]; d[3] = c[1]; c = fly_colors + ((3 - i) << 1); d[4] = c[0]; d[5] = c[1]; d[6] = 0xFF; d[7] = 0x7F; }
    else { // the trunk in five pieces. it gets warm close to the sun
        uint8_t q = trunk_c > 48 + 80 ? trunk_c - 128 : 128 - trunk_c; q = q > 57 || dark ? 3 : q > 28 ? 2 : q > 8 ? 1 : 0;
        c = (const uint8_t *)trunk_at + q * 20 + (TRUNK_PIECE[k] << 2); BANK(trunk_bank); d[2] = c[0]; d[3] = c[1]; d[4] = c[2]; d[5] = c[3]; d[6] = d[7] = 0;
    }
    BANK(1); if (++pal_next == 8) pal_next = 0;
}
static void prepare(void) {
    uint8_t h = hour, b; uint16_t at;
    shadow_now(); ncols = nrows = 0; sun_job = draw_sun(); far_shore(); 
    at = (uint16_t)h + group[shown]; dark = 0;
    if (!waiting && !(keys & J_B)) { b = h - (hour_step > 0 ? 82 : 128); if (b < 3) { dark = 1; at = 256 + GROUPS - 1 + b; if (hour_step < 0) at += 3; } } // the sun hides for a moment
    job.bank = hour_bank[at]; at = hour_at[at]; job.at_lo = at; job.at_hi = at >> 8;
    top = sun_top[h]; h >>= 1; b = LIGHT_BANK; while (h >= 26) { h -= 26; b++; } light_bank = trunk_bank = b; light_at = 0x4000 + (uint16_t)h * 608; trunk_at = light_at + 528;
    if (rise != RISE_END) { // the colors of the first hours again, each time a little brighter
        b = rise >> 2; job.bank = trunk_bank = RISE_BANK; at = 0x4000 + (uint16_t)b * 1216; job.at_lo = at; job.at_hi = at >> 8; trunk_at = 0x4000 + RISE_END / 4 * 1216 + (uint16_t)b * 80;
    }
    fly_glow = hour > 141; job.sun = sun_job; open_sun(); draw_sprites(); 
    if (turning) { make_row(0); make_row(1); goto done; }
    if (sky_step != hour >> 2) { sky_step = hour >> 2; make_row(2); } // its new colors and its new steps belong together
    else { make_row(row_next); if (++row_next == 11) row_next = 0; }
    if (!(sun_job && ncols) && !(fly_glow && (sun_job || ncols > 2))) { make_row(row_next); if (++row_next == 11) row_next = 0; }
    if (ncols < 2 && !sun_job && !fly_glow && !stale) { make_row(row_next); if (++row_next == 11) row_next = 0; }
done:
    job.ncols = ncols; job.nrows = nrows; events_now(); job.page = page ? 0xD5 : 0xD4; sprite_palette(); 
}
static void in_the_pause(void) { while (LY_REG != 144) ; } // from its first line on: a whole column has to fit
static void first_columns(void) { // while the screen is black
    uint8_t k, n; do { ncols = 0; n = mend(shown, fine, 1); if (ncols) { col_t *c = cols; uint8_t *m = (uint8_t *)((uint16_t)c->map_hi << 8 | c->map_lo);
        in_the_pause(); R8(0x2000) = c->bank; VBK_REG = c->vbk; HDMA1_REG = c->from_hi; HDMA2_REG = c->from_lo; HDMA3_REG = c->to_hi; HDMA4_REG = c->to_lo; HDMA5_REG = 10; VBK_REG = 1; for (k = 0; k != 11; k++) { *m = c->att[k]; m += 32; } VBK_REG = 0; R8(0x2000) = 1; } } while (!n);
}
static void hold_still(void) { // Start: everything stands still, and the music goes. Start again, and all of it goes on where it was
    uint8_t loud = NR50_REG, where = NR51_REG, now, last = held, t = h_time;
    do { while (t == h_time) ; t = h_time; now = NR50_REG; if (now & 0x70) now -= 0x10; if (now & 0x07) now--; NR50_REG = now; } while (now & 0x77); // the quietest step still isn't silence
    NR51_REG = 0;
    for (;; last = now) { while (t == h_time) ; t = h_time; now = joypad(); if (now & ~last & J_START) break; if (now == (J_A | J_B | J_SELECT | J_START)) reset(); }
    held = now; NR51_REG = where; NR50_REG = loud;
}
void main(void) {
    uint8_t i, r, c, p, was; uint8_t *m, *e;
    title(); BANK(1); hour = START_HOUR; // from here to the first picture the screen is on, but every color is black
    for (i = 0; i != TILE_RUNS; i++) { const tile_run_t *q = tile_runs + i; VBK_REG = q->vbk; vmemcpy((uint8_t *)q->to, near_tiles + q->from, q->bytes); }
    VBK_REG = 0; vmemset((uint8_t *)0x9800, 0, 0x800); VBK_REG = 1; vmemset((uint8_t *)0x9800, 0, 0x800); VBK_REG = 0;
    for (r = 0; r != 11; r++) { vmemcpy((uint8_t *)ROW_MAP[r], near_map + ((uint16_t)r << 5), 32); if (r < 3) vmemcpy((uint8_t *)ROW_MAP[r] + 0x400, near_map + ((uint16_t)r << 5), 32); }
    for (c = 0; c != 21; c++) for (r = 0; r != 11; r++) { i = (c < 11 ? c : c - 11) * 11 + r; m = (uint8_t *)0x9860 + ((uint16_t)r << 5) + c; set_vram_byte(m, i); set_vram_byte(m + 0x400, i); }
    memset(sun_tiles, 0, 256); memset(mirror_tiles, 0, 256); memset(events, 0, 512); memset(&job, 0, sizeof job); memset(row_att, 0, sizeof row_att);
    for (p = 0; p != 2; p++) for (i = 0, e = events + (p ? 256 : 0); i != 45; i++, e += 4) { if (i < 5) e[2] = 176 - (trunk_x >> 8); e[0] = event_line[i + 1]; e[1] = event_kind[i]; e[3] = event_lcdc[i]; }
    shown = 0; place[0] = 0; group[0] = group_of[hour]; place[1] = 255; tx = trunk_x >> 8; shadow_now(); memset(have, 255, sizeof have);  done_at[0] = done_at[1] = 255; half_side[0] = side; fine = 0;
    memcpy(row_base, base_att, sizeof row_base);
    first_columns(); music_init(); // its voices stay silent until the first bar. The volume goes up step by step below, because one big step is heard as a click
    for (r = 0; r != 14; r++) { NR50_REG = (r >> 1) * 0x11; nrows = 0; prepare(); { row_t *q = rows; for (i = 0; i != nrows; i++, q++) { VBK_REG = 1; vmemcpy((uint8_t *)((uint16_t)q->to_hi << 8 | q->to_lo), (uint8_t *)((uint16_t)q->from_hi << 8 | q->from_lo), 32); VBK_REG = 0; } }
        in_the_pause(); OCPS_REG = job.obj_at; for (i = 0; i != 8; i++) OCPD_REG = job.obj[i]; }
    job.ncols = 0; job.sun = 1; job.ready = 1; h_event = 176; h_page = job.page; h_time = 0; was = 0;
    held = joypad(); while (LY_REG != 1) ;
    LYC_REG = 144; STAT_REG = 0x40; IF_REG = 0; IE_REG = 2; LCDC_REG = 0x87; enable_interrupts();
    for (;;) {
        while (job.ready) ;
        if (pressed & J_START) hold_still();
        if (pressed & J_SELECT) { // the player goes on while the sound part is off, so the music comes back at the right place, with its next bar
            quiet ^= 1; NR52_REG = quiet ? 0 : 0x80;
            if (!quiet) { NR51_REG = 0xFF; NR12_REG = NR22_REG = NR42_REG = 0x08; }
        }
        music_tick(); think(); prepare();
        if (rise != RISE_END) rise++;
#ifdef MEASURE
        R8(0xFF73) = LY_REG; R8(0xFF74)++; WY_REG = hour;
#endif
        was = h_time; job.ready = 1;
    }
}
