// Fireworks over a harbor town. Plays without the light part too.
// With the light part, the fireworks and their reflections give light. Seen in an emulator.
// Left and right: walk   A: launch
// Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
// SPDX-License-Identifier: MIT
#include <gb/gb.h>
#include <gb/cgb.h>
#include <gbdk/incbin.h>
#include <stdint.h>
#include "light.h"            // >>> LIGHT
#include "effects.h"          // >>> LIGHT: lights that move
#include "fireworks_light.h" // >>> LIGHT: the table

INCBIN(tiles, "../art/tiles.bin")
INCBIN(tiles2, "../art/tiles2.bin")
INCBIN(map, "../art/map.bin")
INCBIN(attributes, "../art/attributes.bin")
INCBIN(sprites, "../art/sprites.bin")
INCBIN(palettes, "../art/palettes.bin")
INCBIN(sprite_palettes, "../art/sprite_palettes.bin")
INCBIN(spread, "../art/spread.bin")
INCBIN_EXTERN(spread)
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

#define SHELLS 3
#define RISE 40 // a shell bursts at this time, and is gone 124 pictures later
static uint8_t time[SHELLS], shell_x[SHELLS], shell_y[SHELLS], speed[SHELLS]; // time 0: unused
static uint8_t x = 72, face, newest, wait = 40;

// >>> LIGHT: every shell has a sprite palette of its own, 0 to 2. Its colors flash when it bursts, and die away.
// Its reflection in the water uses the second set of marks, and is fainter.
static void glow(void) {
    uint8_t i = clock & 3, flash; // one shell in each picture: a wave changes only every 4 pictures
    if (i == SHELLS) return;
    flash = time[i] < RISE ? 16 : time[i] - RISE; // still rising: the wave at its usual brightness
    light_mark(LIGHT_SPRITE(i, 1), light_wave(LIGHT_FLASH, flash, LIGHT_GLOW(9)));
    light_mark(LIGHT_SPRITE(i, 2), light_wave(LIGHT_FLASH, flash, LIGHT_GLOW(7)));
    light_mark(LIGHT_SPRITE(i, 2) + LIGHT_SECOND_MARKS, light_wave(LIGHT_FLASH, flash, LIGHT_GLOW(4)));
    light_mark(LIGHT_SPRITE(i, 1) + LIGHT_SECOND_MARKS, light_wave(LIGHT_FLASH, flash, LIGHT_GLOW(5)));
}

static void walk(void) {
    if (keys & J_RIGHT) { face = 0; if (x != 148) x++; }
    if (keys & J_LEFT) { face = S_FLIPX; if (x != 4) x--; }
}

// A shell goes up from where you stand. If all three are in the air, the oldest makes room
static void launch(void) {
    uint8_t high = clock & 3, next = newest + 1;
    wait = 0;
    if (next == SHELLS) next = 0;
    if (time[next] && time[next] < RISE + 32) return; // it hasn't been seen to burst yet
    newest = next;
    time[newest] = 1;
    shell_x[newest] = x;
    shell_y[newest] = 112;
    speed[newest] = 7 + (high == 3 ? 2 : high); // how far it rises every picture, in quarters
}

static void burst(uint8_t i) {
    // eight ways out from the middle: 0 nothing, 1 far, 2 slant, 3 -far, 4 -slant
    static const uint8_t ways[16] = {1, 0, 2, 2, 0, 1, 4, 2, 3, 0, 4, 4, 0, 3, 2, 4};
    static uint8_t way[5];
    uint8_t step = (time[i] - RISE) >> 2, k, px, py, y;
    uint8_t spark = step < 12 ? 0 : step < 22 ? 2 : 4; // large sparks, then smaller ones, then dust
    way[1] = spread[step];
    way[2] = spread[step + 32];
    way[3] = -way[1];
    way[4] = -way[2];
    y = shell_y[i] + spread[step + 64]; // the whole burst sinks a little
    for (k = 0; k != 16; k += 2) {
        px = shell_x[i] + way[ways[k]];
        py = y + way[ways[k + 1]];
        put(px, py, spark, i);
        // every other spark is seen in the water. >>> LIGHT: with the fainter marks
        if (!(k & 2)) put(px, 97 + ((uint8_t)(96 - py) >> 2), spark ? spark : 2, i | LIGHT_SECOND);
    }
}

static void place_sprites(void) {
    uint8_t i;
    next = 0;
    put(x, 118, 8, face | 4); // you
    put(22, 118, 8, 4);       // and three who watch
    put(124, 118, 8, 4);
    put(132, 118, 10, 4);
    for (i = 0; i != SHELLS; i++) {
        if (!time[i]) continue;
        if (++time[i] == RISE + 124) time[i] = 0;
        else if (time[i] >= RISE) burst(i);
        else {
            shell_y[i] -= (speed[i] + (time[i] & 3)) >> 2;
            put(shell_x[i], shell_y[i], 6, i);
        }
    }
    for (i = next; i != 40; i++) move_sprite(i, 0, 0);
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
    light_set(&fireworks_light); // >>> LIGHT: hand over the table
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
        if (pressed & J_A) launch();
        if (++wait == 64) launch(); // nobody launches for a while: one goes up by itself
        if (!(clock & 1)) walk();
        place_sprites();
    }
}
