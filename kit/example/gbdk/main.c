// A small garden with a lamp, a lantern and a moth. Plays on every Game Boy Color.
// On a console with the light part, the lamp, lantern and moth really give light.
// D-pad: walk   A: lamp on or off   B: day or night
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"        // >>> LIGHT
#include "garden_light.h" // >>> LIGHT: the table, as editor.html saved it

INCBIN(tiles, "../art/tiles.bin")
INCBIN(map, "../art/map.bin")
INCBIN(attributes, "../art/attributes.bin")
INCBIN(solid, "../art/solid.bin")
INCBIN(sprites, "../art/sprites.bin")
INCBIN(palettes, "../art/palettes.bin")
INCBIN(sprite_palettes, "../art/sprite_palettes.bin")
INCBIN(night_palettes, "../art/night_palettes.bin")
INCBIN(night_sprite_palettes, "../art/night_sprite_palettes.bin")
INCBIN_EXTERN(tiles)
INCBIN_EXTERN(map)
INCBIN_EXTERN(attributes)
INCBIN_EXTERN(solid)
INCBIN_EXTERN(sprites)
INCBIN_EXTERN(palettes)
INCBIN_EXTERN(sprite_palettes)
INCBIN_EXTERN(night_palettes)
INCBIN_EXTERN(night_sprite_palettes)

#define LAMP_X 9 // the lamp is 2 by 2 tiles, here
#define LAMP_Y 7
#define BAR_Y 16 // the status bar is the last 2 rows
#define SPRITE_TILES 0xF0u

enum { DOWN, UP, RIGHT, LEFT };
static const int8_t lantern_x[4] = {8, -1, 8, 0};
// a quarter of a circle, 22 dots across
static const uint8_t quarter[17] = {0, 2, 4, 6, 8, 10, 12, 14, 16, 17, 18, 19, 20, 21, 22, 22, 22};

static uint8_t x = 84, y = 108, face, keys, pressed, clock;
static uint8_t lamp = 1, is_day, day, light;

static int8_t sine(uint8_t angle) {
    uint8_t a = (angle >> 2) & 31, v = quarter[a > 16 ? 32 - a : a];
    return angle & 128 ? -(int8_t)v : (int8_t)v;
}

static uint8_t is_solid(uint8_t px, uint8_t py) {
    return solid[(uint16_t)((py - 1) >> 3) * 20 + (px >> 3)];
}

static void set_palettes(void) {
    if (light || is_day) { // real light wants the full colors, day and night
        set_bkg_palette(0, 8, (const palette_color_t *)palettes);
        set_sprite_palette(0, 3, (const palette_color_t *)sprite_palettes);
    } else {
        set_bkg_palette(0, 8, (const palette_color_t *)night_palettes);
        set_sprite_palette(0, 3, (const palette_color_t *)night_sprite_palettes);
    }
}

// >>> LIGHT: day and night fade by changing the light that is everywhere
static void fade(void) {
    uint8_t step = (day >> 3) + 1; // small steps in the dark, larger ones in the bright
    if (is_day) day = day > 255 - step ? 255 : day + step;
    else day = day < step ? 0 : day - step;
    light_ambient(day > 9 ? day : 9, day > 12 ? day : 12, day > 26 ? day : 26); // never darker than a blue night
}

static void walk(void) {
    uint8_t nx = x, ny = y;
    if (keys & J_DOWN) { ny++; face = DOWN; }
    if (keys & J_UP) { ny--; face = UP; }
    if (!is_solid(nx - 3, ny) && !is_solid(nx + 3, ny)) y = ny;
    if (keys & J_RIGHT) { nx++; face = RIGHT; }
    if (keys & J_LEFT) { nx--; face = LEFT; }
    if (!is_solid(nx - 3, y) && !is_solid(nx + 3, y)) x = nx;
}

static void place_sprites(void) {
    move_sprite(0, x + lantern_x[face], y + 2);
    set_sprite_tile(1, SPRITE_TILES + (face == LEFT ? RIGHT : face) * 2);
    set_sprite_prop(1, face == LEFT ? S_FLIPX : 0);
    move_sprite(1, x + 4, y);
    move_sprite(2, 84 + sine(clock), 80 + sine(clock * 2 + 64) / 2);
}

void main(void) {
    uint8_t i, a;
    DISPLAY_OFF;
    set_bkg_data(0, INCBIN_SIZE(tiles) / 16, tiles);
    set_sprite_data(SPRITE_TILES, INCBIN_SIZE(sprites) / 16, sprites);
    set_bkg_tiles(0, 0, 20, 18, map);
    set_bkg_attributes(0, 0, 20, 18, attributes);

    // >>> LIGHT: the lamp and the walls share a palette, so the lamp's tiles use the second set of marks.
    for (i = 0; i != 4; i++) {
        a = attributes[(LAMP_Y + (i >> 1)) * 20 + LAMP_X + (i & 1)];
        set_bkg_attribute_xy(LAMP_X + (i & 1), LAMP_Y + (i >> 1), a | LIGHT_SECOND);
    }
    // >>> LIGHT: so does the status bar. There, every mark is PLAIN, so it stays readable at night.
    VBK_REG = VBK_ATTRIBUTES;
    fill_bkg_rect(0, BAR_Y, 20, 2, 7 | LIGHT_SECOND);
    VBK_REG = VBK_TILES;

    light = light_set(&garden_light); // >>> LIGHT: hand over the table, and remember if this console has the light part
    set_palettes();

    SPRITES_8x16;
    set_sprite_tile(0, (uint8_t)(SPRITE_TILES + 6)); // the lantern
    set_sprite_prop(0, 1);
    set_sprite_tile(2, (uint8_t)(SPRITE_TILES + 8)); // the moth
    set_sprite_prop(2, 2);
    set_sprite_tile(3, (uint8_t)(SPRITE_TILES + 6)); // the lantern in the status bar
    set_sprite_prop(3, 1 | LIGHT_SECOND); // >>> LIGHT: this one doesn't glow
    move_sprite(3, 30, 143);
    SHOW_BKG;
    SHOW_SPRITES;
    DISPLAY_ON;

    while (1) {
        vsync();
        clock++;
        if (clock & 1) fade();
        a = joypad();
        pressed = a & ~keys;
        keys = a;
        if (pressed & J_A) {
            lamp ^= 1;
            // >>> LIGHT: the lamp goes on or off by changing the marks of its two bright colors
            light_mark(LIGHT_BKG(2, 1) + LIGHT_SECOND_MARKS, lamp ? garden_light.second[2][1] : 0);
            light_mark(LIGHT_BKG(2, 2) + LIGHT_SECOND_MARKS, lamp ? garden_light.second[2][2] : 0);
        }
        if (pressed & J_B) {
            is_day ^= 1;
            if (!light) set_palettes(); // without the light part, swap to colors drawn for day or night
        }
        if (clock & 1) walk();
        place_sprites();
    }
}
