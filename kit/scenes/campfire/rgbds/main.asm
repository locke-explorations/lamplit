; A campfire in a clearing. Plays without the light part too.
; With the light part, the flames, the sparks and the moon give light. Seen in an emulator.
; Left and right: walk   A: put wood on the fire
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "effects.inc"                       ; >>> LIGHT: lights that move
INCLUDE "campfire_light.inc"                ; >>> LIGHT: the table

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

    ld   hl, campfire_light                 ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    xor  a
    ldh  [hFed], a
    ldh  [hFace], a
    ld   a, 46
    ldh  [hX], a

    ld   de, SpriteCopy                     ; the sprite copy has to run from high memory
    ld   hl, hSpriteCopy
    ld   bc, SpriteCopyEnd - SpriteCopy
    call Copy
    ld   a, %10010111                       ; screen on, tiles from $8000, tall sprites
    ldh  [$FF40], a
    ld   a, 1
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
    call Fire
    ; ---- the rest has all the time of a picture
    call ReadKeys
    and  KEY_A
    jr   z, .notA
    ld   a, 240                             ; the fire burns high for 4 seconds
    ldh  [hFed], a
.notA
    ldh  a, [hFed]
    and  a
    jr   z, .notFed
    dec  a
    ldh  [hFed], a
.notFed
    call Walk
    ld   hl, wSprites
    call PlaceCamper
    call PlaceSparks
    call PlaceFire
    call HideRest
    jp   Loop

; >>> LIGHT: the three colors of the flames flicker. After you add wood they are brighter for a while.
Fire:
    ld   e, 0                               ; e = extra brightness
    ldh  a, [hFed]
    cp   40
    jr   c, .usual
    ld   e, LIGHT_GLOW
.usual
    ld   hl, campfire_light + 64 + 32 + 1   ; sprite palette 0, color 1, in the table's first set
    ld   d, LIGHT_OBJ + 1
.color
    ld   a, [hl+]
    add  e
    ld   c, a
    ld   b, LIGHT_FIRE
    ldh  a, [hClock]
    call LightWave
    ld   b, d
    call LightMark
    inc  d
    ld   a, d
    cp   LIGHT_OBJ + 4
    jr   nz, .color
    ret

Walk:                                       ; one dot every other picture
    ldh  a, [hClock]
    and  1
    ret  nz
    ldh  a, [hKeys]
    ld   b, a
    ldh  a, [hX]
    bit  4, b                               ; right
    jr   z, .notRight
    cp   144
    jr   z, .notRight
    inc  a
    ldh  [hX], a
    ld   c, a
    xor  a
    ldh  [hFace], a
    ld   a, c
.notRight
    bit  5, b                               ; left
    ret  z
    and  a
    ret  z
    dec  a
    ldh  [hX], a
    ld   a, FLIP
    ldh  [hFace], a
    ret

; The camper walks in front of the fire, so they throw a long shadow.
PlaceCamper:
    ldh  a, [hKeys]
    and  KEY_LEFT | KEY_RIGHT
    ld   d, SPRITES + 5*8                   ; standing
    jr   z, .still
    ldh  a, [hClock]
    and  8
    add  d
    ld   d, a                               ; or one foot forward
.still
    ldh  a, [hX]
    ld   c, a
    ld   b, 102
    ldh  a, [hFace]
    or   BANK1 | 1                          ; sprite palette 1
    ld   e, a
    ; falls through

; A picture of 16 by 32 dots, from four sprites. b = y, c = x, d = first tile, e = attributes
Put32:
    ld   a, c
    bit  5, e
    jr   z, .first
    add  8                                  ; mirrored: the left half stands on the right
    ld   c, a
.first
    call .half
    ld   a, c
    bit  5, e
    jr   z, .second
    sub  16
.second
    add  8
    ld   c, a
.half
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
    ret

PlaceFire:
    ldh  a, [hClock]
    rrca
    rrca
    rrca
    and  3
    cp   3
    jr   nz, .three
    ld   a, 1                               ; pictures 0, 1, 2, 1
.three
    ld   d, a
    ldh  a, [hFed]
    cp   40
    jr   c, .usual
    ldh  a, [hClock]
    rrca
    rrca
    rrca
    and  1
    add  3                                  ; the big fire: 3, 4
    ld   d, a
.usual
    ld   a, d
    add  a
    add  a
    add  a
    add  SPRITES
    ld   d, a
    ld   e, BANK1
    ld   bc, 90 << 8 | 76
    jr   Put32

; Sparks rise and sway: 2, or 5 after you add wood
PlaceSparks:
    ld   b, 2
    ldh  a, [hFed]
    and  a
    jr   z, .count
    ld   b, 5
.count
    ld   c, 0                               ; each has a clock of its own
.spark
    push bc
    ldh  a, [hClock]
    add  a
    add  c
    srl  a
    srl  a                                  ; how high, 0 to 63
    ld   e, a
    cpl
    inc  a
    add  102
    ld   b, a
    ld   a, c
    swap a
    and  7
    ld   d, a
    ld   a, e
    push hl
    and  15
    ld   hl, Sway
    add  l
    ld   l, a
    adc  h
    sub  l
    ld   h, a
    ld   a, [hl]
    pop  hl
    add  d
    add  77
    ld   c, a
    ld   de, (SPRITES + 7*8) << 8 | BANK1 | 2
    call Put
    pop  bc
    ld   a, c
    add  73
    ld   c, a
    dec  b
    jr   nz, .spark
    ret
Sway: db 0, 1, 2, 3, 3, 4, 4, 4, 3, 3, 2, 1, 1, 0, 0, 0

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
hX:       db
hFace:    db
hFed:     db
