; A small garden with a lamp, a lantern and a moth. Plays on every Game Boy Color.
; On a console with the light part, the lamp, lantern and moth really give light.
; D-pad: walk   A: lamp on or off   B: day or night
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "hardware.inc"
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "garden_light.inc"                  ; >>> LIGHT: the table, as editor.html saved it

DEF LAMP_MAP EQU $9800 + 7*32 + 9           ; the lamp is 2 by 2 tiles, here
DEF BAR_MAP  EQU $9800 + 16*32              ; the status bar is the last 2 rows

SECTION "VBlank handler", ROM0[$40]
    push af
    ld   a, 1
    ldh  [hFrame], a
    pop  af
    reti

SECTION "Header", ROM0[$100]
    nop
    jp   Start
    ds   $150 - @, 0

SECTION "Game", ROM0
Start:
    di
    ld   sp, $E000
.wait                                       ; the screen may only be turned off in VBlank
    ldh  a, [rLY]
    cp   144
    jr   nz, .wait
    xor  a
    ldh  [rLCDC], a
    ldh  [rSCX], a
    ldh  [rSCY], a
    ldh  [hKeys], a
    ldh  [hDay], a
    ldh  [hIsDay], a
    ldh  [hClock], a
    ldh  [hFace], a
    ld   hl, wSprites
    ld   b, 160
.clear
    ld   [hl+], a
    dec  b
    jr   nz, .clear
    inc  a
    ldh  [hLamp], a
    ld   a, 84
    ldh  [hX], a
    ld   a, 108
    ldh  [hY], a

    ld   de, Tiles
    ld   hl, $8000
    ld   bc, TilesEnd - Tiles
    call Copy
    ld   de, SpriteTiles
    ld   hl, $8F00
    ld   bc, SpriteTilesEnd - SpriteTiles
    call Copy
    ld   de, Map
    call CopyScreen
    ld   a, 1
    ldh  [rVBK], a                          ; attributes live in video memory bank 1
    ld   de, Attributes
    call CopyScreen

    ; >>> LIGHT: the lamp and the walls share a palette, so the lamp's tiles use the second set of marks.
    ld   hl, LAMP_MAP
    set  4, [hl]
    inc  l
    set  4, [hl]
    ld   hl, LAMP_MAP + 32
    set  4, [hl]
    inc  l
    set  4, [hl]
    ; >>> LIGHT: so does the status bar. There, every mark is LIGHT_PLAIN, so it stays readable at night.
    ld   hl, BAR_MAP
    ld   b, 64
.bar
    set  4, [hl]
    inc  hl
    dec  b
    jr   nz, .bar

    xor  a
    ldh  [rVBK], a
    ld   hl, garden_light                   ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    ldh  [hLight], a                        ; >>> LIGHT: remember if this console has the light part
    call SetPalettes

    ld   de, SpriteCopy                     ; the sprite copy has to run from high memory
    ld   hl, hSpriteCopy
    ld   bc, SpriteCopyEnd - SpriteCopy
    call Copy
    ld   a, LCDC_ON | LCDC_BLOCK01 | LCDC_OBJ_16 | LCDC_OBJ_ON | LCDC_BG_ON
    ldh  [rLCDC], a
    ld   a, IE_VBLANK
    ldh  [rIE], a
    xor  a
    ldh  [rIF], a
    ei

Loop:
    halt
    ldh  a, [hFrame]
    and  a
    jr   z, Loop
    xor  a
    ldh  [hFrame], a
    call hSpriteCopy
    call Fade
    ld   hl, hClock
    inc  [hl]
    call ReadKeys
    call Buttons
    call Walk
    call PlaceSprites
    jr   Loop

; A: the lamp. B: day or night.
Buttons:
    ldh  a, [hPressed]
    bit  B_PAD_A, a
    jr   z, .notA
    ldh  a, [hLamp]
    xor  1
    ldh  [hLamp], a
    ; >>> LIGHT: the lamp goes on or off by changing the marks of its two bright colors
    ld   c, 0
    jr   z, .off
    ld   a, [garden_light + 2*4 + 1]        ; on again, as bright as in the table
    ld   c, a
.off
    ld   b, LIGHT_BG + LIGHT_SECOND_MARKS + 2*4 + 1
    call LightMark
    ld   c, 0
    ldh  a, [hLamp]
    and  a
    jr   z, .rim
    ld   a, [garden_light + 2*4 + 2]
    ld   c, a
