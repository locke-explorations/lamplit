; Fireflies over a meadow, and a girl with a jar. Plays without the light part too.
; With the light part, the fireflies give light. Seen in an emulator.
; D-pad: walk into fireflies to catch them   A: let them go
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "effects.inc"                       ; >>> LIGHT: lights that move
INCLUDE "fireflies_light.inc"               ; >>> LIGHT: the table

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

    ld   hl, fireflies_light                ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    xor  a
    ldh  [hFace], a
    ldh  [hRest], a
    ldh  [hCaught], a
    ld   a, 80
    ldh  [hX], a
    ld   a, 80
    ldh  [hY], a
    ld   de, Homes                          ; every firefly starts at home
    ld   hl, wFlies
    ld   b, FLIES
.fly
    ld   a, [de]
    ld   [hl+], a
    inc  de
    ld   a, [de]
    ld   [hl+], a
    inc  de
    xor  a
    ld   [hl+], a
    dec  b
    jr   nz, .fly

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
    call nz, OpenJar
    ldh  a, [hRest]
    and  a
    jr   z, .rested
    dec  a
    ldh  [hRest], a
.rested
    call Walk
    ld   hl, wSprites
    call PlaceGirl
    call Flies
    call HideRest
    jp   Loop

DEF FLIES EQU 10                            ; three bytes each: x, y, in the jar or not

; >>> LIGHT: eight groups of fireflies glow one after the other: sprite palettes 2 to 5, in the first and the second set.
; Four groups in one picture, four in the next. The jar shines brighter with every firefly in it.
Glow:
    ldh  a, [hClock]
    and  1
    ld   d, LIGHT_OBJ + 2*4 + 1             ; which mark
    ld   e, 0                               ; how much later this group glows
    jr   z, .group
    ld   d, LIGHT_OBJ + LIGHT_SECOND_MARKS + 2*4 + 1
    ld   e, 32
.group
    ldh  a, [hClock]
    add  e
    ld   b, LIGHT_FIREFLY
    ld   c, LIGHT_GLOW*13
    call LightWave
    ld   b, d
    call LightMark
    ld   a, e
    add  64
    ld   e, a
    ld   a, d
    add  4
    ld   d, a
    and  %00011100
    cp   6*4
    jr   nz, .group
    ldh  a, [hCaught]
    and  a
    jr   z, .empty
    add  4
.empty
    swap a
    ld   c, a                               ; LIGHT_GLOW * (caught + 4)
    ld   b, LIGHT_OBJ + 1*4 + 1
    jp   LightMark

Walk:                                       ; one dot every other picture
    ldh  a, [hClock]
    and  1
    ret  nz
    ldh  a, [hKeys]
    ld   b, a
    ldh  a, [hX]
    ld   c, a
    ldh  a, [hY]
    ld   e, a                               ; where she stands now, in case the pond is in the way
    ld   d, c
    bit  4, b                               ; right
    jr   z, .notRight
    xor  a
    ldh  [hFace], a
    ld   a, c
    cp   142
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
    ldh  a, [hY]
    bit  6, b                               ; up
    jr   z, .notUp
    cp   44
    jr   z, .notUp
    dec  a
.notUp
    bit  7, b                               ; down
    jr   z, .notDown
    cp   103
    jr   z, .notDown
    inc  a
.notDown
    ldh  [hY], a
    sub  62                                 ; the pond: x less than 70, y from 62 to 91
    cp   30
    ret  nc
    ldh  a, [hX]
    cp   70
    ret  nc
    ld   a, d
    ldh  [hX], a
    ld   a, e
    ldh  [hY], a
    ret

; Everyone flies home, and for two seconds none can be caught.
OpenJar:
    ld   a, 120
    ldh  [hRest], a
    xor  a
    ldh  [hCaught], a
    ld   hl, wFlies + 2
    ld   de, 3
    ld   b, FLIES
.next
    ld   [hl], a
    add  hl, de
    dec  b
    jr   nz, .next
    ret

PlaceGirl:
    ldh  a, [hX]                            ; the jar, in the hand in front
    ld   c, a
    ldh  a, [hFace]
    and  a
    ld   a, 11
    jr   z, .right
    ld   a, -3
