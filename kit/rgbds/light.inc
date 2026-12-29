; light.inc: names for the light part. Include it in every file that uses it.
; SPDX-License-Identifier: MIT
IF !DEF(LIGHT_INC)
DEF LIGHT_INC EQU 1

DEF rLIGHTADDR EQU $FF78 ; address in the light table. Reads $4C when the console has the light part, else $FF
DEF rLIGHTDATA EQU $FF79 ; writes one byte and moves to the next address; reads $01 for format 1

; A mark says what one palette color does with light. Write LIGHT_GLOW*n, LIGHT_BLOCK*n, or both added together.
DEF LIGHT_GLOW  EQU 16  ; *1 is faint, *8 a lantern, *12 a street lamp, *15 a flash
DEF LIGHT_BLOCK EQU 1   ; *3 is leaves, *10 a wall. Goes up to *14
DEF LIGHT_PLAIN EQU $0F ; always shown in its own color: for text and menus

; Where a color's mark lives: LIGHT_BG + palette*4 + color
DEF LIGHT_BG  EQU $80 ; background and window palettes 0 to 7
DEF LIGHT_OBJ EQU $A0 ; sprite palettes 0 to 7
; Tiles and sprites with this bit set in their attribute byte use a second set of marks.
; An ordinary Game Boy Color ignores the bit.
DEF LIGHT_SECOND        EQU $10
DEF LIGHT_SECOND_MARKS  EQU -$40 ; add this to LIGHT_BG or LIGHT_OBJ for a mark in the second set

DEF LIGHT_TABLE_SIZE     EQU 132
DEF LIGHT_ONE_TABLE_SIZE EQU 68  ; short table starting at $80 (first set, ambient, control)
DEF LIGHT_OFF_ONE        EQU 0   ; control byte: light off, first set only
DEF LIGHT_ON_ONE         EQU 1   ; control byte: light on, first set only
DEF LIGHT_OFF_TWO        EQU 2   ; control byte: light off, keep second set enabled (two-set pause)
DEF LIGHT_ON_TWO         EQU 3   ; control byte: light on, second set enabled
DEF LIGHT_ON             EQU 3   ; kept for v1.0 compatibility (same as LIGHT_ON_TWO)

ENDC
