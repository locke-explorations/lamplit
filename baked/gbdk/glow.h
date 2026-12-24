// glow.h: shows a baked glowing scene on any Game Boy Color. For GBDK-2020 4.5. Add glow.s to your project and include this.
// SPDX-License-Identifier: MIT
//
// Your game keeps these promises while a scene is on the screen:
//  - cpu_fast() was called
//  - no other interrupt blocks interrupts for longer than about 60 machine cycles: use ISR_NESTED_VECTOR for a timer, or play
//    the music from your main loop. Don't use add_LCD() or stdio.h in the same program, they want the same interrupt
//  - background palettes are left alone, SCX_REG and SCY_REG stay 0, video memory is written only between two pictures
//  - at most 4 sprites side by side on one line, more make a few colors come too late
// It uses high memory FFF0 to FFFB, and no work memory.
#ifndef GLOW_H
#define GLOW_H
#include <stdint.h>

typedef struct { uint8_t bank; const uint8_t *colors; } glow_look_t;

// Copies a scene's tiles to video memory. Switch the screen off first. They use tiles 0 to 359 of half 0 with 24 left free
// (8680 to 87FF) and the map at 9800. The map at 9C00 and the tiles of half 1 stay yours.
void glow_load(const uint8_t *tiles, uint8_t bank);

// Shows a look from the next picture on. It copies nothing. Call it as often as you like, but only from your main loop.
void glow_look(const glow_look_t *look);

// Switches the screen and the interrupts on. lcdc: what else should be on, for example LCDCF_OBJON | LCDCF_WINON | LCDCF_WIN9C00
void glow_start(uint8_t lcdc);

// Gives the interrupts back. Then load your own tiles and palettes.
void glow_stop(void);

// A text box over the lower lines, drawn with the window: its first line, a multiple of 8, 56 or more. 0: none.
// It may use palettes 0 to 3. Put their 16 colors into glow_text_colors, somewhere in bank 0. Your game must have that array.
#define glow_text (*(volatile uint8_t *)0xFFFB)
extern const uint16_t glow_text_colors[16];
#endif