.rim
    ld   b, LIGHT_BG + LIGHT_SECOND_MARKS + 2*4 + 2
    call LightMark
.notA
    ldh  a, [hPressed]
    bit  B_PAD_B, a
    ret  z
    ldh  a, [hIsDay]
    xor  1
    ldh  [hIsDay], a
    ldh  a, [hLight]
    and  a
    ret  nz                                 ; >>> LIGHT: with the light part, Fade does the rest
    ; falls through: without it, swap to colors drawn for day or night

SetPalettes:
    ld   hl, DayPalettes
    ldh  a, [hLight]
    ld   b, a
    ldh  a, [hIsDay]
    or   b                                  ; real light wants the full colors, day and night
    jr   nz, .chosen
    ld   hl, NightPalettes
.chosen
    ld   a, BGPI_AUTOINC
    ldh  [rBGPI], a
    ldh  [rOBPI], a
    ld   bc, 64 << 8 | LOW(rBGPD)
    call .send
    ld   bc, 24 << 8 | LOW(rOBPD)
.send
    ldh  a, [rSTAT]
    and  STAT_BUSY
    jr   nz, .send
    ld   a, [hl+]
    ldh  [c], a
    dec  b
    jr   nz, .send
    ret

; >>> LIGHT: day and night fade by changing the light that is everywhere
Fade:
    ldh  a, [hClock]
    and  1
    ret  nz
    ldh  a, [hDay]                          ; 0 is night, 255 is full day
    ld   b, a
    srl  a
    srl  a
    srl  a
    inc  a
    ld   c, a                               ; small steps in the dark, larger ones in the bright
    ldh  a, [hIsDay]
    and  a
    ld   a, b
    jr   z, .darker
    add  c
    jr   nc, .set
    ld   a, 255
    jr   .set
.darker
    sub  c
    jr   nc, .set
    xor  a
.set
    ldh  [hDay], a
    ld   e, a
    ld   b, 9                               ; never darker than a blue night
    call .larger
    ld   b, 12
    ld   h, a
    call .larger
    ld   c, a
    ld   b, 26
    call .larger
    ld   d, a
    ld   b, h
    jp   LightAmbient
.larger                                     ; a = the larger of b and e
    ld   a, e
    cp   b
    ret  nc
    ld   a, b
    ret

ReadKeys:
    ld   a, JOYP_GET_CTRL_PAD
    call .read
    swap a
    ld   b, a
    ld   a, JOYP_GET_BUTTONS
    call .read
    or   b
    ld   b, a                               ; buttons in the low half, D-pad in the high half
    ldh  a, [hKeys]
    cpl
    and  b
    ldh  [hPressed], a
    ld   a, b
    ldh  [hKeys], a
    ld   a, JOYP_GET_NONE
    ldh  [rJOYP], a
    ret
.read
    ldh  [rJOYP], a
    ldh  a, [rJOYP]
    ldh  a, [rJOYP]
    ldh  a, [rJOYP]
    ldh  a, [rJOYP]
    cpl
    and  $0F
    ret

; Walk one dot at a time. hX, hY is where the feet are.
Walk:
    ldh  a, [hClock]
    and  1
    ret  nz
    ldh  a, [hKeys]
    ld   b, a
    ldh  a, [hX]
    ld   d, a
    ldh  a, [hY]
    ld   e, a
    bit  B_PAD_DOWN, b
    jr   z, .notDown
    inc  e
    xor  a
    ldh  [hFace], a
.notDown
    bit  B_PAD_UP, b
    jr   z, .notUp
    dec  e
    ld   a, 1
    ldh  [hFace], a
.notUp
    call .try
    bit  B_PAD_RIGHT, b
    jr   z, .notRight
    inc  d
    ld   a, 2
    ldh  [hFace], a
.notRight
    bit  B_PAD_LEFT, b
    jr   z, .try
    dec  d
    ld   a, 3
    ldh  [hFace], a
.try                                        ; move to d, e unless something solid is there
    ld   a, d
    sub  3
    call IsSolid
    jr   nz, .blocked
    ld   a, d
    add  3
    call IsSolid
    jr   nz, .blocked
    ld   a, d
    ldh  [hX], a
    ld   a, e
    ldh  [hY], a
    ret
.blocked
    ldh  a, [hX]
    ld   d, a
    ldh  a, [hY]
    ld   e, a
    ret

