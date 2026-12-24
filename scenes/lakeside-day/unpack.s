; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; unpack.s: undoes squeeze.py. void unpack(const uint8_t *from, uint8_t *to)
    .module unpack
BITS = 0xF1
FAR_LO = 0xF2
FAR_HI = 0xF3
    .area _CODE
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
