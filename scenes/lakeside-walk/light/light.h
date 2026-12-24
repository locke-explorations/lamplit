/* SPDX-License-Identifier: MIT */
/* Copyright (C) 2026 locke-explorations */
/* The light part: colored light that spreads, mixes and casts soft shadows over a 160x144 Game Boy Color
   picture. Plain C99, no dependencies, integer math only.

   It gives the same picture, bit for bit, as the light block for the ModRetro Chromatic's chip.

   How a host uses it:
     light_write()   when the game writes the light table (FF79)
     light_pixel()   for each pixel the picture unit draws
     light_vblank()  when the picture is finished; the lit picture is then in light_picture()
     light_next()    when the next picture is about to start, after vertical blank */
#ifndef LIGHT_H
#define LIGHT_H
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

enum {
    LIGHT_WIDTH = 160, LIGHT_HEIGHT = 144,
    LIGHT_PIXELS = LIGHT_WIDTH * LIGHT_HEIGHT,
    /* A label names the palette color a pixel came from: background palette * 4 + color, plus 32 for a sprite,
       plus 64 if bit 4 of the tile's or sprite's attributes is set */
    LIGHT_LABELS = 128,
    /* The table, by address: 40-7F second set of marks (labels 64 and up, only while control bit 1 is set),
       80-BF first set of marks, C0-C2 ambient red, green, blue, C3 control (bit 0: light on).
       A mark is glow << 4 | cover, 0-15 each */
    LIGHT_FIRST = 0x40, LIGHT_AMBIENT = 0xC0, LIGHT_CONTROL = 0xC3,
    LIGHT_TABLE_SIZE = 132, LIGHT_SHORT_TABLE_SIZE = 68, /* short: from 80, no second set */
    LIGHT_PLAIN = 0x0F,     /* a mark: shows its own color, gives, blocks and receives no light */
    LIGHT_PRESENT = 0x4C,   /* what FF78 reads as when the light is there */
    LIGHT_FORMAT = 1,       /* what FF79 reads as */
    LIGHT_CLOCKS = 124823,  /* 29.76 ms at 4194304 Hz: how long the chip needs for one light picture */
};

typedef struct light_s light_t;

light_t *light_new(void);
void light_free(light_t *l);
void light_reset(light_t *l); /* power on: empty table, no light */

/* ---- the table */
void light_write(light_t *l, uint8_t address, uint8_t value); /* one byte, at any moment, also inside a picture */
bool light_load_table(light_t *l, const uint8_t *table, size_t size); /* a .table file: 132 or 68 bytes */
const uint8_t *light_table(const light_t *l); /* LIGHT_TABLE_SIZE bytes, from address 40 */

/* ---- the picture */
void light_pixel(light_t *l, unsigned at, uint16_t rgb15, uint8_t label);
void light_blank(light_t *l, uint16_t rgb15); /* a whole picture in one color, for a screen that is off */
void light_vblank(light_t *l);
/* At the start of line 0. Only here does the chip take up finished light and, if the light is on, start on the next.
   So a game that switches the light on during vertical blank gets the light of the picture just shown.
   clocks (4194304 Hz) since the last call */
void light_next(light_t *l, uint32_t clocks);

const uint8_t *light_picture(const light_t *l);  /* LIGHT_PIXELS * 3 bytes, red green blue, 0-63 each */
const uint16_t *light_plain(const light_t *l);   /* LIGHT_PIXELS, the colors as the game drew them */
const uint8_t *light_labels(const light_t *l);   /* LIGHT_PIXELS */
bool light_is_lit(const light_t *l);             /* false while the last picture had the light switched off */

/* The last picture again, with the present table and the light settled. Nothing else changes. */
void light_settle(const light_t *l, uint8_t *out); /* LIGHT_PIXELS * 3 bytes */

#ifdef __cplusplus
}
#endif
#endif
