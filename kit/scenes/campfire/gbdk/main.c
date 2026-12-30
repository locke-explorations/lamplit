// A campfire in a clearing. Plays without the light part too.
// With the light part, the flames, the sparks and the moon give light. Seen in an emulator.
// Left and right: walk   A: put wood on the fire
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"           // >>> LIGHT
#include "effects.h"         // >>> LIGHT: lights that move
#include "campfire_light.h" // >>> LIGHT: the table

INCBIN(tiles, "../art/tiles.bin")
INCBIN(tiles2, "../art/tiles2.bin")
INCBIN(map, "../art/map.bin")
INCBIN(attributes, "../art/attributes.bin")
INCBIN(sprites, "../art/sprites.bin")
INCBIN(palettes, "../art/palettes.bin")
INCBIN(sprite_palettes, "../art/sprite_palettes.bin")
INCBIN_EXTERN(tiles)
INCBIN_EXTERN(tiles2)
INCBIN_EXTERN(map)
INCBIN_EXTERN(attributes)
INCBIN_EXTERN(sprites)
INCBIN_EXTERN(palettes)
INCBIN_EXTERN(sprite_palettes)

#define SPRITES 0xC0u // sprites: 8 by 16 dots, their tiles stand at the end of video memory bank 1

static uint8_t keys, pressed, clock, next; // next: the next free sprite

// One 8 by 16 sprite. x and y are its corner on the screen
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t attributes) {
    set_sprite_tile(next, SPRITES + tile);
    set_sprite_prop(next, attributes | S_BANK);
    move_sprite(next, x + 8, y + 16);
    next++;
}

// A picture of 16 by 32 dots, from four sprites
static void put32(uint8_t x, uint8_t y, uint8_t tile, uint8_t attributes) {
    uint8_t left = attributes & S_FLIPX ? x + 8 : x, right = attributes & S_FLIPX ? x : x + 8;
    put(left, y, tile, attributes);
    put(left, y + 16, tile + 2, attributes);
    put(right, y, tile + 4, attributes);
    put(right, y + 16, tile + 6, attributes);
}

static const uint8_t sway[16] = {0, 1, 2, 3, 3, 4, 4, 4, 3, 3, 2, 1, 1, 0, 0, 0};
static uint8_t x = 46, face, fed; // the camper, and how long the fire still burns high

// >>> LIGHT: the three colors of the flames flicker. After you add wood they are brighter for a while.
static void fire(void) {
    uint8_t i, extra = fed >= 40 ? LIGHT_GLOW(1) : 0;
    for (i = 1; i != 4; i++) light_mark(LIGHT_SPRITE(0, i), light_wave(LIGHT_FIRE, clock, campfire_light.first[8][i] + extra));
}

static void walk(void) {
    if ((keys & J_RIGHT) && x != 144) { x++; face = 0; }
    if ((keys & J_LEFT) && x) { x--; face = S_FLIPX; }
}

static void place_sprites(void) {
    uint8_t i, high, phase = 0, picture;
    next = 0;
    // the camper walks in front of the fire, so they throw a long shadow
    put32(x, 102, 5 * 8 + (keys & (J_LEFT | J_RIGHT) ? clock & 8 : 0), face | 1);
    for (i = fed ? 5 : 2; i; i--) { // sparks rise and sway
        high = (uint8_t)(clock * 2 + phase) >> 2;
        put(77 + ((phase >> 4) & 7) + sway[high & 15], 102 - high, 7 * 8, 2);
        phase += 73;
    }
    if (fed >= 40) picture = 3 + ((clock >> 3) & 1); // the big fire
    else picture = (clock >> 3) & 3, picture = picture == 3 ? 1 : picture;
    put32(76, 90, picture * 8, 0);
    for (i = next; i != 14; i++) move_sprite(i, 0, 0);
}

static void start(void) {
    DISPLAY_OFF;
    LCDC_REG |= LCDCF_BG8000; // the background's tiles 0 to 255 stand at 0x8000, as for sprites
    set_bkg_data(0, INCBIN_SIZE(tiles) / 16, tiles);
    VBK_REG = 1; // bank 1: more tiles, and the sprites
    set_bkg_data(0, INCBIN_SIZE(tiles2) / 16, tiles2);
    set_sprite_data(SPRITES, INCBIN_SIZE(sprites) / 16, sprites);
    VBK_REG = 0;
    set_bkg_tiles(0, 0, 20, 18, map);
    set_bkg_attributes(0, 0, 20, 18, attributes);
    set_bkg_palette(0, 8, (const palette_color_t *)palettes);
    set_sprite_palette(0, 8, (const palette_color_t *)sprite_palettes);
    light_set(&campfire_light); // >>> LIGHT: hand over the table
    SPRITES_8x16;
    SHOW_BKG;
    SHOW_SPRITES;
    DISPLAY_ON;
}

void main(void) {
    uint8_t now;
    start();
    while (1) {
        vsync();
        clock++;
        fire();
        now = joypad();
        pressed = now & ~keys;
        keys = now;
        if (pressed & J_A) fed = 240; // the fire burns high for 4 seconds
        if (fed) fed--;
        if (!(clock & 1)) walk();
        place_sprites();
    }
}
