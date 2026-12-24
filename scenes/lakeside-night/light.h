// light.h: the light part for GBDK. Add light.c to your project and include this.
// On a console without the light part every function here is harmless.
// Once your game runs, call them only from your main loop or only from an interrupt handler, never from both:
// a call from one would land in the middle of a call from the other.
// SPDX-License-Identifier: MIT
#ifndef LIGHT_H
#define LIGHT_H
#include <stdint.h>

// A mark says what one palette color does with light: LIGHT_GLOW(8), LIGHT_BLOCK(10), both added together, or LIGHT_PLAIN.
#define LIGHT_GLOW(n)  ((n) << 4)  // 1 is faint, 8 a lantern, 12 a street lamp, 15 a flash
#define LIGHT_BLOCK(n) (n)         // 3 is leaves, 10 a wall. Goes up to 14
#define LIGHT_PLAIN    0x0F        // always shown in its own color: for text and menus

// Tiles and sprites with this bit set in their attribute byte use the second set of marks.
// An ordinary Game Boy Color ignores the bit.
#define LIGHT_SECOND   0x10

typedef struct {
    uint8_t second[16][4]; // marks for tiles and sprites with LIGHT_SECOND set
    uint8_t first[16][4];  // marks for everything else: background palettes 0 to 7, then sprite palettes 0 to 7
    uint8_t ambient[3];    // light that is everywhere: red, green, blue. 255, 255, 255 is full day
    uint8_t control;       // LIGHT_ON
} light_table_t;
#define LIGHT_ON 3

// Which color a mark belongs to, for light_mark(). Add LIGHT_SECOND_MARKS for the second set.
#define LIGHT_BKG(palette, color)    (0x80 + (palette) * 4 + (color))
#define LIGHT_SPRITE(palette, color) (0xA0 + (palette) * 4 + (color))
#define LIGHT_SECOND_MARKS           (-0x40)

uint8_t light_set(const light_table_t *table);             // hand over a whole table, when a scene starts. Returns 1 if the light part is there
uint8_t light_found(void);                                 // 1 if this console has the light part, 0 if not
void light_mark(uint8_t which, uint8_t mark);              // change one mark: light_mark(LIGHT_SPRITE(1, 1), LIGHT_GLOW(9))
void light_ambient(uint8_t red, uint8_t green, uint8_t blue);
void light_off(void);                                      // looks as on an ordinary console
void light_on(void);
#endif