; Is there something solid at column a, just above line e? Returns nz if so.
IsSolid:
    push de
    srl  a
    srl  a
    srl  a
    ld   d, a                               ; tile column
    ld   a, e
    dec  a
    and  $F8                                ; tile row * 8
    ld   l, a
    ld   h, 0
    ld   c, d
    ld   d, h
    ld   e, l
    add  hl, hl                             ; * 16
    srl  e
    add  hl, de                             ; * 20
    ld   d, HIGH(Solid)
    ld   e, c
    add  hl, de
    ld   a, [hl]
    pop  de
    and  a
    ret

PlaceSprites:
    ld   hl, wSprites
    ldh  a, [hX]
    ld   c, a
    ldh  a, [hY]
    ld   b, a
    ; the lantern, in the hand on the side the gardener faces
    push bc
    ldh  a, [hFace]
    ld   de, LanternX
    add  e
    ld   e, a
    ld   a, [de]
    add  c
    ld   c, a
    ld   a, b
    add  2
    ld   b, a
    ld   d, $F0 + 6
    ld   e, 1                               ; sprite palette 1
    call .put
    pop  bc
    ; the gardener
    ldh  a, [hFace]
    ld   e, 0
    cp   3
    jr   nz, .notLeft
    dec  a
    ld   e, OAM_XFLIP
.notLeft
    add  a
    add  $F0
    ld   d, a
    ld   a, c
    add  4
    ld   c, a
    call .put
    ; the moth flies around the lamp
    ldh  a, [hClock]
    ld   e, a
    ld   d, HIGH(Sine)
    ld   a, [de]
    add  84
    ld   c, a
    ld   a, e
    add  a
    add  64
    ld   e, a
    ld   a, [de]
    sra  a
    add  80
    ld   b, a
    ld   d, $F0 + 8
    ld   e, 2
    call .put
    ; >>> LIGHT: the lantern in the status bar uses the second set, so it doesn't glow
    ld   bc, (128 + 14) << 8 | (22 + 8)
    ld   d, $F0 + 6
    ld   e, 1 | LIGHT_SECOND
.put
    ld   a, b
    ld   [hl+], a
    ld   a, c
    ld   [hl+], a
    ld   a, d
    ld   [hl+], a
    ld   a, e
    ld   [hl+], a
    ret

Copy:                                       ; bc bytes from de to hl
    ld   a, [de]
    ld   [hl+], a
    inc  de
    dec  bc
    ld   a, b
    or   c
    jr   nz, Copy
    ret
CopyScreen:                                 ; 20 by 18 from de to the map
    ld   hl, $9800
    ld   b, 18
.row
    ld   c, 20
.tile
    ld   a, [de]
    ld   [hl+], a
    inc  de
    dec  c
    jr   nz, .tile
    push bc
    ld   bc, 12
    add  hl, bc
    pop  bc
    dec  b
    jr   nz, .row
    ret
SpriteCopy:
    ld   a, HIGH(wSprites)
    ldh  [rDMA], a
    ld   a, 40
.wait
    dec  a
    jr   nz, .wait
    ret
SpriteCopyEnd:


DayPalettes:    INCBIN "palettes.bin"
                INCBIN "sprite_palettes.bin"
NightPalettes:  INCBIN "night_palettes.bin"
                INCBIN "night_sprite_palettes.bin"
Map:            INCBIN "map.bin"
Attributes:     INCBIN "attributes.bin"
Tiles:          INCBIN "tiles.bin"
TilesEnd:
SpriteTiles:    INCBIN "sprites.bin"
SpriteTilesEnd:

SECTION "Small tables", ROM0, ALIGN[8]
Solid: INCBIN "solid.bin"                   ; 1 where the gardener can't walk
    ds ALIGN[8]
Sine:
FOR N, 256
    db MUL(22.0, SIN(N * 1.0 / 256)) >> 16
ENDR
LanternX: db 8, -1, 8, 0                    ; down, up, right, left

SECTION "Sprites", WRAM0, ALIGN[8]
wSprites: ds 160
SECTION "Variables", HRAM
hSpriteCopy: ds SpriteCopyEnd - SpriteCopy
hFrame:   db
hKeys:    db
hPressed: db
hClock:   db
hX:       db
hY:       db
hFace:    db ; 0 down, 1 up, 2 right, 3 left
hLamp:    db
hIsDay:   db
hDay:     db
hLight:   db
