; light.asm: the light part for RGBDS. Assemble it with your game, or INCLUDE it once.
; On a console without the light part every routine here is harmless.
; Once your game runs, call them only from your main loop or only from your VBlank handler, never from both:
; a call from one would land in the middle of a call from the other.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"

PUSHS
SECTION "Light part", ROM0

; Hand over a whole table, when a scene starts. Works at any time, screen on or off. hl = table. Changes af, b, hl.
; Returns a = 1 (nz) if this console has the light part, a = 0 (z) if not.
LightSet::
    ld   a, $40
    ldh  [rLIGHTADDR], a
    ld   b, LIGHT_TABLE_SIZE
.copy
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    dec  b
    jr   nz, .copy
    ; falls through

; Is the light part there? Returns a = 1 (nz) or a = 0 (z).
LightFound::
    ldh  a, [rLIGHTADDR]
    sub  $4C
    jr   nz, .no
    inc  a
    ret
.no
    xor  a
    ret

; Change one mark. b = which color, c = its new mark. Changes a.
; Example: a flickering flame.  ld b, LIGHT_OBJ + 1*4 + 1 / ld c, LIGHT_GLOW*9 / call LightMark
LightMark::
    ld   a, b
    ldh  [rLIGHTADDR], a
    ld   a, c
    ldh  [rLIGHTDATA], a
    ret

; Light that is everywhere. b = red, c = green, d = blue. 255, 255, 255 is full day. Changes a.
LightAmbient::
    ld   a, $C0
    ldh  [rLIGHTADDR], a
    ld   a, b
    ldh  [rLIGHTDATA], a
    ld   a, c
    ldh  [rLIGHTDATA], a
    ld   a, d
    ldh  [rLIGHTDATA], a
    ret

; Turn the light off (the picture looks as on an ordinary console) or on again. LightOff changes af, LightOn changes a.
LightOff::
    ld   a, $C3
    ldh  [rLIGHTADDR], a
    xor  a
    ldh  [rLIGHTDATA], a
    ret
LightOn::
    ld   a, $C3
    ldh  [rLIGHTADDR], a
    ld   a, LIGHT_ON
    ldh  [rLIGHTDATA], a
    ret
POPS
