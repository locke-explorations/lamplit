; light.asm: the light part for RGBDS. Assemble it with your game, or INCLUDE it once.
; On a console without the light part every routine here is harmless.
; Once your game runs, call them only from your main loop or only from your VBlank handler, never from both:
; a call from one would land in the middle of a call from the other.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"

PUSHS
SECTION "Light part", ROM0

; Hand over a whole 132-byte table ($40-$C3), when a scene starts. Works at any time, screen on or off.
; hl = table. Changes af, b, hl.
; Returns a = 1 (nz) if this console has the light part (format 1), a = 0 (z) if not.
LightSet::
    call LightFound
    ret  z
    push hl
    ld   a, l
    add  a, LIGHT_TABLE_SIZE - 1
    ld   l, a
    adc  a, h
    sub  l
    ld   h, a            ; hl = table + 131 (target control byte)
    ld   a, $C3
    ldh  [rLIGHTADDR], a
    ld   a, [hl]
    and  $02             ; clear bit 0 while staging; preserve target bit 1
    ldh  [rLIGHTDATA], a
    pop  hl
    ld   a, $40
    ldh  [rLIGHTADDR], a
    ld   b, LIGHT_TABLE_SIZE
.copy
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    dec  b
    jr   nz, .copy
    ld   a, 1
    or   a               ; a = 1 (nz)
    ret

; Hand over a 68-byte one-set table ($80-$C3), when a scene starts. Works at any time, screen on or off.
; hl = table68. Changes af, b, hl.
; Returns a = 1 (nz) if this console has the light part (format 1), a = 0 (z) if not.
LightSetOne::
    call LightFound
    ret  z
    ld   a, $C3
    ldh  [rLIGHTADDR], a
    xor  a               ; clear bits 0 and 1 before staging one-set table
    ldh  [rLIGHTDATA], a
    ld   a, $80
    ldh  [rLIGHTADDR], a
    ld   b, LIGHT_ONE_TABLE_SIZE
.copy
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    dec  b
    jr   nz, .copy
    ld   a, 1
    or   a               ; a = 1 (nz)
    ret

; Is the light part there (format 1)? Returns a = 1 (nz) or a = 0 (z). Changes af.
LightFound::
    ldh  a, [rLIGHTADDR]
    cp   $4C
    jr   nz, .no
    ldh  a, [rLIGHTDATA]
    cp   $01
    jr   nz, .no
    or   a               ; a = 1 (nz)
    ret
.no
    xor  a               ; a = 0 (z)
    ret

; Change one mark. b = which color, c = its new mark. Changes af.
; Example: a flickering flame.  ld b, LIGHT_OBJ + 1*4 + 1 / ld c, LIGHT_GLOW*9 / call LightMark
LightMark::
    call LightFound
    ret  z
    ld   a, b
    ldh  [rLIGHTADDR], a
    ld   a, c
    ldh  [rLIGHTDATA], a
    ret

; Light that is everywhere. b = red, c = green, d = blue. 255, 255, 255 is full day. Changes af.
LightAmbient::
    call LightFound
    ret  z
    ld   a, $C0
    ldh  [rLIGHTADDR], a
    ld   a, b
    ldh  [rLIGHTDATA], a
    ld   a, c
    ldh  [rLIGHTDATA], a
    ld   a, d
    ldh  [rLIGHTDATA], a
    ret

; Write the control byte ($C3). a = LIGHT_OFF_ONE, LIGHT_ON_ONE, LIGHT_OFF_TWO, or LIGHT_ON_TWO. Changes af.
LightControl::
    push af
    call LightFound
    jr   z, .no
    ld   a, $C3
    ldh  [rLIGHTADDR], a
    pop  af
    ldh  [rLIGHTDATA], a
    ret
.no
    pop  af
    xor  a
    ret

; Turn the light off ($00, clears bit 1). For pausing a two-set scene without clearing bit 1,
; use ld a, LIGHT_OFF_TWO / call LightControl. Changes af.
LightOff::
    xor  a
    jr   LightControl

; Turn the light on (LIGHT_ON = $03, two-set enabled) for v1.0 compatibility.
; For one-set scenes, use ld a, LIGHT_ON_ONE / call LightControl. Changes af.
LightOn::
    ld   a, LIGHT_ON
    jr   LightControl
POPS
