// Fireflies over a meadow, and a girl with a jar. Plays without the light part too.
// With the light part, the fireflies give light. Seen in an emulator.
// D-pad: walk into fireflies to catch them   A: let them go
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"            // >>> LIGHT
#include "effects.h"          // >>> LIGHT: lights that move
#include "fireflies_light.h" // >>> LIGHT: the table

INCBIN(tiles, "../art/tiles.bin")
INCBIN(tiles2, "../art/tiles2.bin")
INCBIN(map, "../art/map.bin")
INCBIN(attributes, "../art/attributes.bin")
INCBIN(sprites, "../art/sprites.bin")
INCBIN(palettes, "../art/palettes.bin")
INCBIN(sprite_palettes, "../art/sprite_palettes.bin")
INCBIN(path, "../art/path.bin")
INCBIN_EXTERN(path)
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

#define FLIES 10
static const uint8_t home_x[FLIES] = {24, 56, 30, 78, 98, 142, 112, 50, 82, 140};
static const uint8_t home_y[FLIES] = {80, 72, 106, 104, 76, 92, 119, 121, 46, 118};
static uint8_t fly_x[FLIES], fly_y[FLIES], in_jar[FLIES];
static uint8_t x = 80, y = 80, face, jar_x, jar_y; // the girl and her jar
static uint8_t caught, rest;                       // how many are in the jar, and how long none can be caught

// >>> LIGHT: eight groups of fireflies glow one after the other: sprite palettes 2 to 5, in the first and the second set.
// Four groups in one picture, four in the next. The jar shines brighter with every firefly in it.
static void glow(void) {
    uint8_t i, second = clock & 1, later = second ? 32 : 0;
    uint8_t which = LIGHT_SPRITE(2, 1);
    if (second) which += LIGHT_SECOND_MARKS;
    for (i = 0; i != 4; i++) {
        light_mark(which, light_wave(LIGHT_FIREFLY, clock + later, LIGHT_GLOW(13)));
        later += 64;
        which += 4; // the next palette
    }
    light_mark(LIGHT_SPRITE(1, 1), caught ? LIGHT_GLOW(caught + 4) : 0);
}

static void walk(void) {
    uint8_t old_x = x, old_y = y;
    if (keys & J_RIGHT) { face = 0; if (x != 142) x++; }
    if (keys & J_LEFT) { face = S_FLIPX; if (x) x--; }
    if ((keys & J_UP) && y != 44) y--;
    if ((keys & J_DOWN) && y != 103) y++;
    if (x < 70 && y >= 62 && y < 92) { x = old_x; y = old_y; } // the pond
}

// Everyone flies home, and for two seconds none can be caught
static void open_jar(void) {
    uint8_t i;
    for (i = 0; i != FLIES; i++) in_jar[i] = 0;
    caught = 0;
    rest = 120;
}

static uint8_t closer(uint8_t from, uint8_t to) { return from < to ? from + 1 : from > to ? from - 1 : from; }

// Every firefly flies rounds near its home
static void fly(uint8_t i) {
    uint8_t later = i << 4;
    if (in_jar[i]) { fly_x[i] = jar_x; fly_y[i] = jar_y + 8; return; }
    fly_x[i] = closer(fly_x[i], home_x[i] + (int8_t)path[(uint8_t)(clock + later) >> 2]);
    fly_y[i] = closer(fly_y[i], home_y[i] + ((int8_t)path[((clock >> 1) + later) & 63] >> 1));
    if (!rest && (uint8_t)(jar_x - fly_x[i] + 6) < 13 && (uint8_t)(jar_y + 10 - fly_y[i] + 8) < 17) {
        in_jar[i] = 1;
        caught++;
        return;
    }
    // >>> LIGHT: 4 to 7 use the second set of marks
    put(fly_x[i], fly_y[i], 2 * 8 + 2, (i & 3) + 2 | (i & 4 ? LIGHT_SECOND : 0));
}

static void place_sprites(void) {
    uint8_t i;
    next = 0;
    jar_x = face ? x - 3 : x + 11;
    jar_y = y + 13;
    put(jar_x, jar_y, 2 * 8, 1);
    put32(x, y, keys & (J_LEFT | J_RIGHT | J_UP | J_DOWN) ? clock & 8 : 0, face);
    for (i = 0; i != FLIES; i++) fly(i);
    for (i = next; i != FLIES + 5; i++) move_sprite(i, 0, 0);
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
    light_set(&fireflies_light); // >>> LIGHT: hand over the table
    SPRITES_8x16;
    SHOW_BKG;
    SHOW_SPRITES;
    DISPLAY_ON;
}

void main(void) {
    uint8_t now;
    for (now = 0; now != FLIES; now++) { fly_x[now] = home_x[now]; fly_y[now] = home_y[now]; }
    start();
    while (1) {
        vsync();
        clock++;
        glow();
        now = joypad();
        pressed = now & ~keys;
        keys = now;
        if (pressed & J_A) open_jar();
        if (rest) rest--;
        if (!(clock & 1)) walk();
        place_sprites();
    }
}
