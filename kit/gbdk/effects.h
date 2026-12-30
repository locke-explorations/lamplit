// effects.h: lights that move. Add effects.c to your build and include this after light.h.
// Once per picture, right after vsync(), give a lamp its mark for this moment:
//
//     light_mark(LIGHT_BKG(2, 1), light_wave(LIGHT_FIRE, clock, LIGHT_GLOW(11)));
//
// clock is a uint8_t of your own that goes up by one every picture. Two lamps with the same clock move together.
// Give each a clock of its own, such as clock + 90, and they don't.
// SPDX-License-Identifier: MIT
#ifndef EFFECTS_H
#define EFFECTS_H
#include <stdint.h>

#define LIGHT_FIRE    0 // a campfire or a torch: restless
#define LIGHT_CANDLE  1 // steady, with a small dip now and then
#define LIGHT_PULSE   2 // breathes slowly: magic, a machine, a lighthouse far away
#define LIGHT_FIREFLY 3 // glows twice, and is dark in between
#define LIGHT_FLASH   4 // a burst that dies away: fireworks, sparks. Dark from step 31 on

// The mark a lamp has at this moment. mark is the lamp at its usual brightness. What it blocks stays the same, and
// LIGHT_PLAIN and marks that give no light come back unchanged. A wave is 256 pictures long, a little over 4 seconds,
// and then starts again. It works the same on every console: only light_mark needs the light part.
uint8_t light_wave(uint8_t wave, uint8_t clock, uint8_t mark);
#endif
