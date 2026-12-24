; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; unpack.s: undoes squeeze.py
; void unpack(const uint8_t *from, uint8_t *to)
    .module unpack
BITS = 0xF1
FAR_LO = 0xF2
FAR_HI = 0xF3
    .area _CODE_1
bit:                                ; the next bit goes to carry
    ldh a, (BITS)
    add a, a
    jr nz, 1$
    ld a, (hl+)
    adc a, a
1$:
    ldh (BITS), a
    ret
number:                             ; bc
    ld bc, #1
1$:
    call bit
    ret nc
    call bit
    rl c
    rl b
    jr 1$
_unpack::
    ld l, e
    ld h, d
    ld e, c
    ld d, b
    ld a, #0x80
    ldh (BITS), a
1$:
    call bit
    jr c, 2$
    ld a, (hl+)
    ld (de), a
    inc de
    jr 1$
2$:
    call number
    ld a, b
    or a, a
    jr nz, 3$
    ld a, c
    dec a
    ret z
3$:
    push bc
    call bit
    jr nc, 4$
    call number
    dec c
    ld a, c
    ldh (FAR_HI), a
    ld a, (hl+)
    ldh (FAR_LO), a
4$:
    pop bc
    push hl
    ldh a, (FAR_LO)
    ld l, a
    ldh a, (FAR_HI)
    ld h, a
    ld a, e
    sub a, l
    ld l, a
    ld a, d
    sbc a, h
    ld h, a
5$:
    ld a, (hl+)
    ld (de), a
    inc de
    dec bc
    ld a, b
    or a, c
    jr nz, 5$
    pop hl
    jr 1$

; void to_tiles(const uint8_t *from, const uint8_t *places): undoes pack_pixels(), dot by dot. places: video memory bank, how many tiles, high byte of where to, for each part, 0xFF ends it.
; bc: a state of 16 bits, its high bit is always set. In its low byte each color owns a share. For every color on the left (20 bytes each) and above (4 bytes each)
; the table at 0xDD00 has where these shares begin
LEFT = 0xF4                         ; 20 for each color
WHAT = 0xF5                         ; the color of this dot
REST = 0xF6
LOW = 0xF7                          ; the row of the tile, both planes
HIGH = 0xF8
TILES = 0xF9
ABOVE = 0xC8                        ; 8 bytes at 0xC800, 4 for each color
_to_tiles::
    push bc
    ld l, e
    ld h, d
    ld a, (hl+)
    ld c, a
    ld a, (hl+)
    ld b, a
    ld a, #0x80
    ldh (BITS), a
1$:                                 ; a part
    pop de
    ld a, (de)
    inc de
    cp a, #0xFF
    ret z
    ldh (0x4F), a
    ld a, (de)
    inc de
    ldh (TILES), a
    ld a, (de)
    inc de
    push de
    ld d, a
    ld e, #0
2$:                                 ; a tile. Outside of it everything has color 4
    push de
    ld de, #ABOVE * 256
    ld a, #16
3$:
    ld (de), a
    inc e
    bit 3, e
    jr z, 3$
    pop de
4$:                                 ; a row
    push de
    ld de, #ABOVE * 256
    ld a, #80
    ldh (LEFT), a
5$:                                 ; a dot: whose share is it?
    push de
    ld a, (de)
    ld e, a
    ldh a, (LEFT)
    add a, e
    ld e, a
    ld d, #0xDD
6$:
    inc e
    ld a, e
    and a, #3
    jr z, 7$
    ld a, (de)
    dec a
    cp a, c
    jr c, 6$
7$:
    push hl
    ld a, (de)                      ; the end of the share, the next row begins with 0
    ld l, a
    dec e
    ld a, (de)                      ; its beginning
    ld h, a
    ld a, e
    and a, #3
    ldh (WHAT), a
    ld a, c
    sub a, h
    ldh (REST), a
    ld a, l
    sub a, h
    ld e, b
    call _mul                       ; state = size of the share * high byte + how far into the share
    ldh a, (REST)
    add a, c
    ld c, a
    jr nc, 8$
    inc b
8$:
    pop hl
9$:                                 ; new bits until the high bit is set again
    bit 7, b
    jr nz, 10$
    call bit
    rl c
    rl b
    jr 9$
10$:
    pop de
    ldh a, (WHAT)
    rra
    push af
    ldh a, (LOW)
    rla
    ldh (LOW), a
    pop af
    rra
    ldh a, (HIGH)
    rla
    ldh (HIGH), a
    ldh a, (WHAT)
    add a, a
    add a, a
    ld (de), a
    push bc
    ld b, a
    add a, a
    add a, a
    add a, b
    pop bc
    ldh (LEFT), a
    inc e
    bit 3, e
    jr z, 5$
    pop de                          ; the row is ready
11$:
    ldh a, (0x41)                   ; the screen is on and black: wait until it lets us
    and a, #2
    jr nz, 11$
    ldh a, (LOW)
    ld (de), a
    inc de
    ldh a, (HIGH)
    ld (de), a
    inc de
    ld a, e
    and a, #15
    jp nz, 4$
    ldh a, (TILES)
    dec a
    ldh (TILES), a
    jp nz, 2$
    jp 1$
