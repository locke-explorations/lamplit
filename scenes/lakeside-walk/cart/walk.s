; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; walk.s: what the walk has to do in every refresh and C would do too slowly
    .module walk
    .globl _row_dark, _row_lit, _row_dark2, _att_or, _ground_x, _WAVE, _GLOW, _SWAY, _FLIES, _FLY_SPRITE, _stamp_to, _glow_r, _glow_scx
    .area _CODE

; void light_row(const uint8_t *light, uint8_t *to): palettes for 23 cells of a row, first row_dark cells in the shadow, then row_lit cells from the
; table (two bytes a cell), then row_dark2 in the shadow. Tile bits come from the same place 512 bytes further. A row has 32 cells and wraps
_light_row::
    ld h, b
    ld l, c
    ld a, (_row_dark)
    ld b, a
    call 1$
    ld a, (_row_lit)
    or a, a
    jr z, 4$
    ld b, a
2$: ld a, (de)                      ; through the map for how free the sun is now
    inc de
    inc de
    ld c, a
    ldh a, (c)
    set 1, h
    or a, (hl)
    res 1, h
    ld (hl), a
    inc l
    ld a, l
    and a, #31
    jr z, 5$
3$: dec b
    jr nz, 2$
4$: ld a, (_row_dark2)
    ld b, a
1$: ld a, b
    or a, a
    ret z
6$: set 1, h
    ld a, (hl)
    res 1, h
    ld (hl), a
    inc l
    ld a, l
    and a, #31
    jr z, 7$
8$: dec b
    jr nz, 6$
    ret
5$: ld a, l
    sub a, #32
    ld l, a
    jr 3$
7$: ld a, l
    sub a, #32
    ld l, a
    jr 8$

; void sky_row(const uint8_t *light, uint8_t *to): the same for the sky under the leaves, one byte a cell and no map
_sky_row::
    ld h, b
    ld l, c
    ld a, (_row_dark)
    ld b, a
    call 1$
    ld a, (_row_lit)
    or a, a
    jr z, 4$
    ld b, a
2$: ld a, (de)
    inc de
    set 1, h
    or a, (hl)
    res 1, h
    ld (hl), a
    inc l
    ld a, l
    and a, #31
    jr z, 5$
3$: dec b
    jr nz, 2$
4$: ld a, (_row_dark2)
    ld b, a
1$: ld a, b
    or a, a
    ret z
6$: set 1, h
    ld a, (hl)
    res 1, h
    ld (hl), a
    inc l
    ld a, l
    and a, #31
    jr z, 7$
8$: dec b
    jr nz, 6$
    ret
5$: ld a, l
    sub a, #32
    ld l, a
    jr 3$
7$: ld a, l
    sub a, #32
    ld l, a
    jr 8$

; void copy_map(const uint8_t *from, uint8_t to): 8 bytes to 0xFF00 + to
_copy_map::
    ld h, d
    ld l, e
    ld c, a
    .rept 8
    ld a, (hl+)
    ldh (c), a
    inc c
    .endm
    ret

; void glow_row(uint8_t *row): the light of the fireflies on one strip of ground, row glow_r with scroll glow_scx. 7 cells around every fly that is near enough.
; a cell changes only if it gets brighter
_glow_row::
    ld a, e
    ldh (0xE0), a
    ld a, d
    ldh (0xE1), a
    ld a, (_glow_r)
    ldh (0xE2), a
    ld a, (_glow_scx)
    ldh (0xE3), a
    ld hl, #0xD8C0
1$: ldh a, (0xE2)
    ld b, a
    ld a, (hl+)
    sub a, b
    jr nc, 2$
    cpl
    inc a
2$: bit 1, l
    jr nz, 15$
    add a, #4                       ; every second fly is a single dot: a small, dim glow, as if it were four strips further away
15$:
    cp a, #6
    jr c, 4$
    inc l
3$: ld a, l
    cp a, #0xD0
    jr nz, 1$
    ret
4$: ld c, a                         ; how many strips away, times 14
    ld a, b
    cp a, #3
    jr nz, 5$
    ld c, #6                        ; the first strip has its own steps
5$: ld a, c
    add a, a
    ld b, a
    add a, a
    add a, a
    add a, a
    sub a, b
    add a, #<_GLOW
    ld e, a
    ld a, #>_GLOW
    adc a, #0
    ld d, a
    ldh a, (0xE3)                   ; first cell: (x + scroll) / 8 - 3
    add a, (hl)
    inc l
    push hl
    rrca
    rrca
    rrca
    and a, #31
    sub a, #3
    and a, #31
    ld l, a
    ldh a, (0xE0)
    add a, l
    ld l, a
    ldh a, (0xE1)
    ld h, a
    ld b, #7
11$: ld a, (de)
    inc de
    or a, a
    jr z, 13$
    ld c, a
    ld a, (hl)                      ; palette to step: twice the palette, 7 less from 8 on
    and a, #7
    add a, a
    cp a, #8
    jr c, 12$
    sub a, #7
12$: cp a, c
    jr nc, 13$
    set 1, h
    ld a, (de)
    or a, (hl)
    res 1, h
    ld (hl), a
