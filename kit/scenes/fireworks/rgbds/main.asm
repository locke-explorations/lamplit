; Fireworks over a harbor town. Plays without the light part too.
; With the light part, the fireworks and their reflections give light. Seen in an emulator.
; Left and right: walk   A: launch
; Lines marked ">>> LIGHT" are everything the light needs. The rest is an ordinary game.
; SPDX-License-Identifier: MIT
INCLUDE "light.inc"                         ; >>> LIGHT
INCLUDE "effects.inc"                       ; >>> LIGHT: lights that move
INCLUDE "fireworks_light.inc"               ; >>> LIGHT: the table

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

    ld   hl, fireworks_light                ; >>> LIGHT: hand over the table
    call LightSet                           ; >>> LIGHT
    xor  a
    ldh  [hNext], a
    ldh  [hFace], a
    ld   hl, wShells
    ld   b, SHELLS * 4
.shell
    ld   [hl+], a
    dec  b
    jr   nz, .shell
    ld   a, 72
    ldh  [hX], a
    ld   a, 40
    ldh  [hWait], a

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
    call nz, Launch
    ldh  a, [hWait]                         ; nobody launches for a while: one goes up by itself
    inc  a
    ldh  [hWait], a
    cp   64
    call z, Launch
    call Walk
    ld   hl, wSprites
    call PlacePeople
    call Shells
    call HideRest
    jp   Loop

DEF SHELLS EQU 3                            ; four bytes each: time (0 is unused), x, y, how high it will go
DEF RISE   EQU 40                           ; it bursts at this time, and is gone 124 pictures later

; >>> LIGHT: every shell has a sprite palette of its own, 0 to 2. Its three colors flash when it bursts, and die away.
; Its reflection in the water uses the second set of marks, and is fainter.
Glow:
    ldh  a, [hClock]                        ; one shell in each picture: a wave changes only every 4 pictures
    and  3
    cp   SHELLS
    ret  z
    ld   e, a
    add  a
    add  a
    add  LOW(wShells)
    ld   l, a
    ld   h, HIGH(wShells)
    ld   a, [hl]
    sub  RISE
    jr   nc, .burst
    ld   a, 16                              ; still rising: the wave at its usual brightness
.burst
    ldh  [hFlash], a
    ld   a, e
    add  a
    add  a
    ld   d, a                               ; palette * 4
    ld   c, LIGHT_GLOW*9
    ld   e, 1
    call .mark
    ld   c, LIGHT_GLOW*7
    ld   e, 2
    call .mark
    ld   c, LIGHT_GLOW*4
    ld   e, 2 - $40                         ; the reflection, in the second set
    call .mark
    ld   c, LIGHT_GLOW*5
    ld   e, 1 - $40
.mark
    ld   b, LIGHT_FLASH
    ldh  a, [hFlash]
    call LightWave
    ld   a, LIGHT_OBJ
    add  d
    add  e
    ld   b, a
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
    cp   148
    jr   z, .notRight
    inc  c
.notRight
    bit  5, b                               ; left
    jr   z, .notLeft
    ld   a, FLIP
    ldh  [hFace], a
    ld   a, c
    cp   4
    jr   z, .notLeft
    dec  c
.notLeft
    ld   a, c
    ldh  [hX], a
    ret

; A shell goes up from where you stand. If all three are in the air, the oldest makes room.
Launch:
    xor  a
    ldh  [hWait], a
    ldh  a, [hNext]
    inc  a
    cp   SHELLS
    jr   nz, .same
    xor  a
.same
    ld   c, a
    add  a
    add  a
    add  LOW(wShells)
    ld   l, a
    ld   h, HIGH(wShells)
    ld   a, [hl]
    and  a
    jr   z, .free
    cp   RISE + 32                          ; it hasn't been seen to burst yet
    ret  c
.free
    ld   a, c
    ldh  [hNext], a
    ld   a, 1
    ld   [hl+], a
    ldh  a, [hX]
    ld   [hl+], a
    ld   a, 112
    ld   [hl+], a
    ldh  a, [hClock]                        ; how far it rises every picture: 1.75 to 2.25 dots, in quarters
    and  3
    cp   3
    jr   nz, .high
    dec  a
.high
    add  7
    ld   [hl], a
    ret

PlacePeople:
    ldh  a, [hX]                            ; you
    ld   c, a
    ld   b, 118
    ld   d, SPRITES + 8
    ldh  a, [hFace]
    or   BANK1 | 4
    ld   e, a
    call Put
    ld   e, BANK1 | 4                       ; and three who watch
    ld   c, 22
    call Put
    ld   c, 124
    call Put
    ld   d, SPRITES + 10
    ld   c, 132
    jp   Put

Shells:
    xor  a
