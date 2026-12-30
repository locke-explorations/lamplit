// A street with paper lanterns, and someone to light them. Plays without the light part too.
// With the light part, the lanterns, the windows and the flame on the pole give light. Seen in an emulator.
// Left and right: walk   A: light a lantern, or put it out
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"           // >>> LIGHT
#include "effects.h"         // >>> LIGHT: lights that move
#include "lanterns_light.h" // >>> LIGHT: the table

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

#define LANTERNS 5
static const uint8_t lantern_x[LANTERNS] = {6, 38, 70, 102, 136};
static const uint8_t lantern_y[LANTERNS] = {36, 41, 36, 41, 36};
static uint8_t burning[LANTERNS] = {1, 1, 0, 1, 0};
static uint8_t x = 84, face, reach; // the lamplighter, and how long the pole stays up

// >>> LIGHT: every lantern has a sprite palette of its own, and flickers like a candle, each at its own time.
// One of them in each picture is enough: a wave changes only every 4 pictures.
static void glow(void) {
    uint8_t i = clock & 7, now;
    if (i < LANTERNS) {
        now = clock + (i << 5) + i; // 33 pictures later for each
        light_mark(LIGHT_SPRITE(i, 1), light_wave(LIGHT_CANDLE, now, LIGHT_GLOW(11)));
        light_mark(LIGHT_SPRITE(i, 2), light_wave(LIGHT_CANDLE, now, LIGHT_GLOW(9)));
    } else light_mark(LIGHT_SPRITE(6, 1), light_wave(LIGHT_FIRE, clock, LIGHT_GLOW(9))); // the small flame on the pole
}

static void walk(void) {
    if (keys & J_RIGHT) { face = 0; if (x != 144) x++; }
    if (keys & J_LEFT) { face = S_FLIPX; if (x) x--; }
}

static uint8_t pole_x(void) { return face ? x - 2 : x + 10; } // in the hand in front

// The pole goes up. If a lantern hangs there, it lights, or goes out
static void light_it(void) {
    uint8_t i, tip = pole_x();
    reach = 24;
    for (i = 0; i != LANTERNS; i++) if ((uint8_t)(lantern_x[i] - tip + 15) < 23) { burning[i] ^= 1; return; }
}

static void place_sprites(void) {
    uint8_t i, px, attribute;
    next = 0;
    for (i = 0; i != LANTERNS; i++) {
        px = lantern_x[i] + ((uint8_t)(clock + (i << 4)) & 64 ? 1 : 0); // it swings one dot in the wind
        attribute = burning[i] ? i : 7;                                 // out: palette 7, grey paper
        put(px, lantern_y[i], 0, attribute);
        put(px + 8, lantern_y[i], 2, attribute);
    }
    px = pole_x();
    put(px, reach ? 50 : 82, 20, 6);
    put(px, reach ? 66 : 98, 22, 6);
    put32(x, 100, 4 + (!reach && keys & (J_LEFT | J_RIGHT) ? clock & 8 : 0), face | 5);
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
    light_set(&lanterns_light); // >>> LIGHT: hand over the table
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
        glow();
        now = joypad();
        pressed = now & ~keys;
        keys = now;
        if (pressed & J_A) light_it();
        if (reach) reach--; // the lamplighter stands still while the pole is up
        else if (!(clock & 1)) walk();
        place_sprites();
    }
}
