; glow.asm: shows a baked glowing picture on any Game Boy Color, with your own sprites and an optional text box on top.
; For RGBDS 1.0. Needs double speed and 12 bytes of high memory. No work memory.
; SPDX-License-Identifier: MIT
;
; A baked scene is 6120 bytes of tiles and attributes, and one "look" (2336 bytes of colors) for every state of its lamps.
; Changing the light is one call: GlowLook. It copies nothing, the interrupt just reads other colors from the next picture on.
;
; Your game keeps these promises while a glow picture is on the screen:
;  - hRomBank always holds the ROM bank your code is using (the interrupt puts it back)
;  - no other interrupt handler blocks interrupts for longer than about 60 machine cycles: let such handlers start with ei,
;    or run the music from your main loop
;  - background colors are left alone, SCX and SCY stay 0, copies to video memory happen only between two pictures
;  - at most 4 sprites side by side on one line, more make a few colors come too late
;    With DEF GLOW_CROWD EQU 1 before this file it's 6, or 9 if the left edge of each one is 5, 6 or 7 dots right of a multiple
;    of 8, because the console draws those faster. It needs one more byte of high memory
; Set GLOW_P to 2 (best picture) or 4 (half the processor time) and bake with the same number.
IF !DEF(GLOW_P)
DEF GLOW_P EQU 2
ENDC
DEF GLOW_TILES  EQU $4000                       ; where the parts of a picture sit in its bank
DEF GLOW_ATTR   EQU $5680
DEF GLOW_LOOK   EQU (144/GLOW_P+1)*32            ; bytes in one look: 2336 (GLOW_P 2) or 1184 (GLOW_P 4)

SECTION "glow variables",HRAM
hRomBank::   ds 1
hGlowBank::  ds 1                               ; the look on the screen: its bank and address
hGlowStart:: ds 2
hGlowNew:    ds 1
hGlowNext:   ds 2                               ; the colors that come next
hGlowSp:     ds 2
hGlowTop:    ds 1                               ; LCDC for lines 0 to 47
hGlowLow:    ds 1                               ; LCDC from line 48
hGlowText::  ds 1                               ; 0, or the first line of a text box (a multiple of 8, 56 or more)
IF DEF(GLOW_CROWD)
hGlowKeep:   ds 1
ENDC

SECTION "glow",ROM0
; Screen off: copies the tiles in bank A to video memory half 0. They use 8000-867F and 8800-97FF, the map 9800.
; Free for you: 8680-87FF, the map at 9C00 and all of half 1 except the attributes at 9800.
; B: your LCDC bits for sprites and window (for example $06 for tall sprites). Then switch the screen on with GlowLcdc.
GlowLoad::
    ld [$2000],a
    ld a,b
    or $81
    ldh [hGlowLow],a
    or $10
    ldh [hGlowTop],a
    xor a
    ldh [$FF4F],a
    ld hl,GLOW_TILES
    ld de,$8000
    ld bc,104*16
    call .copy
    ld de,$8800
    ld bc,256*16
    call .copy
    ld de,$9800                                 ; tile numbers count up, with a gap of 24
    ld hl,0
    ld b,18
.row:
    ld c,20
.cell:
    ld a,h
    and a
    ld a,l
    jr nz,.gap
    cp 104
    jr c,.plain
.gap:
    add 24
.plain:
    ld [de],a
    inc hl
    inc de
    dec c
    jr nz,.cell
    ld a,e
    add 12
    ld e,a
    adc d
    sub e
    ld d,a
    dec b
    jr nz,.row
    ld a,1
    ldh [$FF4F],a
    ld hl,GLOW_ATTR
    ld de,$9800
    ld b,18
.arow:
    ld c,20
.acell:
    ld a,[hl+]
    ld [de],a
    inc de
    dec c
    jr nz,.acell
    ld a,e
    add 12
    ld e,a
    adc d
    sub e
    ld d,a
    dec b
    jr nz,.arow
    xor a
    ldh [$FF4F],a
    ldh a,[hRomBank]
    ld [$2000],a
    ret
.copy:
    ld a,[hl+]
    ld [de],a
    inc de
    dec bc
    ld a,b
    or c
    jr nz,.copy
    ret

; HL: points to the bank (1 byte) and address (2 bytes) of a look. Shown from the next picture on. Call it from your main loop
; or from VBlank, not from both.
GlowLook::
    ld a,[hl+]
    ld b,a
    ld a,[hl+]
    ld c,a
    ld a,[hl]
    di
    ldh [hGlowStart+1],a
    ld a,c
    ldh [hGlowStart],a
    ld a,b
    ldh [hGlowNew],a
    ei
    ret

