// evening_sky.c: "Sky above a horizon" for GBDK: a light of its own for every 8 lines. See evening.h.
// Compile it in place of evening.c, next to light.c, in bank 0. It has the same functions and also plays
// a "Seen from above" table, so a game can have both kinds of scene.
// The STAT interrupt belongs to the sky: this file puts its own handler at $48. Don't use add_LCD() or another
// ISR_VECTOR(VECTOR_STAT, ...), and keep LCD_IFLAG if you call set_interrupts() while a sky is on.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/isr.h>
#include "light.h"
#include "evening.h"

#define SKY_BYTES 54 // 18 bands of 8 lines, red green blue
#define SKY_PART  18 // a third of them glides in every picture

static const uint8_t *evening_table, *evening_target;
static const uint8_t *evening_at;      // the light of the next band
static uint8_t evening_now[SKY_BYTES]; // the light on the screen now
static uint8_t evening_size;           // bytes for one hour: 3 or 54
static uint8_t evening_part;           // which bytes glide next

// The STAT interrupt: the light of the next 8 lines.
static void evening_line(void) __naked {
    __asm
    push af
    push hl
    ld   hl, #_evening_at
    ld   a, (hl+)
    ld   h, (hl)
    ld   l, a
    ld   a, #0xC0
    ldh  (0x78), a
    ld   a, (hl+)
    ldh  (0x79), a
    ld   a, (hl+)
    ldh  (0x79), a
    ld   a, (hl+)
    ldh  (0x79), a
    ld   a, l
    ld   (_evening_at), a
    ld   a, h
    ld   (_evening_at + 1), a
    ldh  a, (_LYC_REG)
    add  a, #8
    cp   a, #144
    jr   c, 1$
    ld   a, #0xFF           ; that was the last one
1$:
    ldh  (_LYC_REG), a
    pop  hl
2$:                         ; GBDK waits for video memory, then writes to it. If this came in between, give it back open
    ldh  a, (_STAT_REG)
    and  a, #2
    jr   nz, 2$
    pop  af
    reti
    __endasm;
}
ISR_VECTOR(VECTOR_STAT, evening_line)

void evening_hour(uint8_t hour) {
    const uint8_t *p = evening_table;
    if (!p) return;
    p++;
    for (hour &= 31; hour; hour--) p += evening_size;
    evening_target = p;
}

void evening_start(const uint8_t *table, uint8_t hour) {
    uint8_t i;
    evening_table = 0;
    if (!light_found()) return;
    evening_table = table;
    evening_size = table[0] == 1 ? 3 : SKY_BYTES;
    evening_part = 0;
    evening_hour(hour);
    for (i = 0; i != evening_size; i++) evening_now[i] = evening_target[i]; // no glide into the first picture
    if (evening_size == 3) return;
    LYC_REG = 0xFF; // no line until evening_frame() says so
    __asm
    ld   hl, #_STAT_REG
    set  6, (hl)
    ld   hl, #_IF_REG
    res  1, (hl)
    ld   hl, #_IE_REG
    set  1, (hl)
    __endasm;
}

void evening_frame(void) {
    const uint8_t *to;
    uint8_t *now, n, v;
    if (!evening_table) return;
    light_ambient(evening_now[0], evening_now[1], evening_now[2]);
    to = evening_target;
    now = evening_now;
    n = 3;
    if (evening_size != 3) {
        evening_at = evening_now + 3;
        LYC_REG = 8;
        n = evening_part;
        to += n;
        now += n;
        n += SKY_PART;
        evening_part = n == SKY_BYTES ? 0 : n;
        n = SKY_PART;
    }
    do { // every byte takes one step toward the hour
        v = *to++;
        if (*now < v) ++*now;
        else if (*now > v) --*now;
        now++;
    } while (--n);
}

void evening_stop(void) {
    if (!evening_table) return;
    evening_table = 0;
    if (evening_size == 3) return;
    __asm
    ld   hl, #_IE_REG
    res  1, (hl)
    ld   hl, #_STAT_REG
    res  6, (hl)
    __endasm;
}
