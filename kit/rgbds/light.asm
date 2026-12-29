; light.asm: the light part for RGBDS. Assemble it with your game, or INCLUDE it once.
; On a console without the light part every routine here is harmless.
; Once your game runs, call them only from your main loop or only from your VBlank handler, never from both:
; a call from one would land in the middle of a call from the other.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"

PUSHS
SECTION "Light part", ROM0

; Hand over a whole 132-byte table ($40-$C3), when a scene starts. Works at any time, screen on or off, and fits into one VBlank at normal speed.
; The control byte goes last. hl = table. Changes af, hl.
; Returns a = 1 (nz) if this console has the light part (format 1), a = 0 (z) if not.
LightSet::
    call LightFound
    ret  z
    push bc
    ld   a, $40
    ld   b, LIGHT_TABLE_SIZE / 4
    jr   LightCopy

; The same for a 68-byte table with one set of marks ($80-$C3).
LightSetOne::
    call LightFound
    ret  z
    push bc
    ld   a, $80
    ld   b, LIGHT_ONE_TABLE_SIZE / 4
    ; falls through

; a = first table address, b = bytes / 4, hl = table, bc is on the stack
LightCopy:
    ldh  [rLIGHTADDR], a
    ld   c, LOW(rLIGHTDATA)
.copy
    REPT 4
    ld   a, [hl+]
    ldh  [c], a
    ENDR
    dec  b
    jr   nz, .copy
    pop  bc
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

; Everything from here on does nothing on a console without the light part, and keeps all registers and flags unless it says otherwise.

; Change one mark. b = which color, c = its new mark.
; Example: a flickering flame.  ld b, LIGHT_OBJ + 1*4 + 1 / ld c, LIGHT_GLOW*9 / call LightMark
LightMark::
    push af
    call LightFound
    jr   z, .no
    ld   a, b
    ldh  [rLIGHTADDR], a
    ld   a, c
    ldh  [rLIGHTDATA], a
.no
    pop  af
    ret

; Light that is everywhere. b = red, c = green, d = blue. 255, 255, 255 is full day.
LightAmbient::
    push af
    call LightFound
    jr   z, .no
    ld   a, $C0
    ldh  [rLIGHTADDR], a
    ld   a, b
    ldh  [rLIGHTDATA], a
    ld   a, c
    ldh  [rLIGHTDATA], a
    ld   a, d
    ldh  [rLIGHTDATA], a
.no
    pop  af
    ret

; Turn the light off (the picture looks as on an ordinary console) or on again. Both change a.
; LightOff also clears the switch for the second set, and LightOn sets it. To pause a scene and keep its sets as they are, use LightControl.
LightOff::
    ld   a, LIGHT_OFF_ONE
    jr   LightControl
LightOn::
    ld   a, LIGHT_ON
    ; falls through

; Write the control byte ($C3). a = LIGHT_OFF_ONE, LIGHT_ON_ONE, LIGHT_OFF_TWO or LIGHT_ON_TWO.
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
    ret
POPS
