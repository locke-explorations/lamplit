; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; fast.s: the two jobs that happen in every refresh and would take too long in C
    .module fast
    .globl _sun_row_count
    .area _CODE

; void stamp(const uint8_t *shape, uint16_t place): puts sprites into the list at stamp_to.
; shape: y, x, tile, attributes for each, 0xFF as y ends it. place: x in the high byte, y in the low byte
_stamp::
    ld hl, #_stamp_to
    ld l, (hl)
    ld h, #0xC0
1$:
    ld a, l
    cp a, #160
    jr z, 2$                        ; 40 sprites are all there is
    ld a, (de)
    cp a, #0xFF
    jr z, 2$
    inc de
    add a, c
    ld (hl+), a
    ld a, (de)
    inc de
    add a, b
    ld (hl+), a
    ld a, (de)
    inc de
    ld (hl+), a
    ld a, (de)
    inc de
    ld (hl+), a
    jr 1$
2$:
    ld a, l
    ld (_stamp_to), a
    ret

; void cut_disc(const uint8_t *disc, uint8_t *to): 4 columns of 32 rows with 2 bytes each. Only the first sun_row_count rows, the others stay empty
_cut_disc::
    ld l, e
    ld h, d
    ld e, c
    ld d, b
    ld c, #4
3$:
    ld a, (_sun_row_count)
    or a, a
    jr z, 6$
    ld b, a
4$:
    ld a, (hl+)
    ld (de), a
    inc e
    ld a, (hl+)
    ld (de), a
    inc de
    dec b
    jr nz, 4$
6$:
    ld a, (_sun_row_count)
    sub a, #32
    jr z, 7$
    ld b, a                         ; minus the rows that are left
5$:
    xor a, a
    ld (de), a
    inc e
    ld (de), a
    inc de
    inc hl
    inc hl
    inc b
    jr nz, 5$
7$:
    dec c
    jr nz, 3$
    ret

; void ripple(const uint8_t *gaps, const uint8_t *from): the picture in the water at 0xC500. The rows of the sun (4 columns, 64 bytes each, in one block of 256)
; from the bottom up. gaps: 32 bytes, 0 leaves a row empty
_ripple::
    ld l, e
    ld h, d                         ; hl: gaps
    ld de, #0xC500                  ; de: to
1$:
    push hl
    ld a, #32
2$:
    push af
    ld a, (hl+)
    or a, a
    jr z, 3$
    ld a, (bc)
    ld (de), a
    inc e
    inc c
    ld a, (bc)
    ld (de), a
    dec c
    jr 4$
3$:
    xor a, a
    ld (de), a
    inc e
    ld (de), a
4$:
    inc e
    dec c
    dec c
    pop af
    dec a
    jr nz, 2$
    pop hl
    ld a, c                         ; bc went down 64, the next column starts 64 higher
    add a, #128
    ld c, a
    ld a, e
    or a, a
    jr nz, 1$
    ret
