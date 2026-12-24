; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; fast.s: the jobs that would take too long in C
    .module fast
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

; void fill_disc(void): draws the sun or moon at 0xC900, 4 columns of 32 rows with 2 bytes each, from the 13 rows of edges at 0xCE00.
; First bits: between the first two edges. Second bits: between the other two, where the first bits are set too.
; The table at 0xCF00 has the dots right of an edge for one column. The upper and the lower half are the same.
DEST = 0xF4
_fill_disc::
    ld bc, #0xCE00
    ld a, #30
1$:
    ldh (DEST), a
2$:
    ld h, #0xCF
    ld a, (bc)
    ld l, a
    sub a, #8                       ; the next column begins 8 dots further right
    ld (bc), a
    inc c
    ld d, (hl)
    ld a, (bc)
    ld l, a
    sub a, #8
    ld (bc), a
    inc c
    ld a, (hl)
    cpl
    and a, d
    ld d, a
    ld a, (bc)
    ld l, a
    sub a, #8
    ld (bc), a
    inc c
    ld a, (hl)
    and a, d
    ld e, a
    ld a, (bc)
    ld l, a
    sub a, #8
    ld (bc), a
    ld a, (hl)
    cpl
    and a, e
    ld e, a
    dec c
    dec c
    dec c
    ld h, #0xC9
    ldh a, (DEST)
    ld l, a
    ld (hl), d
    inc l
    ld (hl), e
    dec l
    ld a, l
    xor a, #0x3E
    ld l, a
    ld (hl), d
    inc l
    ld (hl), e
    ldh a, (DEST)
    add a, #64
    ldh (DEST), a
    jr nc, 2$
    inc c
    inc c
    inc c
    inc c
    sub a, #2
    cp a, #4
    jr nz, 1$
    ret

    .area _CODE_1
; void finish_tables(void): the hours, 0xD000 to 0xD8FF, are packed as steps from one to the next: add them up.
; Then the list of the turned trunk is made from the one at 0xD900 and goes right behind it
_finish_tables::
    ld hl, #0xD000
    ld a, (hl+)
1$:
    add a, (hl)
    ld (hl+), a
    ld b, a
    ld a, h
    cp a, #0xD9
    ld a, b
    jr nz, 1$
    ld hl, #0xD900
    ld de, #0xD900 + 81
2$:
    ld a, (hl+)
    ld (de), a
    inc de
    inc a
    ret z                           ; 0xFF ends the list
    ld a, #24
    sub a, (hl)
    inc hl
    ld (de), a
    inc de
    ld a, (hl+)
    ld (de), a
    inc de
    ld a, (hl+)
    or a, #0x20
    ld (de), a
    inc de
    jr 2$

; void edge(uint8_t *e, const uint8_t *w, uint16_t x): for each of 13 rows where a disc begins and ends: x - w and x + w. x and w are in eighths of a dot,
; so that the rows of a slow disc move one by one and not all together. e: 4 bytes a row, in 0xCE00
_edge::
    ldhl sp, #2
    ld a, (hl+)
    ld h, (hl)
    ld l, a
1$:
    push hl
    push bc
    ld a, (bc)
    ld c, a
    ld a, l
    sub a, c
    ld l, a
    jr nc, 2$
    dec h
2$:
    call 4$
    pop bc
    pop hl
    push hl
    ld a, (bc)
    inc bc
    add a, l
    ld l, a
    jr nc, 3$
    inc h
3$:
    call 4$
    inc de
    inc de
    pop hl
    ld a, e
    and a, #0x3C
    cp a, #13 * 4
    jr nz, 1$
    pop hl
    pop af
    jp (hl)
4$:
    add hl, hl                      ; an eighth of it: 32 times, then the high byte
    add hl, hl
    add hl, hl
    add hl, hl
    add hl, hl
    ld a, h
    ld (de), a
    inc de
    ret

    .area _CODE
; void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t att): one sprite into the list at stamp_to, if there is still room
_put::
    ld b, a
    ld a, (_stamp_to)
    cp a, #160
    jr z, 1$
    ld c, a
    ld hl, #_shadow_OAM
    ld l, a
    ld a, e
    add a, #16
    ld (hl+), a
    ld a, b
    add a, #8
    ld (hl+), a
    ld e, l
    ld d, h
    ldhl sp, #2
    ld a, (hl+)
    ld (de), a
    inc e
    ld a, (hl)
    ld (de), a
    ld a, c
    add a, #4
    ld (_stamp_to), a
1$:
    pop hl
    pop bc
    jp (hl)

; void toward(const uint8_t *to, uint8_t f): now[i] += (to[i] - now[i]) * f / 256, for all 18
_toward::
    or a, a
    ret z
    ld c, a
    ld b, #18
    ld hl, #_now
1$:
    ld a, (de)
    inc de
    push de
    sub a, (hl)
    push hl
    ld e, c
    ld d, #0
    ld l, d
    jr nc, 2$
    cpl
    inc a
    call 4$
    ld a, h
    cpl
    inc a
    jr 3$
2$:
    call 4$
    ld a, h
3$:
    pop hl
    pop de
    add a, (hl)
    ld (hl+), a
    dec b
    jr nz, 1$
    ret
4$:                                 ; h = a * e / 256
    .rept 8
    add hl, hl
    add a, a
    jr nc, .+3
    add hl, de
    .endm
    ret

; void ripple(const uint8_t *gaps, const uint8_t *from): the picture in the water at 0xC800. The rows of the sun (4 columns, 64 bytes each, in one block of 256)
; from the bottom up. gaps: 32 bytes, 0 leaves a row empty
_ripple::
    ld l, e
    ld h, d                         ; hl: gaps
    ld de, #0xC800                  ; de: to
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

; this one fits into a gap between the interrupts, where nothing else is
    .area _GAPS (ABS)
    .org 0x4B
; uint16_t mul(uint8_t a, uint8_t b): bc = a * e
_mul::
    ld l, #0                        ; what is in h gets pushed out
    ld d, l
    .rept 8
    add hl, hl
    add a, a
    jr nc, .+3
    add hl, de
    .endm
    ld b, h
    ld c, l
    ret
