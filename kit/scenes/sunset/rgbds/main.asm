; Sunset over the sea, with a lighthouse. Plays without the light part too.
; With the light part, the sun, its path on the water, the stars and the lamp give light. Seen in an emulator.
; Left and right: turn the clock   A: the lighthouse
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "effects.inc"                       ; >>> LIGHT: lights that move
INCLUDE "sunset_light.inc"                  ; >>> LIGHT: the table

; Buttons, as ReadKeys returns them
DEF KEY_A     EQU $01
DEF KEY_B     EQU $02
DEF KEY_RIGHT EQU $10
DEF KEY_LEFT  EQU $20
DEF KEY_UP    EQU $40
DEF KEY_DOWN  EQU $80
; Sprites: 8 by 16 dots, their tiles stand at the end of video memory bank 1
DEF SPRITES EQU $C0
DEF BANK1   EQU $08                         ; attribute bit 3: the tile is in bank 1
DEF FLIP    EQU $20                         ; attribute bit 5: mirrored

SECTION "VBlank handler", ROM0[$40]
    push af
    ld   a, 1
    ldh  [hFrame], a
    pop  af
    reti

SECTION "STAT handler", ROM0[$48]           ; >>> LIGHT: the sky has another light every 8 lines
    jp   EveningLine                        ; >>> LIGHT

SECTION "Header", ROM0[$100]
    nop
    jp   Start
    ds   $150 - @, 0

SECTION "Game", ROM0
Start:
    di
    ld   sp, $E000
.wait                                       ; the screen may only be turned off in VBlank
    ldh  a, [$FF44]
    cp   144
    jr   nz, .wait
    xor  a
    ldh  [$FF40], a
    ldh  [$FF42], a                         ; no scrolling
    ldh  [$FF43], a
    ldh  [hKeys], a
    ldh  [hClock], a
    ld   hl, wSprites
    ld   b, 160
.clear
    ld   [hl+], a
    dec  b
    jr   nz, .clear

    ld   de, Tiles
    ld   hl, $8000
    ld   bc, TilesEnd - Tiles
    call Copy
    ld   de, Map
    call CopyScreen
    ld   a, 1
    ldh  [$FF4F], a                         ; bank 1: more tiles, the sprites, and the map's attributes
    ld   de, Tiles2
    ld   hl, $8000
    ld   bc, Tiles2End - Tiles2
    call Copy
    ld   de, SpriteTiles
    ld   hl, $8000 + SPRITES * 16
    ld   bc, SpriteTilesEnd - SpriteTiles
    call Copy
    ld   de, Attributes
    call CopyScreen
    xor  a
    ldh  [$FF4F], a
    ld   hl, Palettes
    ld   a, $80
    ldh  [$FF68], a
    ldh  [$FF6A], a
    ld   bc, 64 << 8 | $69                  ; 64 bytes for the background, then 64 for sprites
.background
    ld   a, [hl+]
    ldh  [c], a
    dec  b
    jr   nz, .background
    ld   bc, 64 << 8 | $6B
.sprites
    ld   a, [hl+]
    ldh  [c], a
    dec  b
    jr   nz, .sprites

    ld   hl, sunset_light                   ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    ld   a, 10                              ; the hour: 0 is day, 31 is night
    ldh  [hHour], a
    xor  a
    ldh  [hWait], a
    ldh  [hBack], a
    ldh  [hLamp], a
    ld   a, 16 + 3*10
    ldh  [hSun], a
    ld   hl, sunset_evening                 ; >>> LIGHT: the evening starts at that hour
    ldh  a, [hHour]                         ; >>> LIGHT
    call EveningStart                       ; >>> LIGHT

    ld   de, SpriteCopy                     ; the sprite copy has to run from high memory
    ld   hl, hSpriteCopy
    ld   bc, SpriteCopyEnd - SpriteCopy
    call Copy
    ld   a, %10010111                       ; screen on, tiles from $8000, tall sprites
    ldh  [$FF40], a
    ldh  a, [$FFFF]                         ; EveningStart has switched on the STAT interrupt
    or   1
    ldh  [$FFFF], a
    xor  a
    ldh  [$FF0F], a
    ei