.right
    add  c
    ldh  [hJarX], a
    ld   c, a
    ldh  a, [hY]
    add  13
    ldh  [hJarY], a
    ld   b, a
    ld   de, (SPRITES + 2*8) << 8 | BANK1 | 1
    call Put
    ldh  a, [hKeys]
    and  KEY_LEFT | KEY_RIGHT | KEY_UP | KEY_DOWN
    ld   d, SPRITES                         ; standing
    jr   z, .still
    ldh  a, [hClock]
    and  8
    add  d
    ld   d, a                               ; or one foot forward
.still
    ldh  a, [hX]
    ld   c, a
    ldh  a, [hY]
    ld   b, a
    ldh  a, [hFace]
    or   BANK1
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


; Every firefly flies rounds near its home. hl = next place in wSprites
Flies:
    xor  a
.next
    ldh  [hFly], a
    call OneFly
    ldh  a, [hFly]
    inc  a
    cp   FLIES
    jr   nz, .next
    ret

OneFly:
    push hl
    ld   e, a                               ; de = its three bytes
    add  a
    add  e
    add  LOW(wFlies)
    ld   e, a
    ld   d, HIGH(wFlies)
    ldh  a, [hFly]
    add  a
    ld   c, a
    ld   b, 0
    ld   hl, Homes
    add  hl, bc                             ; hl = its home
    ldh  a, [hFly]
    swap a
    ld   c, a                               ; every one is somewhere else on its round
    ldh  a, [hClock]
    add  c
    srl  a
    srl  a
    call PathAt
    add  [hl]
    inc  hl
    ld   b, a                               ; b = where it wants to be, from left to right
    ldh  a, [hFly]
    swap a
    ld   c, a
    ldh  a, [hClock]
    srl  a
    add  c
    and  63
    call PathAt
    sra  a
    add  [hl]
    ld   c, a                               ; c = and from top to bottom
    ld   h, d
    ld   l, e
    inc  l
    inc  l
    ld   a, [hl-]
    dec  l
    and  a
    jr   z, .free
    ldh  a, [hJarX]                         ; it is in the jar, and goes where the jar goes
    ld   [hl+], a
    ldh  a, [hJarY]
    add  8
    ld   [hl], a
    pop  hl
    ret
.free
    ld   a, b                               ; one dot closer to where it wants to be
    call Closer
    inc  l
    ld   a, c
    call Closer
    ld   b, [hl]
    dec  l
    ld   c, [hl]
    ldh  a, [hRest]
    and  a
    jr   nz, .put
    ldh  a, [hJarX]                         ; does it touch the jar?
    sub  c
    add  6
    cp   13
    jr   nc, .put
    ldh  a, [hJarY]
    add  10
    sub  b
    add  8
    cp   17
    jr   nc, .put
    inc  l
    inc  l
    ld   [hl], 1
    ldh  a, [hCaught]
    inc  a
    ldh  [hCaught], a
    pop  hl
    ret
.put
    ldh  a, [hFly]
    and  3
    add  BANK1 | 2                          ; sprite palettes 2 to 5
    ld   e, a
    ldh  a, [hFly]
    and  4                                  ; >>> LIGHT: 4 to 7 use the second set of marks
    add  a
    add  a
    or   e
    ld   e, a
    ld   d, SPRITES + 2*8 + 2
    pop  hl
    jp   Put

; a = Path[a]. Keeps the rest.
PathAt:
    push hl
    add  LOW(Path)
    ld   l, a
    adc  HIGH(Path)
    sub  l
    ld   h, a
    ld   a, [hl]
    pop  hl
    ret

; [hl] goes one step towards a
Closer:
    cp   [hl]
    ret  z
    jr   c, .less
    inc  [hl]
    ret
.less
    dec  [hl]
    ret

Homes: db 24,80, 56,72, 30,106, 78,104, 98,76, 142,92, 112,119, 50,121, 82,46, 140,118
Path:  INCBIN "path.bin"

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
hY:       db
hFace:    db
hJarX:    db
hJarY:    db
hCaught:  db                                ; how many are in the jar
hRest:    db                                ; how long none can be caught
hFly:     db

SECTION "Fireflies", WRAM0, ALIGN[5]
wFlies: ds FLIES * 3
