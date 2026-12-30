// Sunset over the sea, with a lighthouse. Plays without the light part too.
// With the light part, the sun, its path on the water, the stars and the lamp give light. Seen in an emulator.
// Left and right: turn the clock   A: the lighthouse
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"         // >>> LIGHT
#include "effects.h"       // >>> LIGHT: lights that move
#include "sunset_light.h" // >>> LIGHT: the table
#include "evening.h"        // >>> LIGHT
#include "sunset_evening.h" // >>> LIGHT: the evening, 32 hours from day to night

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

static uint8_t hour = 10, wait, back, lamp, sun = 16 + 3 * 10; // hour: 0 is day, 31 is night. back: the clock runs backwards. sun: how far down it stands

// >>> LIGHT: how bright the sun, its path on the water and the stars are: one mark for every two hours
static const uint8_t sun_glow[16] = {0, 0, 0, 0, 0x10, 0x10, 0x20, 0x20, 0x20, 0x30, 0x30, 0x20, 0, 0, 0, 0};
static const uint8_t path_glow[16] = {0, 0, 0, 0, 0x10, 0x10, 0x20, 0x20, 0x20, 0x30, 0x30, 0x20, 0x10, 0, 0, 0};
static const uint8_t star_glow[16] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x10, 0x10, 0x20, 0x20, 0x30, 0x30};
static void glow(void) {
    uint8_t two = hour >> 1, mark = sun_glow[two];
    light_mark(LIGHT_SPRITE(0, 1), mark);
    light_mark(LIGHT_SPRITE(0, 2), mark);
    light_mark(LIGHT_BKG(3, 3), path_glow[two]); // steady: on so much water a flicker would blink
    light_mark(LIGHT_BKG(0, 3), star_glow[two]);
    mark = light_wave(LIGHT_PULSE, clock, LIGHT_GLOW(8)); // the lamp of the lighthouse
    light_mark(LIGHT_SPRITE(1, 1), mark);
    light_mark(LIGHT_SPRITE(1, 2), mark);
}

// Left and right turn the clock back and forth. Leave it alone, and it goes from day to night and back by itself
static void time(void) {
    uint8_t pictures = 40; // for each hour
    if (keys & J_RIGHT) { back = 0; pictures = 8; }
    else if (keys & J_LEFT) { back = 1; pictures = 8; }
    if (++wait < pictures) return;
    wait = 0;
    if (hour == (back ? 0 : 31)) { back ^= 1; return; }
    if (back) hour--; else hour++;
    evening_hour(hour); // >>> LIGHT: the light glides to the new hour
}

static void place_sprites(void) {
    uint8_t i, now = 16 + hour * 3; // the sun glides to its place for this hour. After hour 24 it is behind the sea
    if (!(clock & 3)) { if (sun < now) sun++; else if (sun > now) sun--; }
    next = 0;
    if (sun < 90) for (i = 0; i != 3; i++) {
        put(40 + i * 8, sun, i * 4, 0);
        put(40 + i * 8, sun + 16, i * 4 + 2, 0);
    }
    if (((hour >> 4) ^ lamp) & 1) put(141, 17, 12, 1); // the lamp lights by itself at hour 16. A changes that
    if (hour < 18) { // two gulls, until dusk
        put(clock, 34, clock & 16 ? 16 : 14, 1);
        put(clock - 14, 41, clock & 16 ? 16 : 14, 1);
    }
    for (i = next; i != 9; i++) move_sprite(i, 0, 0);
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
    light_set(&sunset_light); // >>> LIGHT: hand over the table
    evening_start(sunset_evening, hour); // >>> LIGHT: the evening starts at that hour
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
        evening_frame(); // >>> LIGHT: the light of the hour, in 18 bands from the sky down to the sea
        clock++;
        glow();
        now = joypad();
        pressed = now & ~keys;
        keys = now;
        if (pressed & J_A) lamp ^= 1; // the lighthouse
        time();
        place_sprites();
    }
}
