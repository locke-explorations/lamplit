// glow.c: the part of the glow player that runs between pictures. SPDX-License-Identifier: MIT
#pragma bank 255

#include "glow.h"

#include <string.h>

#include "system.h"
#include "vm.h"
#include "gbs_types.h"
#include "data_manager.h"
#include "fade_manager.h"
#include "interrupts.h"
#include "palette.h"
#include "scroll.h"
#include "ui.h"

#define ROWS 18
#define COLUMNS 20
#define SCREEN_CELLS (ROWS * COLUMNS)
#define FIRST_LINE 3
#define LAST_LINE 139

UBYTE glow_box[32];                     // colors of the text box: the scene's own palettes 5 to 8
static UBYTE glow_box_first;             // it starts at the top of the screen
static glow_part_t glow_parts[6];
UBYTE glow_menu_colors[32];             // 12 colors of the picture and the menu's 4

static far_ptr_t glow_scene;            // what is on the screen
static far_ptr_t glow_look;


extern UBYTE overlay_cut_scanline;

BANKREF(glow_frame)
BANKREF(glow_map)
BANKREF_EXTERN(glow_map)
// Tile numbers of the whole screen. 192 tiles are in half 0 of video memory and 168 in half 1, so that GB Studio's own
// sprites, letters and text box frame stay where they are.
#define R8(n) (UBYTE)(n), (UBYTE)(n + 1), (UBYTE)(n + 2), (UBYTE)(n + 3), (UBYTE)(n + 4), (UBYTE)(n + 5), (UBYTE)(n + 6), (UBYTE)(n + 7)
#define R64(n) R8(n), R8(n + 8), R8(n + 16), R8(n + 24), R8(n + 32), R8(n + 40), R8(n + 48), R8(n + 56)
const UBYTE glow_map[SCREEN_CELLS] = {
    R64(0), R64(64), R64(128), R64(0), R64(64), R8(128), R8(136), R8(144), R8(152), R8(160)
};

// Runs in every VBlank: which lines change which colors in the next picture? A text box is GB Studio's window.
static glow_part_t * part;
static void add_part(UBYTE first, UBYTE last, const UBYTE * colors, UBYTE index, UBYTE lcdc) {
    part->first = first;
    part->last = last;
    part->colors = colors;
    part->index = index;
    part->lcdc = lcdc;
    part->menu = 0;
    part++;
}
#define COLORS(line) ((const UBYTE *)glow_look.ptr + 64 + ((UWORD)((line) - FIRST_LINE) << 3))
#define HALF(line) (((line) & 4) ? 0x80 : 0xA0)

// A menu at the side: the picture goes on beside it, but palette 7 belongs to the menu. y: its first line
static void plan_menu(UBYTE y, UBYTE lcdc) {
    UBYTE line = ((y - 4) & 0xF8) + FIRST_LINE;             // the last change of palettes 4 to 7 before it
    if (line != FIRST_LINE) add_part(FIRST_LINE, line - 4, COLORS(FIRST_LINE), 0xA0, lcdc);
    glow_copy_menu(COLORS(line));
    memcpy(glow_menu_colors + 24, glow_box + 24, 8);
    add_part(line, line, glow_menu_colors, 0xA0, lcdc);
    if (line != LAST_LINE) {
        add_part(line + 4, LAST_LINE, COLORS(line + 4), 0x80, lcdc);
        part[-1].menu = 1;
    }
    part->first = GLOW_NONE;
}

// A text box covers whole lines: there its colors replace palettes 4 to 7.
static void plan(void) {
    UBYTE lcdc = (LCDC_REG &= ~LCDCF_BG8000), box_lcdc = lcdc, y = WY_REG, first = FIRST_LINE, cut = overlay_cut_scanline, box;

    part = glow_parts;
    glow_box_first = FALSE;
    if (y < DEVICE_SCREEN_PX_HEIGHT) {
        cut = (cut < DEVICE_SCREEN_PX_HEIGHT - 1) ? (cut | 7) : 0;
        if ((WX_REG > DEVICE_WINDOW_PX_OFFSET_X) && (y > 8) && (!cut)) {
            plan_menu(y, lcdc);
            return;
        }
        if ((WX_REG == DEVICE_WINDOW_PX_OFFSET_X) && (show_actors_on_overlay == FALSE)) box_lcdc &= ~LCDCF_OBJON;
        if (y < 4) {
            glow_box_first = TRUE;
            LCDC_REG = box_lcdc;
        } else {
            box = ((y - 4) & 0xFC) + FIRST_LINE;            // the last change before the box
            if ((cut) && (box >= (UBYTE)(cut - 4))) {       // nearly closed: no time for its colors
                add_part(FIRST_LINE, cut - 4, COLORS(FIRST_LINE), 0xA0, lcdc);
                lcdc &= ~LCDCF_WINON;
                add_part(cut, cut, COLORS(cut), 0x80, lcdc);
                add_part(cut + 4, LAST_LINE, COLORS(cut + 4), 0xA0, lcdc);
                part->first = GLOW_NONE;
                return;
            }
            if (box != FIRST_LINE) add_part(FIRST_LINE, box - 4, COLORS(FIRST_LINE), 0xA0, lcdc);
            add_part(box, box, glow_box, 0xA0, box_lcdc);
        }
        if (!cut) {
            part->first = GLOW_NONE;
            return;
        }
        // the box ends at line cut: palettes 0 to 3 come back before its last lines, palettes 4 to 7 with its end
        add_part(cut - 4, cut - 4, COLORS(cut), 0x80, box_lcdc);
        lcdc &= ~LCDCF_WINON;
        add_part(cut, cut, COLORS(cut - 4), 0xA0, lcdc);
        first = cut + 4;
    }
    if (first <= LAST_LINE) add_part(first, LAST_LINE, COLORS(first), HALF(first), lcdc);
    part->first = GLOW_NONE;
}