Loop:
    halt
    ldh  a, [hFrame]
    and  a
    jr   z, Loop
    xor  a
    ldh  [hFrame], a
    ; ---- VBlank: everything that has to be ready before the next picture
    call hSpriteCopy
    ld   hl, hClock
    inc  [hl]
    call EveningFrame                       ; >>> LIGHT: the light of the hour, in 18 bands from the sky down to the sea
    call Glow
    ; ---- the rest has all the time of a picture
    call ReadKeys
    and  KEY_A
    jr   z, .notA
    ldh  a, [hLamp]                         ; the lighthouse
    xor  1
    ldh  [hLamp], a
.notA
    call Time
    call Sun
    ld   hl, wSprites
    call PlaceSun
    call PlaceLamp
    call PlaceGulls
    call HideRest
    jp   Loop

; Left and right turn the clock back and forth. Leave it alone, and it goes from day to night and back by itself.
Time:
    ld   d, 8                               ; pictures for each hour
    ldh  a, [hKeys]
    bit  4, a
    ld   e, 0                               ; right: later
    jr   nz, .set
    bit  5, a
    ld   e, 1                               ; left: earlier
    jr   nz, .set
    ld   d, 40
    jr   .same
.set
    ld   a, e
    ldh  [hBack], a
.same
    ldh  a, [hWait]
    inc  a
    ldh  [hWait], a
    cp   d
    ret  c
    xor  a
    ldh  [hWait], a
    ldh  a, [hBack]
    and  a
    ldh  a, [hHour]
    jr   nz, .back
    cp   31
    jr   z, .turn
    inc  a
    jr   .new
.back
    and  a
    jr   z, .turn
    dec  a
.new
    ldh  [hHour], a
    jp   EveningHour                        ; >>> LIGHT: the light glides to the new hour
.turn
    ldh  a, [hBack]
    xor  1
    ldh  [hBack], a
    ret

; The sun glides to its place for this hour: 16 + 3 * hour. After hour 24 it is behind the sea.
Sun:
    ldh  a, [hClock]
    and  3
    ret  nz
    ldh  a, [hHour]
    ld   b, a
    add  a
    add  b
    add  16
    ld   hl, hSun
    cp   [hl]
    ret  z
    jr   c, .up
    inc  [hl]
    ret
.up
    dec  [hl]
    ret

; >>> LIGHT: how bright the sun, its path on the water and the stars are depends on the hour.
Glow:
    ldh  a, [hHour]
    srl  a
    ld   e, a
    ld   d, 0
    ld   hl, SunGlow
    add  hl, de
    ld   c, [hl]
    ld   b, LIGHT_OBJ + 1
    call LightMark
    inc  b
    call LightMark
    ld   e, 16
    add  hl, de
    ld   c, [hl]
    ld   b, LIGHT_BG + 3*4 + 3              ; steady: on so much water a flicker would blink
    call LightMark
    add  hl, de
    ld   c, [hl]
    ld   b, LIGHT_BG + 3
    call LightMark
    ld   c, LIGHT_GLOW*8                    ; the lamp of the lighthouse
    ld   b, LIGHT_PULSE
    ldh  a, [hClock]
    call LightWave
    ld   b, LIGHT_OBJ + 1*4 + 1
    call LightMark
    inc  b
    jp   LightMark
; one mark for every two hours: the sun, its path, the stars
SunGlow: db $00,$00,$00,$00,$10,$10,$20,$20, $20,$30,$30,$20,$00,$00,$00,$00
         db $00,$00,$00,$00,$10,$10,$20,$20, $20,$30,$30,$20,$10,$00,$00,$00
         db $00,$00,$00,$00,$00,$00,$00,$00, $00,$00,$10,$10,$20,$20,$30,$30