; Call this first thing in your VBlank handler, in every refresh. About 580 machine cycles.
GlowFrame::
    ldh a,[hGlowNew]
    ldh [hGlowBank],a
    ld [$2000],a
    ldh a,[hGlowStart]
    ld l,a
    ldh a,[hGlowStart+1]
    ld h,a
    ld a,$A0                                    ; palettes 4 to 7 first, then 0 to 3, and on in turns
    ldh [$FF68],a
    ld c,$69
    ld b,64
.c: ld a,[hl+]
    ldh [c],a
    dec b
    jr nz,.c
    ld a,l
    ldh [hGlowNext],a
    ld a,h
    ldh [hGlowNext+1],a
    ldh a,[hRomBank]
    ld [$2000],a
    ldh a,[hGlowTop]
    ldh [$FF40],a
    ld a,GLOW_P-1
    ldh [$FF45],a
    ld a,$40
    ldh [$FF41],a
    ret

; Jump here from the STAT interrupt ($48).
GlowLine::
    push af
    push hl
    push de
    push bc
    ld [hGlowSp],sp
    ldh a,[hGlowBank]
    ld [$2000],a
IF DEF(GLOW_CROWD)                              ; room for more sprites side by side: the first four bytes wait in registers
    ldh a,[$FF45]
    inc a
    ld hl,hGlowText
    cp [hl]
    ld hl,GlowTextColors                        ; the text box starts on the next line: its colors, then no more
    jr z,.text
    ldh a,[hGlowNext]
    ld l,a
    ldh a,[hGlowNext+1]
    ld h,a
.text:
    ld sp,hl
    ldh a,[$FFFF]
    ldh [hGlowKeep],a
    ld a,2                                      ; only the end of this line may wake us
    ldh [$FFFF],a
    ld hl,$FF41
    ld [hl],$08
    ld l,$0F
    res 1,[hl]
    ld l,$69
    pop bc
    pop de
    ldh a,[$FF45]
    ldh [$FF45],a                               ; the same line again: without this binjgb (the player on many web pages) sleeps too long
    cp 47                                       ; from line 48 on the tiles come from the other half
    jr z,GlowHalf
    halt
    nop
GlowWrite:
    ld [hl],c
    ld [hl],b
    ld [hl],e
    ld [hl],d
REPT 14
    pop de
    ld [hl],e
    ld [hl],d
ENDR
    ldh a,[hGlowKeep]
    ld c,a
ELSE
    ldh a,[$FF45]
    cp 47
    ldh a,[hGlowTop]
    jr c,.top
    ldh a,[hGlowLow]
.top:
    ld b,a
    ldh a,[$FF45]
    inc a
    ld hl,hGlowText
    cp [hl]
    ld hl,GlowTextColors                        ; the text box starts on the next line: its colors, then no more
    jr z,.text
    ldh a,[hGlowNext]
    ld l,a
    ldh a,[hGlowNext+1]
    ld h,a
.text:
    ld sp,hl
    ldh a,[$FFFF]
    ld c,a
    ld a,2                                      ; only the end of this line may wake us
    ldh [$FFFF],a
    ld hl,$FF41
    ld [hl],$08
    ld l,$0F
    res 1,[hl]
    ld l,$45                                    ; the same line again: without this binjgb (the player on many web pages) sleeps too long
    ld a,[hl]
    ld [hl],a
    ld l,$69
    halt
    nop
    ld a,b
    ldh [$FF40],a
REPT 16
    pop de
    ld [hl],e
    ld [hl],d
ENDR
ENDC
IF DEF(GLOW_LAKE)                               ; water with waves, see lake.asm: it draws its own lines
    ldh a,[$FF45]
GlowLakeAt::
    cp GLOW_LAKE-3
    jp z,GlowLake
ENDC
    ld [hGlowNext],sp
    ldh a,[$FF45]                                 ; which line is next?
    ld b,a
    inc a
    ld hl,hGlowText
    cp [hl]
    ld a,200                                    ; none after the text box's colors
    jr z,.last
    ld a,b
    add GLOW_P
    cp 143
    jr c,.last
    ld a,200
.last:
    ldh [$FF45],a
GlowLakeOut::
    ld a,$40
    ldh [$FF41],a
    ld hl,$FF0F
    res 1,[hl]
    ld a,c
    ldh [$FFFF],a
    ldh a,[hRomBank]
    ld [$2000],a
    ldh a,[hGlowSp]
    ld l,a
    ldh a,[hGlowSp+1]
    ld h,a
    ld sp,hl
    pop bc
    pop de
    pop hl
    pop af
    reti
IF DEF(GLOW_CROWD)
GlowHalf:
    ldh a,[hGlowLow]
    halt
    nop
    ldh [$FF40],a
    jp GlowWrite
ENDC
