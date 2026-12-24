// game.c: the smallest game around a glowing scene, for GBDK-2020 4.5. A shows the next look, Start opens a text box.
// Build: GBDK=/path/to/gbdk sh build.sh      SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include "glow.h"
#include "scene/scene.h"

const uint16_t glow_text_colors[16] = {
    RGB(3, 3, 8), RGB(21, 21, 21), RGB(21, 21, 21), RGB(31, 31, 31), RGB(3, 3, 8), RGB(21, 21, 21), RGB(21, 21, 21), RGB(31, 31, 31),
    RGB(3, 3, 8), RGB(21, 21, 21), RGB(21, 21, 21), RGB(31, 31, 31), RGB(3, 3, 8), RGB(21, 21, 21), RGB(21, 21, 21), RGB(31, 31, 31)
};
const uint8_t letters[5][8] = {
    { 0, 0, 0, 0, 0, 0, 0, 0 }, { 0x42, 0x42, 0x42, 0x7E, 0x42, 0x42, 0x42, 0 }, { 0x7E, 0x40, 0x40, 0x7C, 0x40, 0x40, 0x7E, 0 },
    { 0x40, 0x40, 0x40, 0x40, 0x40, 0x40, 0x7E, 0 }, { 0x3C, 0x42, 0x42, 0x42, 0x42, 0x42, 0x3C, 0 }
};
const uint8_t hello[5] = { 1, 2, 3, 3, 4 };

void main(void) {
    uint8_t look = 0, keys = 0, was;
    cpu_fast();
    DISPLAY_OFF;
    glow_load(scene_tiles, BANK(scene_tiles));          // the scene's tiles, once
    glow_look(&scene_look[0]);

    VBK_REG = 1;                                        // the text box: letters in half 1, palette 0, its map at 9C00
    set_bkg_1bpp_data(0, 5, letters[0]);
    fill_win_rect(0, 0, 32, 4, 0x08);
    VBK_REG = 0;
    LCDC_REG |= LCDCF_WIN9C00;
    fill_win_rect(0, 0, 32, 4, 0);
    set_win_tiles(1, 1, 5, 1, hello);
    VBK_REG = 1;
    fill_win_rect(0, 0, 32, 4, 0x08);
    VBK_REG = 0;
    move_win(7, 200);

    glow_start(LCDCF_OBJON | LCDCF_WINON | LCDCF_WIN9C00);
    while (1) {
        vsync();
        was = keys; keys = joypad();
        if (keys & ~was & J_A) {
            if (++look == SCENE_LOOKS) look = 0;
            glow_look(&scene_look[look]);               // this is all it takes to change the light
        }
        if (keys & ~was & J_START) {
            glow_text ^= 112;                           // the box starts at line 112, or there's none
            WY_REG = glow_text ? 112 : 200;
        }
    }
}