// The colors of the first lines come from BkgPalette, so that GB Studio's fades can write them too without a change. The
// rest of the picture gets the same fade line by line.
static void first_colors(void) NAKED {
__asm
        ld      hl, #_glow_line
        ld      a, (_fade_timer)
        or      a, a
        ld      de, #0x7FFF             ; no fade: leave every bit
        jr      z, 5$
        ld      b, a
        ld      hl, #_glow_line_faded
        ld      a, (_fade_style)
        or      a, a
        jr      nz, 2$
        ld      d, a
        ld      e, a
1$:     sla     e                       ; to white: switch bits on, from the lowest up
        rl      d
        set     0, e
        set     5, e
        set     2, d
        dec     b
        jr      nz, 1$
        jr      4$
2$:     res     4, e                    ; to black: switch bits off, from the highest down
        res     1, d
        srl     d
        rr      e
        res     4, e
        res     1, d
        dec     b
        jr      nz, 2$
        ld      a, #1
4$:     ldh     (_glow_to_black), a
        ld      a, e
        ld      (_glow_mask), a
        ld      a, d
        ld      (_glow_mask + 1), a
        ldh     a, (_glow_to_black)
        jr      6$
5$:     ld      a, #1                   ; "no fade" is a fade to black that keeps everything
6$:     push    af
        ld      a, l
        ld      (_glow_vector + 1), a
        ld      a, h
        ld      (_glow_vector + 2), a
        ld      a, #0x80
        ldh     (_BCPS_REG), a
        ld      c, #_BCPD_REG
        ld      hl, #_BkgPalette
        pop     af
        push    af
        call    10$
        ld      hl, #_BkgPalette + 32
        ld      a, (_glow_box_first)
        or      a, a
        jr      z, 7$
        ld      hl, #_glow_box
7$:     pop     af
10$:    ld      b, #16
        or      a, a
        jr      z, 12$
11$:    ld      a, (hl+)
        and     a, e
        ldh     (c), a
        ld      a, (hl+)
        and     a, d
        ldh     (c), a
        dec     b
        jr      nz, 11$
        ret
12$:    ld      a, (hl+)
        or      a, e
        ldh     (c), a
        ld      a, (hl+)
        or      a, d
        ldh     (c), a
        dec     b
        jr      nz, 12$
        ret
__endasm;
}

// Runs in every VBlank, after GB Studio's own handler
void glow_frame(void) {
    SCX_REG = SCY_REG = 0;                                  // the picture never moves
    glow_early = (fade_timer) ? 1 : 0;
    glow_bank = glow_look.bank;
    plan();
    glow_next_part(glow_parts);
    STAT_REG = STATF_LYC;
    IF_REG &= ~LCD_IFLAG;
    first_colors();
}

// Script call. Arguments: number of the look, bank and address of the scene
void glow_show(SCRIPT_CTX * THIS) OLDCALL BANKED {
    if (!_is_CGB) return;                                   // other Game Boys keep the ordinary picture

    UWORD number = *(UWORD *)VM_REF_TO_PTR(FN_ARG2);
    far_ptr_t scene, tiles, look;
    scene.bank = *(UBYTE *)VM_REF_TO_PTR(FN_ARG1);
    scene.ptr = *(void **)VM_REF_TO_PTR(FN_ARG0);
    const glow_scene_t * s = scene.ptr;

    if (number >= ReadBankedUWORD((const UBYTE *)&s->n_looks, scene.bank)) number = 0;

    if ((!glow_on) || (glow_scene.ptr != scene.ptr) || (glow_scene.bank != scene.bank)) {
        if (!glow_on) {
            memcpy(glow_box, &BkgPalette[4], sizeof(glow_box));
            if (scene_LCD_type == LCD_fullscreen) {         // a "Logo" scene uses video memory in another way
                scene_LCD_type = LCD_simple;
                remove_LCD_ISRs();
                CRITICAL {
                    add_LCD(simple_LCD_isr);
                    LYC_REG = 0;
                }
                ui_load_tiles();
            }
        }
        glow_scene = scene;
        ReadBankedFarPtr(&tiles, (const UBYTE *)&s->tiles, scene.bank);
        const UBYTE * t = tiles.ptr;
        SetBankedBkgData(0, 128, t, tiles.bank);
        SetBankedBkgData(128, 64, t + 128 * 16, tiles.bank);
        VBK_REG = VBK_BANK_1;
        SetBankedBkgData(0, 128, t + 192 * 16, tiles.bank);
        SetBankedBkgData(128, 40, t + 320 * 16, tiles.bank);
        VBK_REG = VBK_BANK_0;
        // GB Studio draws the map itself, from here on out of our numbers
        image_bank = BANK(glow_map);
        image_ptr = (void *)glow_map;
        image_attr_bank = tiles.bank;
        image_attr_ptr = (void *)(t + SCREEN_CELLS * 16);
        image_tile_width = COLUMNS;
        image_tile_height = ROWS;
        scroll_repaint();
    }

    ReadBankedFarPtr(&look, (const UBYTE *)&s->looks[number], scene.bank);
    // All of it has to be in place before the next VBlank, but interrupts must stay on: a line's colors can't wait. So this
    // starts well before the end of a picture. GB Studio's fades use these colors too, the ones at the top of the screen.
    while (LY_REG > 90) ;
    MemcpyBanked(&BkgPalette[4], look.ptr, 32, look.bank);
    MemcpyBanked(&BkgPalette[0], (UBYTE *)look.ptr + 32, 32, look.bank);
    glow_look = look;
    if (!glow_on) CRITICAL { glow_start(); }
}
