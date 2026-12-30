; evening.asm: the light of a whole evening, from day through a pink sky to night, for RGBDS.
; SPDX-License-Identifier: MIT
; Assemble it with your game, next to light.asm. The table comes from the light editor ("Evening").
;   EveningStart  when a scene starts, after LightSet. hl = table, a = hour, 0 (day) to 31 (night)
;   EveningHour   whenever your game's clock moves. a = hour. The light glides there by itself
;   EveningFrame  once per picture, first thing in VBlank
;   EveningStop   when the scene ends
; "Seen from above" changes the light for the whole screen and needs no interrupt.
; "Sky above a horizon" also changes it every 8 lines. It needs the STAT interrupt for itself:
;   SECTION "STAT handler", ROM0[$48]
;       jp EveningLine
; EveningStart sets bit 1 of $FFFF for it. A game that writes $FFFF later has to keep that bit (read, or 2, write),
; or the whole screen gets one flat color.
; Rules: the table has to be readable (ROM0, or its bank switched in) in EveningStart and EveningFrame.
; With "Sky above a horizon", call LightMark, LightSet and LightAmbient only in VBlank or with interrupts off: a line
; change in the middle of one would send its bytes to the wrong place.
; Your game can write to video memory the usual way, wait until STAT mode 0 or 1 and then write, while a sky is on:
; EveningLine only returns when video memory is open.
; Call EveningFrame in every picture. In a picture without it, the last band's light covers the whole screen.
; Call EveningHour and EveningFrame both from your main loop, or both from your VBlank handler.
; On a console without the light part, EveningStart returns z and the rest does nothing.
; hEveningOn holds leftovers when the console is switched on. Call EveningStart before the first EveningFrame,
; EveningHour or EveningLine, or clear hEveningOn yourself while your game starts.
INCLUDE "light.inc"

DEF EVENING_LYC  EQU $FF45
DEF EVENING_STAT EQU $FF41
DEF EVENING_IF   EQU $FF0F
DEF EVENING_IE   EQU $FFFF
DEF EVENING_MOST EQU 18 * 3 ; 18 bands of 8 lines, red green blue

PUSHS
SECTION "Evening now", WRAM0, ALIGN[6]
wEveningNow:    ds EVENING_MOST ; the light on the screen now
SECTION "Evening state", WRAM0
wEveningTable:  ds 2 ; the first hour in the table
wEveningTarget: ds 2 ; the hour the light glides to
wEveningSize:   ds 1 ; bytes for one hour: 3 or 54
wEveningPart:   ds 1 ; which bytes glide next
SECTION "Evening flags", HRAM
hEveningOn: ds 1
hEveningAt: ds 1

SECTION "Evening", ROM0
; Returns a = 1 (nz) if this console has the light part, a = 0 (z) if not. Changes everything.
EveningStart::
    ld   c, a
    xor  a
    ldh  [hEveningOn], a
    push hl
    call LightFound
    pop  hl
    ret  z
    ld   a, [hl+]               ; the table starts with its number of bands
    ld   b, a
    add  a
    add  b
    ld   [wEveningSize], a
    ld   a, l
    ld   [wEveningTable], a
    ld   a, h
    ld   [wEveningTable + 1], a
    xor  a
    ld   [wEveningPart], a
    ld   a, c
    call EveningSeek
    ld   de, wEveningNow        ; the first picture starts at that hour, without a glide
    ld   a, [wEveningSize]
    ld   b, a
.copy
    ld   a, [hl+]
    ld   [de], a
    inc  e
    dec  b
    jr   nz, .copy
    ld   a, [wEveningSize]
    cp   3
    jr   z, .on
    ld   a, $FF                 ; no line until EveningFrame says so
    ldh  [EVENING_LYC], a
    ld   hl, EVENING_STAT
    set  6, [hl]
    ld   hl, EVENING_IF
    res  1, [hl]
    ld   hl, EVENING_IE
    set  1, [hl]
.on
    ld   a, 1
    ldh  [hEveningOn], a
    and  a
    ret

; a = hour, 0 to 31. Changes af, bc, de, hl.
EveningHour::
    ld   c, a
    ldh  a, [hEveningOn]
    and  a
    ret  z
    ld   a, c
EveningSeek:
    and  31
    ld   b, a
    ld   a, [wEveningSize]
    ld   e, a
    ld   d, 0
    ld   hl, wEveningTable
    ld   a, [hl+]
    ld   h, [hl]
    ld   l, a
    inc  b
    jr   .test
.next
    add  hl, de
.test
    dec  b
    jr   nz, .next
    ld   a, l
    ld   [wEveningTarget], a
    ld   a, h
    ld   [wEveningTarget + 1], a
    ret

; Once per picture, first thing in VBlank. Changes af, bc, de, hl.
EveningFrame::
    ldh  a, [hEveningOn]
    and  a
    ret  z
    ld   a, $C0
    ldh  [rLIGHTADDR], a
    ld   hl, wEveningNow
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, [wEveningSize]
    ld   b, a                   ; 3 bytes: all of them glide
    ld   c, 0
    cp   3
    jr   z, .glide
    ld   a, l
    ldh  [hEveningAt], a
    ld   a, 8
    ldh  [EVENING_LYC], a
    ld   b, 18                  ; 54 bytes: a third in every picture
    ld   a, [wEveningPart]
    ld   c, a
    add  b
    cp   EVENING_MOST
    jr   c, .part
    xor  a
.part
    ld   [wEveningPart], a
.glide                          ; every byte takes one step toward the hour
    ld   hl, wEveningTarget
    ld   a, [hl+]
    ld   d, [hl]
    add  c
    ld   e, a
    jr   nc, .same
    inc  d
.same
    ld   h, HIGH(wEveningNow)
    ld   a, LOW(wEveningNow)
    add  c
    ld   l, a
.byte
    ld   a, [de]
    inc  de
    cp   [hl]
    jr   z, .there
    jr   c, .less
    inc  [hl]
    jr   .there
.less
    dec  [hl]
.there
    inc  l
    dec  b
    jr   nz, .byte
    ret

; The light stays as it is. Changes af, hl.
EveningStop::
    ldh  a, [hEveningOn]
    and  a
    ret  z
    xor  a
    ldh  [hEveningOn], a
    ld   a, [wEveningSize]
    cp   3
    ret  z
    ld   hl, EVENING_IE
    res  1, [hl]
    ld   hl, EVENING_STAT
    res  6, [hl]
    ret

; The STAT interrupt: the light of the next 8 lines.
EveningLine::
    push af
    push hl
    ldh  a, [hEveningAt]
    ld   l, a
    ld   h, HIGH(wEveningNow)
    ld   a, $C0
    ldh  [rLIGHTADDR], a
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, [hl+]
    ldh  [rLIGHTDATA], a
    ld   a, l
    ldh  [hEveningAt], a
    ldh  a, [EVENING_LYC]
    add  8
    cp   144
    jr   c, .more
    ld   a, $FF                 ; that was the last one
.more
    ldh  [EVENING_LYC], a
    pop  hl
.open                           ; the game may have been between its wait for video memory and its write: give it back open
    ldh  a, [EVENING_STAT]
    and  2
    jr   nz, .open
    pop  af
    reti
POPS
