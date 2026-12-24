; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; title.s: shows one refresh of a picture whose colors change on every second line. No interrupts: it sleeps until each line is drawn.
    .module title_frame
    .globl _title_bank
    .area _HOME

.macro FOUR
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
    pop de
    ld (hl), e
    ld (hl), d
.endm

; void title_frame(uint8_t bank, const uint8_t *colors): a: bank, de: 73 groups of 16 colors. Interrupts have to be off
_title_frame::
    push bc
    ld b, a
1$: ldh a, (0x44)
    cp a, #144
    jr nz, 1$
    ld a, b
    ld (0x2000), a
    ld (title_sp), sp
    ld h, d
    ld l, e
    ld sp, hl
    ld a, #0xA0                     ; the first two groups before the picture begins: palettes 4 to 7, then 0 to 3
    ldh (0x68), a
    ld hl, #0xFF69
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    FOUR
    ld a, #0x08                     ; wake up at the end of every line
    ldh (0x41), a
    ld a, #2
    ldh (0xFF), a
    ld b, #71
2$: ldh a, (0x44)
    dec a
    jr nz, 2$
3$: xor a, a
    ldh (0x0F), a
    halt
    nop
    FOUR
    FOUR
    FOUR
    FOUR
    xor a, a
    ldh (0x0F), a
    halt                            ; the line between
    nop
    dec b
    jr nz, 3$
    xor a, a
    ldh (0xFF), a
    ldh (0x41), a
    ldh (0x0F), a
    ld hl, #title_sp
    ld a, (hl+)
    ld h, (hl)
    ld l, a
    ld sp, hl
    ld a, (_title_bank)
    ld (0x2000), a
    pop bc
    ret

    .area _DATA
title_sp:
    .ds 2
