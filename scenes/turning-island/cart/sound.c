// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// A small piece for the island, written for this cartridge: a melody like a music box, broken chords, a soft bass, and water.
#include <gb/gb.h>
#include <stdint.h>
#include "data.h"
#include "sound.h"
#define BEAT 17                     // refreshes for an eighth note
static uint8_t t, eighth, bar, on = 1, held, lap; static const uint8_t *m;
static const uint8_t WAVE[16] = {0x8A, 0xBC, 0xDE, 0xEF, 0xFF, 0xEE, 0xDC, 0xBA, 0x87, 0x54, 0x32, 0x11, 0x00, 0x11, 0x23, 0x56};
static const uint8_t STEPS[8] = {0, 2, 3, 4, 3, 2, 3, 2}; // of the chord: root, third, fifth, octave, tenth
void sound_init(void) {
    uint8_t i; NR52_REG = 0x80; NR50_REG = 0x77; NR51_REG = 0xFD;
    NR30_REG = 0; for (i = 0; i != 16; i++) ((volatile uint8_t *)0xFF30)[i] = WAVE[i];
    NR10_REG = 0; t = 0; eighth = 0; bar = 0; m = melody; held = 1;
}
void sound_switch(void) { on ^= 1; if (!on) { NR12_REG = 0; NR22_REG = 0; NR30_REG = 0; } }
void sound(void) {
    const uint8_t *c; uint16_t f; uint8_t n;
    if (!--lap) { lap = 211; NR41_REG = 0; NR42_REG = 0x0F; NR43_REG = 0x61; NR44_REG = 0x80; }  // a wave comes in
    else if (lap == 112) { NR42_REG = 0x26; NR43_REG = 0x62; NR44_REG = 0x80; }                    // and goes out
    if (t) { t--; return; }
    t = BEAT - 1; c = chords + (uint16_t)bar * 5;
    if (on) {
        n = c[STEPS[eighth]]; f = pitch[n + 12]; NR21_REG = 0x40; NR22_REG = eighth ? 0x52 : 0x62; NR23_REG = f; NR24_REG = 0x80 | (f >> 8);
        if (!(eighth & 3)) { f = pitch[c[eighth ? 2 : 0] + 12]; NR30_REG = 0x80; NR31_REG = 0; NR32_REG = 0x40; NR33_REG = f; NR34_REG = 0x80 | (f >> 8); }
    }
    if (!--held) {
        if (*m == 0xFF) m = melody;
        n = *m++; held = *m++;
        if (on && n) { f = pitch[n]; NR11_REG = 0x80; NR12_REG = 0xA4; NR13_REG = f; NR14_REG = 0x80 | (f >> 8); }
    }
    if (++eighth == 8) { eighth = 0; if (++bar == 16) bar = 0; }
}
