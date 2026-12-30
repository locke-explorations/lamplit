// light.h: the light part for GBDK. Add light.c to your project and include this.
// On a console without the light part every function here is harmless.
// Once your game runs, call them only from your main loop or only from an interrupt handler, never from both:
// a call from one would land in the middle of a call from the other.
// SPDX-License-Identifier: MIT
#ifndef LIGHT_H
#define LIGHT_H
#include <stdint.h>

// A mark says what one palette color does with light: LIGHT_GLOW(8), LIGHT_BLOCK(10), both added together, or LIGHT_PLAIN.
#define LIGHT_GLOW(n)  ((uint8_t)((n) << 4)) // 1 is faint, 8 a lantern, 12 a street lamp, 15 a flash
#define LIGHT_BLOCK(n) (n)         // 3 is leaves, 10 a wall. Goes up to 14
#define LIGHT_PLAIN    0x0F        // always shown in its own color: for text and menus

// Tiles and sprites with this bit set in their attribute byte use the second set of marks.
// An ordinary Game Boy Color ignores the bit.
#define LIGHT_SECOND   0x10

typedef struct {
    uint8_t second[16][4]; // marks for tiles and sprites with LIGHT_SECOND set
    uint8_t first[16][4];  // marks for everything else: background palettes 0 to 7, then sprite palettes 0 to 7
    uint8_t ambient[3];    // light that is everywhere: red, green, blue. 255, 255, 255 is full day
    uint8_t control;       // LIGHT_ON_TWO (LIGHT_ON) for two-set scenes, LIGHT_ON_ONE for one-set scenes
} light_table_t;
#define LIGHT_OFF_ONE 0    // light off, first set only
#define LIGHT_ON_ONE  1    // light on, first set only
#define LIGHT_OFF_TWO 2    // light off, keep second set enabled (pause a two-set scene without clearing bit 1)
#define LIGHT_ON_TWO  3    // light on, second set enabled
#define LIGHT_ON      3    // kept for v1.0 compatibility (same as LIGHT_ON_TWO)

// Which color a mark belongs to, for light_mark(). Add LIGHT_SECOND_MARKS for the second set.
#define LIGHT_BKG(palette, color)    ((uint8_t)(0x80 + (palette) * 4 + (color)))
#define LIGHT_SPRITE(palette, color) ((uint8_t)(0xA0 + (palette) * 4 + (color)))
#define LIGHT_SECOND_MARKS           (-0x40)

uint8_t light_set(const light_table_t *table);             // hand over a whole table, when a scene starts. Returns 1 if the light part is there (format 1)
uint8_t light_set_one(const uint8_t *table68);             // the same for a 68-byte table with one set of marks
uint8_t light_found(void);                                 // 1 if $FF78 == $4C and $FF79 == $01 (format 1), 0 otherwise
void light_mark(uint8_t which, uint8_t mark);              // change one mark: light_mark(LIGHT_SPRITE(1, 1), LIGHT_GLOW(9))
void light_ambient(uint8_t red, uint8_t green, uint8_t blue);
void light_control(uint8_t control);                       // write $C3: LIGHT_OFF_ONE, LIGHT_ON_ONE, LIGHT_OFF_TWO, or LIGHT_ON_TWO
void light_off(void);                                      // writes $00 (clears bit 1; for two-set pause use light_control(LIGHT_OFF_TWO))
void light_on(void);                                       // writes LIGHT_ON ($03; for one-set scenes use light_control(LIGHT_ON_ONE))
#endif