.next
    ldh  [hShell], a
    call OneShell
    ldh  a, [hShell]
    inc  a
    cp   SHELLS
    jr   nz, .next
    ret

OneShell:
    ld   e, a                               ; de = its four bytes
    add  a
    add  a
    add  LOW(wShells)
    push hl
    ld   l, a
    ld   h, HIGH(wShells)
    ld   a, e
    or   BANK1
    ldh  [hAttribute], a                    ; sprite palette 0, 1 or 2
    ld   a, [hl]
    and  a
    jr   z, .none
    inc  a
    cp   RISE + 124
    jr   nz, .alive
    xor  a
.alive
    ld   [hl+], a
    ld   b, a
    ld   a, [hl+]
    ldh  [hMidX], a
    ld   a, b
    cp   RISE
    jr   nc, Burst
    ; rising: a trail of one spark
    and  3
    ld   d, a                               ; on 4 of 4 pictures it moves a quarter of its speed, rounded
    ld   a, [hl+]
    ld   c, a
    ld   a, [hl-]
    add  d
    srl  a
    srl  a
    ld   d, a
    ld   a, c
    sub  d
    ld   [hl], a
    ld   b, a
    ldh  a, [hMidX]
    ld   c, a
    ldh  a, [hAttribute]
    ld   e, a
    ld   d, SPRITES + 6
    pop  hl
    jp   Put
.none
    pop  hl
    ret

Burst:                                      ; [hl] = y of its middle, b = time
    ld   a, [hl]
    ldh  [hMidY], a
    ld   a, b
    sub  RISE
    srl  a
    srl  a                                  ; 0 to 30
    ld   e, a
    ld   d, SPRITES                         ; large sparks, then smaller ones, then dust
    cp   12
    jr   c, .size
    ld   d, SPRITES + 2
    cp   22
    jr   c, .size
    ld   d, SPRITES + 4
.size
    ld   a, d
    ldh  [hSpark], a
    ld   d, 0
    ld   hl, Spread
    add  hl, de
    ld   a, [hl]
    ldh  [hFar], a
    ld   e, 32
    add  hl, de
    ld   a, [hl]
    ldh  [hSlant], a
    add  hl, de
    ld   b, [hl]
    ldh  a, [hMidY]
    add  b                                  ; the whole burst sinks a little
    ldh  [hMidY], a
    pop  hl
    ld   de, Ways
.spark
    ld   a, [de]                            ; from left to right
    call Way
    ld   b, a
    ldh  a, [hMidX]
    add  b
    ld   c, a
    inc  de
    ld   a, [de]                            ; and from top to bottom
    call Way
    ld   b, a
    ldh  a, [hMidY]
    add  b
    ld   b, a
    inc  de
    push de
    ldh  a, [hSpark]
    ld   d, a
    ldh  a, [hAttribute]
    ld   e, a
    call Put
    pop  de
    ld   a, e
    and  2
    jr   z, .noReflection                   ; every other spark is seen in the water
    push de
    ld   a, b                               ; a quarter as far below the shore as it is above
    cpl
    inc  a
    add  96
    srl  a
    srl  a
    add  97
    ld   b, a
    ldh  a, [hAttribute]
    or   LIGHT_SECOND                       ; >>> LIGHT: with the fainter marks
    ld   e, a
    ld   d, SPRITES + 2
    ldh  a, [hSpark]
    cp   d
    jr   c, .small
    ld   d, a
.small
    call Put
    pop  de
.noReflection
    ld   a, e
    cp   LOW(Ways.end)
    jr   nz, .spark
    ret

; a = 0: nothing, 1: far, 2: slant, 3: -far, 4: -slant. Returns that distance
Way:
    and  a
    ret  z
    dec  a
    jr   z, .far
    dec  a
    jr   z, .slant
    dec  a
    jr   z, .minusFar
    ldh  a, [hSlant]
    cpl
    inc  a
    ret
.far
    ldh  a, [hFar]
    ret
.slant
    ldh  a, [hSlant]
    ret
.minusFar
    ldh  a, [hFar]
    cpl
    inc  a
    ret

Spread: INCBIN "spread.bin"                 ; for each of 32 steps: how far, on a slant, and how much it sinks

SECTION "Ways", ROM0, ALIGN[5]
Ways: db 1,0, 2,2, 0,1, 4,2, 3,0, 4,4, 0,3, 2,4 ; eight ways out from the middle
.end

SECTION "More of the game", ROM0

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
hWait:    db
hNext:    db
hShell:   db
hFlash:   db
hAttribute: db
hMidX:    db
hMidY:    db
hSpark:   db
hFar:     db
hSlant:   db

SECTION "Shells", WRAM0, ALIGN[4]
wShells: ds SHELLS * 4
