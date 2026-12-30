; A street with paper lanterns, and someone to light them. Plays without the light part too.
; With the light part, the lanterns, the windows and the flame on the pole give light. Seen in an emulator.
; Left and right: walk   A: light a lantern, or put it out
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "effects.inc"                       ; >>> LIGHT: lights that move
INCLUDE "lanterns_light.inc"                ; >>> LIGHT: the table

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

    ld   hl, lanterns_light                 ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    xor  a
    ldh  [hFace], a
    ldh  [hReach], a
    ld   a, %00001011                       ; which lanterns burn: the first, the second and the fourth
    ldh  [hBurning], a
    ld   a, 84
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
    call Glow
    ; ---- the rest has all the time of a picture
    call ReadKeys
    and  KEY_A
    call nz, LightIt
    ldh  a, [hReach]
    and  a
    jr   z, .notReaching
    dec  a
    ldh  [hReach], a
    jr   .place                             ; the lamplighter stands still while the pole is up
.notReaching
    call Walk
.place
    ld   hl, wSprites
    call PlaceLanterns
    call PlaceLamplighter
    call HideRest
    jp   Loop

DEF LANTERNS EQU 5

; >>> LIGHT: every lantern has a sprite palette of its own, and flickers like a candle, each at its own time.
; One of them in each picture is enough: a wave changes only every 4 pictures.
Glow:
    ldh  a, [hClock]
    and  7
    cp   LANTERNS
    jr   nc, .spark
    ld   e, a
    swap a
    add  a
    add  e
    ld   d, a                               ; its own time: 33 pictures later for each
    ld   a, e
    add  a
    add  a
    add  LIGHT_OBJ + 1
    ld   e, a
    ld   c, LIGHT_GLOW*11
    call .mark
    inc  e
    ld   c, LIGHT_GLOW*9
.mark
    ldh  a, [hClock]
    add  d
    ld   b, LIGHT_CANDLE
    call LightWave
    ld   b, e
    jp   LightMark
.spark                                      ; the small flame on the pole
    ldh  a, [hClock]
    ld   b, LIGHT_FIRE
    ld   c, LIGHT_GLOW*9
    call LightWave
    ld   b, LIGHT_OBJ + 6*4 + 1
    jp   LightMark

Walk:                                       ; one dot every other picture
    ldh  a, [hClock]
    and  1
    ret  nz
    ldh  a, [hKeys]
    ld   b, a
    ldh  a, [hX]
    ld   c, a
    bit  4, b                               ; right
    jr   z, .notRight
    xor  a
    ldh  [hFace], a
    ld   a, c
    cp   144
    jr   z, .notRight
    inc  c
.notRight
    bit  5, b                               ; left
    jr   z, .notLeft
    ld   a, FLIP
    ldh  [hFace], a
    ld   a, c
    and  a
    jr   z, .notLeft
    dec  c
.notLeft
    ld   a, c
    ldh  [hX], a
    ret

; The pole goes up. If a lantern hangs there, it lights, or goes out.
LightIt:
    ld   a, 24
    ldh  [hReach], a
    call PoleX
    ld   b, a                               ; b = the tip of the pole
    ld   de, Places
    ld   c, 1                               ; c = the lantern's bit in hBurning
.next
    ld   a, [de]
    inc  de
    inc  de
    sub  b
    add  15                                 ; is the tip within 11 dots of its middle?
    cp   23
    jr   c, .found
    sla  c
    ld   a, c
    cp   1 << LANTERNS
    jr   nz, .next
    ret
.found
    ldh  a, [hBurning]
    xor  c
    ldh  [hBurning], a
    ret

; a = where the pole is, in the hand in front
PoleX:
    ldh  a, [hFace]
    and  a
    ldh  a, [hX]
    jr   z, .right
    sub  12
.right
    add  10
    ret

PlaceLanterns:
    ld   de, Places
    ldh  a, [hBurning]
    ldh  [hBits], a
    xor  a
.next
    ldh  [hLantern], a
    ld   a, [de]
    ld   c, a
    inc  de
    ld   a, [de]
    ld   b, a
    inc  de
    push de
    ldh  a, [hLantern]                      ; it swings one dot in the wind
    swap a
    ld   d, a
    ldh  a, [hClock]
    add  d
    and  64
    jr   z, .still
    inc  c
.still
    ld   hl, hBits
    srl  [hl]                               ; the next bit of hBurning
    ld   a, 7                               ; out: palette 7, grey paper
    jr   nc, .out
    ldh  a, [hLantern]                      ; it burns: the palette with its color
.out
    or   BANK1
    ld   e, a
    ldh  a, [hLantern]                      ; its place in wSprites: 8 bytes for each
    add  a
    add  a
    add  a
    ld   l, a
    ld   h, HIGH(wSprites)
    ld   d, SPRITES
    call Put
    ld   d, SPRITES + 2
    ld   a, c
    add  8
    ld   c, a
    call Put
    pop  de
    ldh  a, [hLantern]
    inc  a
    cp   LANTERNS
    jr   nz, .next
    ret

PlaceLamplighter:                           ; hl = next place in wSprites
    call PoleX
    ld   c, a
    ld   b, 82
    ldh  a, [hReach]
    and  a
    jr   z, .down
    ld   b, 50
.down
    ld   de, (SPRITES + 20) << 8 | BANK1 | 6
    call Put
    ld   a, b
    add  16
    ld   b, a
    ld   d, SPRITES + 22
    call Put
    ldh  a, [hReach]
    ld   d, a
    ldh  a, [hKeys]
    and  KEY_LEFT | KEY_RIGHT
    jr   z, .still
    ld   a, d
    and  a
    jr   nz, .still
    ldh  a, [hClock]
    and  8                                  ; one foot forward, or not
    jr   .step
.still
    xor  a
.step
    add  SPRITES + 4
    ld   d, a
    ldh  a, [hX]
    ld   c, a
    ld   b, 100
    ldh  a, [hFace]
    or   BANK1 | 5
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


Places: db 6,36, 38,41, 70,36, 102,41, 136,36 ; x and y of every lantern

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
hReach:   db                                ; how long the pole stays up
hBurning: db                                ; one bit for each lantern
hBits:    db
hLantern: db
