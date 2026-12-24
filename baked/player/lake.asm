; lake.asm: water with real waves in a glow picture. For RGBDS 1.0. INCLUDE it after glow.asm.
; SPDX-License-Identifier: MIT
;
; Before you include glow.asm: DEF GLOW_LAKE EQU 80 (the first line of the lake). The maker writes the rest: NAME.lake (data) and
; NAME_water.asm (the program for a lake at that place, from water.js). It needs GLOW_P 2.
;
; What your game does:
;  1. After GlowLoad, with the screen still off: GlowLakeLoad
;  2. Once in every refresh, from the main loop: GlowLakeStep. For 32 lines about 6200 of the 35112 machine cycles
;  3. When something touches the water: GlowDropBig, GlowDropMid or GlowDropSmall. In that refresh leave GlowLakeStep out
;
; What it costs: while the lake is drawn it needs the whole processor, no other interrupt gets through for (lines + 3) * 228 machine
; cycles. They are not lost, they come right after it. 
; Cartridge: 1 KB in bank 0. The waves and their tables, 4.2 to 6 KB, go into a switchable bank, a bit more if there are banks or posts.
; Work memory: 1280 bytes for 16 lines, 1792 for 24, 2304 for 32. If bank 0 has no room for that: DEF GLOW_WATER_RAM EQU 5 before you
; include NAME_water.asm puts it into work memory bank 5. Then that bank has to be switched in from GlowLakeLoad to the end of the scene.
; Sprites are 8 x 8 in the lake, and right of a sprite a few dots of the water can be wrong. Free tiles: 8780-87FF and 8880-88FF.
; A text box (hGlowText) has to start 8 lines or more below the lake.
SECTION "glow lake variables",HRAM
hGlowIe:      ds 1
hGlowScratch: ds 1
SECTION "glow lake memory",WRAM0
wGlowTurn: ds 1
wGlowRows: ds 1                                 ; how many rows of tiles the lake has

SECTION "glow lake",ROM0
; A: bank, HL: address of NAME.lake. Screen off
GlowLakeLoad::
    ld [$2000],a
    push hl
    xor a
    ldh [$FF4F],a
    ld [wGlowTurn],a
    ld hl,$8800                                 ; 16 tiles of row 5 move, so that the lake can have their place
    ld de,$8680
    ld b,l
.move:
    ld a,[hl+]
    ld [de],a
    inc de
    dec b
    jr nz,.move
    ld hl,$9800+5*32+4
    ld a,104
.five:
    ld [hl+],a
    inc a
    cp 120
    jr nz,.five
    ld hl,$8800                                 ; four plain tiles, for glints and dark dips
    ld c,0
.plain:
    xor a
    bit 0,c
    jr z,.low
    dec a
.low:
    ld d,a
    xor a
    bit 1,c
    jr z,.high
    dec a
.high:
    ld e,a
    ld b,8
.line:
    ld a,d
    ld [hl+],a
    ld a,e
    ld [hl+],a
    dec b
    jr nz,.line
    inc c
    bit 2,c
    jr z,.plain
    ld d,h
    ld e,l
    pop hl
    ld a,[hl+]                                  ; the data: rows, resting place, tiles of the 21st column, map, attributes
    ld [wGlowRows],a
    ld c,a
    swap a
    ld b,a
    ld a,[hl+]
    push af
.tiles:
    ld a,[hl+]
    ld [de],a
    inc de
    dec b
    jr nz,.tiles
    ld a,c                                      ; map rows: 2 + 3 * rows
    add a
    add c
    add 2
    ld c,a
    call .map
    ld a,1
    ldh [$FF4F],a
    call .map
    xor a
    ldh [$FF4F],a
    pop de                                      ; D: the scroll of calm water
    ld hl,wGlowWater
    ld a,[wGlowRows]
    add a
    inc a
    ld c,a
.page:
    xor a
    ld b,128
.flat:
    ld [hl+],a
    dec b
    jr nz,.flat
    ld a,d
    ld b,128
.rest:
    ld [hl+],a
    dec b
    jr nz,.rest
    dec c
    jr nz,.page
    ldh a,[hRomBank]
    ld [$2000],a
    ret
.map:
    push bc
    ld de,$9800+18*32
.row:
    ld b,21
.cell:
    ld a,[hl+]
    ld [de],a
    inc de
    dec b
    jr nz,.cell
    ld a,e
    add 11
    ld e,a
    jr nc,.same
    inc d
.same:
    dec c
    jr nz,.row
    pop bc
    ret

; A quarter of the lake moves on
GlowLakeStep::
    ld hl,wGlowTurn
    ld a,[hl]
    inc [hl]
    ld c,a
    ld b,HIGH(wGlowWater)
    rrca
    ld a,b
    jr nc,.near
    ld a,[wGlowRows]
    add b
.near:
IF DEF(GLOW_WATER_HERE)                         ; the maker's own program has all of it in bank 0
    bit 1,c
    jp z,GlowWavesEven
    jp GlowWavesOdd
ELSE
    ld hl,GlowWavesEven
    bit 1,c
    jr z,GlowInWater
    ld hl,GlowWavesOdd
GlowInWater:                                    ; calls HL in the bank of the water. A and E go along
    ld d,a
    ldh a,[hRomBank]
    push af
    ld a,BANK(GlowWaterTables)
    ldh [hRomBank],a
    ld [$2000],a
    ld a,d
    call .go
    pop af
    ldh [hRomBank],a
    ld [$2000],a
    ret
.go:
    jp hl

; GlowDropBig, GlowDropMid, GlowDropSmall: something touches the water. A: sliver, 2 to 17 (x / 8). E: line of the lake, an even
; number from 4 to lines - 6. Banks and other things in front of the water stay still, and cut the ring off
GlowDropBig::
    ld hl,GlowWaterBig
    jr GlowInWater
GlowDropMid::
    ld hl,GlowWaterMid
    jr GlowInWater
GlowDropSmall::
    ld hl,GlowWaterSmall
    jr GlowInWater
ENDC
