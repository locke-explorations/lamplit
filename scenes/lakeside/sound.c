// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
#pragma bank 1
#include <gb/gb.h>
#include "sound.h"
// ---- sound: a slow tune like a music box over the evening, birds while it is light, crickets when it is dark
static const uint16_t NOTE[] = {0, 1046, 1155, 1253, 1297, 1379, 1452, 1517, 1546, 1602, 1650, 1694, 1714, 1750, 1783, 1797};
// C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F#5 G5 A5 B5 C6
static const uint8_t TUNE[] = {5, 0, 8, 0, 10, 0, 12, 0, 13, 0, 0, 12, 10, 0, 0, 0,  6, 0, 8, 0, 10, 0, 13, 0, 12, 0, 0, 10, 9, 0, 0, 0,
                               4, 0, 8, 0, 9, 0, 13, 0, 15, 0, 0, 13, 12, 0, 0, 0,  5, 0, 9, 0, 10, 0, 9, 0, 8, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t BASS[] = {1, 6, 4, 5};
static uint8_t tune_t, tune_i, bird_t = 90, bird_n, cricket_t;
static uint16_t bird_f;
static const uint8_t SOFT[16] = {0x89, 0xBC, 0xDE, 0xEF, 0xFF, 0xEE, 0xDC, 0xBA, 0x87, 0x54, 0x32, 0x11, 0x00, 0x01, 0x23, 0x56};
void sound_init(void) {
    uint8_t i;
    NR52_REG = 0x80; NR51_REG = 0xDB; NR50_REG = 0x66; NR30_REG = 0;
    for (i = 0; i != 16; i++) ((volatile uint8_t *)0xFF30)[i] = SOFT[i];
    NR30_REG = 0x80;
}
void sound(void) {
    uint16_t f; uint8_t n;
    if (++tune_t == 17) {
        tune_t = 0; n = TUNE[tune_i & 63];
        if (n) { f = NOTE[n]; NR21_REG = 0x80; NR22_REG = 0x67; NR23_REG = (uint8_t)f; NR24_REG = 0x80 | (f >> 8); }
        if (!(tune_i & 7)) { f = NOTE[BASS[(tune_i >> 4) & 3]]; if (tune_i & 8) f = NOTE[BASS[(tune_i >> 4) & 3] + 4]; NR30_REG = 0x80; NR31_REG = 0; NR32_REG = 0x40; NR33_REG = (uint8_t)f; NR34_REG = 0x80 | (f >> 8); }
        else if ((tune_i & 7) == 6) NR32_REG = 0x60;
        tune_i++;
    }
    if (hour < 120) { // a bird: short sliding whistles
        if (!--bird_t) {
            if (!bird_n) { bird_n = 3 + (rnd() & 3); bird_f = 1880 + (rnd() & 63); }
            bird_n--; NR10_REG = (rnd() & 1) ? 0x16 : 0x1E; NR11_REG = 0x80; NR12_REG = 0x41; NR13_REG = (uint8_t)bird_f; NR14_REG = 0x80 | (bird_f >> 8);
            bird_t = bird_n ? 7 + (rnd() & 3) : 80 + (rnd() & 127);
        }
    } else if (hour > 150) { // a cricket: three quick pulses, a rest
        if (++cricket_t == 40) cricket_t = 0;
        if (cricket_t < 12 && !(cricket_t & 3)) { NR10_REG = 0; NR11_REG = 0x40; NR12_REG = 0x21; NR13_REG = 0xE4; NR14_REG = 0x87; }
    } else bird_t = 60;
}

