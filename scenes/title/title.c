// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The first four seconds of a cartridge: the letters of LAMPLIT light up one after the other over the lake, and the buttons stand below them.
// Any button skips it. Call title() first of all in main(). It leaves a black screen that is switched on, so the scene can come up out of the dark.
// On a console without color it shows the message that Nintendo asked for in games for the Game Boy Color only, and stays there.
//
// title_at.h, made by title.py, says where the pictures stand: 6,120 bytes of tiles, in the same bank as this program or in bank 1 if that is in bank 0
// (then choose bank 1 before you call title(), because after a restart another one may be chosen),
// and 11 sets of colors with 2,336 bytes each, 7 of them in one bank and 4 in another.
// 0 to 7: that many letters burn. 8 to 10: all of it goes out.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <stdint.h>
#include <string.h>
#include "title.h"
#include "title_at.h"

#define R8(a) (*(volatile uint8_t *)(a))
uint8_t title_bank;                         // the bank this program and the tiles are in: title.s switches back to it
#define LETTER 7                            // refreshes from one letter to the next
#define STAY 170                            // refreshes with all of them lit
void title_frame(uint8_t bank, const uint8_t *colors);      // title.s: one refresh with the colors of one picture
static const uint16_t NOTE[7] = {TITLE_NOTES};
static const uint8_t FONT[] = {TITLE_FONT};                 // 8 bytes for each letter of the message that is used
static const uint8_t MESSAGE[] = {TITLE_MESSAGE};           // for each line: row, column, letters, 255. Another 255 ends it

static void other_console(void) {
    const uint8_t *m = MESSAGE; uint8_t *to; uint16_t i;
    DISPLAY_OFF; VBK_REG = 0; NR52_REG = 0;
    for (i = 0, to = (uint8_t *)0x8000; i != 16; i++) *to++ = 0;                // tile 0 is empty
    for (i = 0; i != sizeof FONT; i++) { *to++ = FONT[i]; *to++ = FONT[i]; }
    memset((uint8_t *)0x9800, 0, 1024);
    while (*m != 255) { to = (uint8_t *)0x9800 + ((uint16_t)m[0] << 5) + m[1]; for (m += 2; *m != 255; m++) *to++ = *m; m++; }
    BGP_REG = 0xE4; SCX_REG = SCY_REG = 0; LCDC_REG = 0x91; IE_REG = 0;
    for (;;) ;
}
static void pause_begins(void) { while (LY_REG == 144) ; while (LY_REG != 144) ; }
static void one_color(uint8_t level) {      // the whole screen in one gray, 31 is white
    uint16_t v = level | (uint16_t)level << 5 | (uint16_t)level << 10; uint8_t i;
    pause_begins(); BCPS_REG = 0x80; for (i = 0; i != 32; i++) { BCPD_REG = (uint8_t)v; BCPD_REG = v >> 8; }
}
static uint8_t was;
static uint8_t show(uint8_t look, uint8_t refreshes) {      // 1: a button was pressed
    uint8_t now, hit;
    do {
        title_frame(look < 7 ? TITLE_BANK_A : TITLE_BANK_B, look < 7 ? (const uint8_t *)TITLE_AT_A + look * 2336U : (const uint8_t *)TITLE_AT_B + (look - 7) * 2336U);
        now = joypad(); hit = now & ~was; was = now; if (hit) return 1;
    } while (--refreshes);
    return 0;
}
static void ring(uint8_t i) {               // two voices in turns, so that a note rings on into the next one
    uint16_t f = NOTE[i];
    if (i & 1) { NR21_REG = 0x80; NR22_REG = 0x64; NR23_REG = (uint8_t)f; NR24_REG = 0x80 | (f >> 8); }
    else { NR10_REG = 0; NR11_REG = 0x80; NR12_REG = 0x64; NR13_REG = (uint8_t)f; NR14_REG = 0x80 | (f >> 8); }
}
void title(void) {
    uint8_t r, c, i; uint16_t n; const uint8_t *tiles = (const uint8_t *)TITLE_TILES;
    if (_cpu != CGB_TYPE) other_console();
    title_bank = TITLE_BANK;
    disable_interrupts(); DISPLAY_OFF; cpu_fast(); IE_REG = 0; SCX_REG = SCY_REG = 0;
    // 256 tiles in the first half of video memory, 104 in the second. The console's start left the screen white, and it stays white meanwhile
    VBK_REG = 1; memcpy((uint8_t *)0x8000, tiles + 4096, 1664); for (r = 0, n = 0; r != 18; r++, n += 20) memcpy((uint8_t *)0x9800 + ((uint16_t)r << 5), tiles + 5760 + n, 20);
    for (n = 256; n != 360; n++) { r = n / 20; c = n % 20; R8(0x9800 + ((uint16_t)r << 5) + c) |= 8; }
    VBK_REG = 0; memcpy((uint8_t *)0x8000, tiles, 4096);
    for (r = 0, i = 0; r != 18; r++) for (c = 0; c != 20; c++) R8(0x9800 + ((uint16_t)r << 5) + c) = i++;
    memset((uint8_t *)0xFE00, 0, 160); OCPS_REG = 0x80; for (i = 0; i != 64; i++) OCPD_REG = 0;
    BCPS_REG = 0x80; for (i = 0; i != 64; i++) BCPD_REG = 0xFF;
    LCDC_REG = 0x91; was = joypad();
    for (i = 30; i != 254; i -= 2) one_color(i);
    NR52_REG = 0x80; NR50_REG = 0x55; NR51_REG = 0xFF;
    if (show(0, 20)) goto out;
    for (i = 0; i != 7; i++) { ring(i); if (show(i + 1, LETTER)) goto out; }
    show(7, STAY);
out:
    for (i = 0; i != 12; i++) { if (!(i & 1)) NR50_REG = (5 - (i >> 1)) * 0x11; show(8 + (i >> 2), 1); } // the notes fade with the picture
    NR52_REG = 0; one_color(0);
}
