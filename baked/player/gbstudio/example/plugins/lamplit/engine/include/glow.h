// glow.h: baked glowing scenes inside a GB Studio game. SPDX-License-Identifier: MIT
#ifndef GLOW_H
#define GLOW_H
#include <gbdk/platform.h>
#include "bankdata.h"

// One stretch of lines whose colors change in the same way: every fourth line from first to last takes 16 new colors.
typedef struct glow_part_t {
    UBYTE first, last;          // the lines before the change. first = GLOW_NONE ends the list
    const UBYTE * colors;
    UBYTE index;                // 0xA0: palettes 4 to 7 come first, 0x80: palettes 0 to 3
    UBYTE lcdc;
    UBYTE menu;                 // 1: leave palette 7 alone
} glow_part_t;
#define GLOW_NONE 200

// What the maker exports for one scene
typedef struct glow_scene_t {
    far_ptr_t tiles;            // 360 tiles, then 360 map attributes
    UWORD n_looks;
    far_ptr_t looks[];          // 1184 bytes of colors each
} glow_scene_t;

// glow_line.s
extern UBYTE glow_on;
extern __sfr glow_bank;
extern __sfr glow_early;         // 1 while the screen fades: a line takes longer then
void glow_start(void);
void glow_next_part(const glow_part_t * part);
void glow_copy_menu(const UBYTE * colors);
#endif
