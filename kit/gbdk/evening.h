// evening.h: the light of a whole evening, from day through a pink sky to night, for GBDK.
// The table comes from the light editor ("Evening"). Compile one of these with your game, next to light.c:
//   evening.c      "Seen from above": one light for the whole screen. No interrupt
//   evening_sky.c  "Sky above a horizon": also changes the light every 8 lines. Plays both kinds of table
// Rules for evening_sky.c:
//   The STAT interrupt belongs to the sky. No add_LCD(), and no other handler for VECTOR_STAT.
//   If there are two, the build only warns: "Multiple write of 3 bytes at 0x48".
//   Call light_mark, light_set and light_ambient only right after vsync() or with interrupts off: a line change in the
//   middle of one would send its bytes to the wrong place.
//   Call evening_frame() in every picture. In a picture without it, the last band's light covers the whole screen.
// SPDX-License-Identifier: MIT
#ifndef EVENING_H
#define EVENING_H
#include <stdint.h>
// When a scene starts, after light_set. hour: 0 (day) to 31 (night). The table has to be readable here and in
// evening_frame: bank 0, or its bank switched in
void evening_start(const uint8_t *table, uint8_t hour);
// Whenever your game's clock moves. The light glides there by itself
void evening_hour(uint8_t hour);
// Once per picture, right after vsync()
void evening_frame(void);
// When the scene ends. The light stays as it is
void evening_stop(void);
#endif