13$: inc de
    inc l
    ld a, l
    and a, #31
    jr nz, 14$
    ld a, l
    sub a, #32
    ld l, a
14$: dec b
    jr nz, 11$
    pop hl
    jr 3$

; void flies(uint8_t t, uint8_t scroll): 8 fireflies into the sprite list and into the list for glow_row
_flies::
    ldh (0xE4), a
    ld a, e
    cpl
    inc a
    ldh (0xE5), a
    ld de, #0xC000
    ld c, #0
1$: ldh a, (0xE4)
    ld b, a
    and a, #63
    cp a, #46
    jr nc, 5$
    srl b
    ld a, b
    and a, #15
    add a, #<_SWAY
    ld l, a
    ld a, #>_SWAY
    adc a, #0
    ld h, a
    ldh a, (0xE5)
    add a, (hl)
    ldh (0xE6), a
    ld a, b
    rrca
    and a, #15
    add a, #<_SWAY
    ld l, a
    ld a, #>_SWAY
    adc a, #0
    ld h, a
    ld b, (hl)
    ld a, c
    add a, #<_FLIES
    ld l, a
    ld a, #>_FLIES
    adc a, #0
    ld h, a
    ldh a, (0xE6)
    add a, (hl)
    ldh (0xE6), a                   ; x
    inc hl
    ld a, (hl)
    add a, b
    ld b, a                         ; y
    add a, #16
    ld (de), a
    inc e
    ldh a, (0xE6)
    add a, #8
    cp a, #167                      ; not with only one column on the screen
    jr nz, 7$
    inc a
7$: ld (de), a
    inc e
    ld hl, #_FLY_SPRITE
    bit 1, c
    jr z, 2$
    inc hl
    inc hl
2$: ld a, (hl+)
    ld (de), a
    inc e
    ld a, (hl)
    ld (de), a
    inc e
    ld a, c
    add a, #0xC0
    ld l, a
    ld h, #0xD8
    ld a, b
    sub a, #100
    srl a
    srl a
    ld (hl+), a
    ldh a, (0xE6)
    ld (hl), a
    jr 6$
5$: ld a, c
    add a, #0xC0
    ld l, a
    ld h, #0xD8
    ld (hl), #0x80
6$: ldh a, (0xE4)
    add a, #22
    ldh (0xE4), a
    inc c
    inc c
    ld a, c
    cp a, #16
    jr nz, 1$
    ld a, e
    ld (_stamp_to), a
    ret

; void clear_sprites(void): the places from stamp_to on stay empty
_clear_sprites::
    ld a, (_stamp_to)
    ld h, #0xC0
1$: cp a, #160
    ret nc
    ld l, a
    ld (hl), #0
    add a, #4
    jr 1$

; void copy_att(const uint8_t *from, uint8_t *to): 11 palettes of a column, with the bits of att_or
_copy_att::
    ld h, b
    ld l, c
    ld a, (_att_or)
    ld c, a
    .rept 11
    ld a, (de)
    inc de
    or a, c
    ld (hl+), a
    .endm
    ret

; void slide(uint8_t right): the 8 strips of ground, the nearest fastest
_slide::
    ld hl, #_ground_x
    ld b, #8
    or a, a
    jr z, 3$
    ld de, #128
1$: ld a, (hl)
    add a, e
    ld (hl+), a
    ld a, (hl)
    adc a, d
    ld (hl+), a
    ld a, e
    add a, #22
    ld e, a
    jr nc, 2$
    inc d
2$: dec b
    jr nz, 1$
    ret
3$: ld de, #0xFF80
4$: ld a, (hl)
    add a, e
    ld (hl+), a
    ld a, (hl)
    adc a, d
    ld (hl+), a
    ld a, e
    sub a, #22
    ld e, a
    jr nc, 5$
    dec d
5$: dec b
    jr nz, 4$
    ret

; void scrolls(uint8_t *events, uint16_t crowns_and_shore, uint8_t wave): the scroll of all events. events is a page. BC: crowns in B, far shore in C
_scrolls::
    ldhl sp, #2
    ld a, (hl)                      ; where the wave begins, 0 to 15
    ld h, d
    ld l, #2
    ld e, a
    ld a, b
    .rept 5
    ld (hl), a
    inc l
    inc l
    inc l
    inc l
    .endm
    ld a, c
    .rept 14
    ld (hl), a
    inc l
    inc l
    inc l
    inc l
    .endm
    push hl
    ld hl, #_WAVE
    ld a, e
    add a, l
    ld e, a
    ld a, h
    adc a, #0
    ld d, a
    pop hl
    ld b, #16
1$: ld a, (de)
    inc de
    add a, c
    cp a, #255
    jr nz, 2$
    xor a, a
2$: ld (hl), a
    inc l
    inc l
    inc l
    inc l
    dec b
    jr nz, 1$
    ld de, #_ground_x + 1
    .rept 8
    ld a, (de)
    inc de
    inc de
    ld (hl), a
    inc l
    inc l
    inc l
    inc l
    .endm
    pop hl
    inc sp
    jp (hl)