PlaceSun:                                   ; 24 by 32 dots
    ldh  a, [hSun]
    cp   90
    ret  nc                                 ; it has set
    ld   b, a
    ld   c, 40
    ld   de, SPRITES << 8 | BANK1
.column
    call Put
    inc  d
    inc  d
    ld   a, b
    add  16
    ld   b, a
    call Put
    inc  d
    inc  d
    ld   a, b
    sub  16
    ld   b, a
    ld   a, c
    add  8
    ld   c, a
    cp   64
    jr   nz, .column
    ret

PlaceLamp:                                  ; it lights by itself at hour 16. A changes that
    ldh  a, [hHour]
    swap a
    and  1
    ld   b, a
    ldh  a, [hLamp]
    xor  b
    ret  z
    ld   bc, 17 << 8 | 141
    ld   de, (SPRITES + 12) << 8 | BANK1 | 1
    jp   Put

PlaceGulls:                                 ; two gulls, until dusk
    ldh  a, [hHour]
    cp   18
    ret  nc
    ld   d, SPRITES + 14
    ldh  a, [hClock]
    ld   c, a
    bit  4, a
    jr   z, .wings
    ld   d, SPRITES + 16
.wings
    ld   b, 34
    ld   e, BANK1 | 1
    call Put
    ld   a, c
    sub  14
    ld   c, a
    ld   b, 41
    jp   Put

; ---- helpers, the same in every scene

; One 8 by 16 sprite. hl = next place in wSprites, b = y, c = x (of its corner on the screen), d = tile, e = attributes.
; Keeps bc and de.
Put:
    ld   a, b
    add  16
    ld   [hl+], a
    ld   a, c
    add  8
    ld   [hl+], a
    ld   a, d
    ld   [hl+], a
    ld   a, e
    ld   [hl+], a
    ret

; Hide the sprites from hl to the end of the list.
HideRest:
    ld   a, l
    cp   LOW(wSprites) + 160
    ret  nc
    ld   [hl], 0
    add  4
    ld   l, a
    jr   HideRest

ReadKeys:                                   ; a = hPressed: buttons that went down just now. hKeys: all that are down
    ld   a, $20
    call .read
    swap a
    ld   b, a
    ld   a, $10
    call .read
    or   b
    ld   b, a
    ldh  a, [hKeys]
    cpl
    and  b
    ldh  [hPressed], a
    ld   a, b
    ldh  [hKeys], a
    ld   a, $30
    ldh  [$FF00], a
    ldh  a, [hPressed]
    ret
.read
    ldh  [$FF00], a
    REPT 6
    ldh  a, [$FF00]
    ENDR
    cpl
    and  $0F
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
.byte
    ld   a, [de]
    ld   [hl+], a
    inc  de
    dec  c
    jr   nz, .byte
    push bc
    ld   bc, 12
    add  hl, bc
    pop  bc
    dec  b
    jr   nz, .row
    ret
SpriteCopy:
    ld   a, HIGH(wSprites)
    ldh  [$FF46], a
    ld   a, 40
.wait
    dec  a
    jr   nz, .wait
    ret
SpriteCopyEnd:

INCLUDE "sunset_evening.inc"                ; >>> LIGHT: the evening, 32 hours from day to night

Tiles:        INCBIN "tiles.bin"
TilesEnd:
Tiles2:       INCBIN "tiles2.bin"
Tiles2End:
SpriteTiles:  INCBIN "sprites.bin"
SpriteTilesEnd:
Map:          INCBIN "map.bin"
Attributes:   INCBIN "attributes.bin"
Palettes:     INCBIN "palettes.bin"
              INCBIN "sprite_palettes.bin"

SECTION "Sprites", WRAM0, ALIGN[8]
wSprites: ds 160

SECTION "Fast memory", HRAM
hSpriteCopy: ds SpriteCopyEnd - SpriteCopy
hFrame:   db
hClock:   db
hKeys:    db
hPressed: db
hHour:    db
hWait:    db
hBack:    db                                ; 1: the clock runs backwards
hLamp:    db
hSun:     db
