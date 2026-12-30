; effects.asm: lights that move. Assemble it with your game, or INCLUDE it once.
; Once per picture, first thing in VBlank, give a lamp its mark for this moment:
;
;     ld   a, [wClock]              ; a byte of your own that goes up by one every picture
;     ld   b, LIGHT_FIRE
;     ld   c, LIGHT_GLOW*11         ; the lamp at its usual brightness
;     call LightWave                ; c = its mark now
;     ld   b, LIGHT_BG + 2*4 + 1    ; which color
;     call LightMark
;
; Two lamps with the same clock move together. Add a different number to a for each, and they don't.
; SPDX-License-Identifier: MIT
INCLUDE "effects.inc"

PUSHS
SECTION "Light effects", ROM0

; a = clock, b = wave (LIGHT_FIRE and so on), c = mark. Returns c = the mark at this moment. Changes af.
; What the mark blocks stays the same. LIGHT_PLAIN and marks that give no light come back unchanged.
; A wave is 256 pictures long, a little over 4 seconds, and then starts again.
LightWave::
    push hl
    push af
    ld   a, c
    cp   $10
    jr   c, .same                   ; gives no light
    ld   a, b
    cp   5
    jr   nc, .same                  ; no such wave
    pop  af
    push de
    srl  a
    srl  a                          ; one step every 4 pictures
    ld   e, a
    ld   d, 0
    ld   hl, LightWaves
    add  hl, de
    ld   a, b                       ; + 64 for each wave
    and  a
    jr   z, .found
    ld   de, 64
.next
    add  hl, de
    dec  a
    jr   nz, .next
.found
    pop  de
    ld   a, c
    swap a
    and  $0F                        ; its brightness, 1 to 15
    add  a, [hl]                    ; plus -15 to 3
    bit  7, a
    jr   z, .notDark
    xor  a
.notDark
    cp   16
    jr   c, .notOver
    ld   a, 15
.notOver
    swap a
    ld   h, a
    ld   a, c
    and  $0F
    or   h
    cp   $0F                        ; no light left and blocking 15 would read as "always plain"
    jr   nz, .done
    dec  a
.done
    ld   c, a
    pop  hl
    ret
.same
    pop  af
    pop  hl
    ret

; How much brighter or darker than usual, in steps of brightness (two steps up is twice as bright)
LightWaves:
    ; LIGHT_FIRE
    db   0,   0,  -1,  -2,  -2,  -1,   0,   1,   1,   0,  -1,  -1,  -2,  -3,  -2,  -2
    db  -1,   0,   0,   0,  -1,  -1,  -1,  -2,  -2,  -1,   0,   1,   1,   1,   0,  -1
    db  -2,  -2,  -2,  -3,  -2,  -1,  -1,   0,   0,   0,  -1,  -2,  -2,  -1,  -1,   0
    db   1,   1,   0,   0,  -1,  -2,  -3,  -3,  -2,  -1,  -1,  -2,  -2,  -1,   0,   0
    ; LIGHT_CANDLE
    db   0,   0,   0,   0,   0,   0,   0,   0,   0,  -1,  -1,   0,   0,   0,   0,   0
    db   0,  -1,  -2,  -1,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,  -1,   0
    db   0,   0,   0,   0,   0,   0,   0,   0,   0,  -1,  -1,  -2,  -3,  -1,   0,   0
    db   0,   0,   0,   0,   0,   0,   0,   0,  -1,  -1,   0,   0,   0,   0,   0,   0
    ; LIGHT_PULSE
    db   0,   0,   0,   0,   0,   0,   0,   0,  -1,  -1,  -1,  -1,  -1,  -1,  -2,  -2
    db  -2,  -2,  -2,  -3,  -3,  -3,  -3,  -3,  -3,  -4,  -4,  -4,  -4,  -4,  -4,  -4
    db  -4,  -4,  -4,  -4,  -4,  -4,  -4,  -4,  -3,  -3,  -3,  -3,  -3,  -3,  -2,  -2
    db  -2,  -2,  -2,  -1,  -1,  -1,  -1,  -1,  -1,   0,   0,   0,   0,   0,   0,   0
    ; LIGHT_FIREFLY
    db -15, -15, -15, -15, -15, -15,  -9,  -6,  -4,  -2,  -1,   0,   0,   0,   0,  -1
    db  -2,  -3,  -4,  -5,  -6,  -7,  -8,  -9, -11, -13, -15, -15, -15, -15, -15, -15
    db -15, -15, -15, -15, -15, -15,  -8,  -5,  -3,  -2,  -2,  -3,  -4,  -5,  -6,  -7
    db  -8,  -9, -11, -13, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15
    ; LIGHT_FLASH
    db   2,   3,   2,   1,   0,  -1,  -1,  -2,  -2,  -3,  -3,  -4,  -4,  -5,  -5,  -6
    db  -6,  -7,  -7,  -8,  -8,  -9,  -9, -10, -10, -11, -11, -12, -12, -13, -14, -15
    db -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15
    db -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15, -15
POPS
