; demo-lake.asm: the water in demo.asm. Down: skip a stone, the way the walker looks. lake-rom.js fills in the rest.
; SPDX-License-Identifier: MIT
DEF LAKE_BANK  EQU $3012                        ; its bank: NAME.lake at 4000. At 4400 one page: where drops may fall (32 bytes, 1 is yes),
                                                ; then the stone's way, 3 bytes for each refresh: how far, y, and the line of the lake if it touches. 255: the end
DEF WIND       EQU $3013                        ; a small drop whenever these bits of the clock are 0. 0: never
DEF WIND_LINES EQU $3014                        ; bits for a line from 4 to lines - 6
DEF LAKE_HALF  EQU $3015                        ; nearer than this line a stone makes a big splash
SECTION "what lake-rom.js has to know",ROM0[$3020]
    dw GlowLakeAt+1,GlowLakeOut,hGlowNext
    db LOW(hGlowIe),LOW(hGlowScratch),LOW(hGlowTop),LOW(hGlowLow),HIGH(wGlowWater)
SECTION "water program",ROM0[$1000]             ; written by water.js for the lake's place, up to 2FFF
GlowLake: ds 3
GlowWavesEven: ds 3
GlowWavesOdd: ds 3
GlowDropBig: ds 3
GlowDropMid: ds 3
GlowDropSmall: ds 3
    ds $3000-@
SECTION "water tables",ROM0[$3400]
    ds $C00
SECTION "water heights",WRAM0,ALIGN[8]
wGlowWater:: ds 2304
wPlan: ds 256
SECTION "water variables",WRAM0
wStone: ds 1                                    ; 0: none, or which refresh of its way
wStoneX: ds 1
wStoneY: ds 1
wFrom: ds 1                                     ; where it was thrown, and which way
wWay: ds 1
wDown: ds 1
wClock: ds 1
wGust: ds 1
wWaterEnd:

SECTION "water",ROM0
WaterStart:                                     ; screen off
    ld a,[LAKE_BANK]
    ld [$2000],a
    ld hl,$4400
    ld de,wPlan
.plan:
    ld a,[hl+]
    ld [de],a
    inc e
    jr nz,.plan
    ld a,[LAKE_BANK]
    ld hl,$4000
    call GlowLakeLoad                           ; first this, it moves some tiles
    ld hl,wStone
    ld b,wWaterEnd-wStone
    xor a
.clear:
    ld [hl+],a
    dec b
    jr nz,.clear
    ld hl,$8880                                 ; the stone, near and far: tiles 88 to 8B
    ld b,64
.wipe:
    ld [hl+],a
    dec b
    jr nz,.wipe
    ld hl,$8885
    ld a,$18
    ld [hl+],a
    ld a,$1C
    ld [hl+],a
    ld a,$20
    ld [hl+],a
    ld a,$3C
    ld [hl],a
    ld hl,$88A7
    ld a,$10
    ld [hl],a
    ld a,$08
    ld l,$A6
    ld [hl+],a
    inc l
    ld a,$18
    ld [hl],a
    ld a,$80                                    ; its colors, if there's no walker to set them
    ldh [$FF6A],a
    ld hl,.colors
    ld c,$6B
    ld b,8
.color:
    ld a,[hl+]
    ldh [c],a
    dec b
    jr nz,.color
    ret
.colors:
    dw 0,$0C63,$2D4A,$56B5

WaterSprite:                                    ; between two pictures
    ld hl,$FE04
    ld a,[wStoneY]
    ld [hl+],a
    ld a,[wStoneX]
    add 4
    ld [hl+],a
    ld a,[wStone]
    cp 45
    ld a,$88
    jr c,.near
    ld a,$8A
.near:
    ld [hl+],a
    ld [hl],0
    ret

Water:                                          ; once in every refresh
    ld a,$20
    call Pad
    and 8
    ld b,a
    ld a,[wDown]
    cpl
    and b
    ld c,a
    ld a,b
    ld [wDown],a
    ld hl,wStone
    ld a,c
    and a
    jr z,.fly
    ld a,[hl]
    and a
    jr nz,.fly
    inc [hl]
    ld a,[wTurn]
    ld [wWay],a
    ld a,[GROUND]                               ; without a walker the way starts at the left edge
    and a
    jr z,.from
    ld a,[wX]
    sub 4
.from:
    ld [wFrom],a
.fly:
    ld a,[hl]
    and a
    jr z,.wind
    inc [hl]
    dec a
    ld b,a
    add a
    add b
    add 32
    ld l,a
    ld h,HIGH(wPlan)
    ld a,[hl+]
    cp 255
    jr z,.gone
    ld b,a
    ld a,[wWay]
    and a
    ld a,[wFrom]
    jr z,.right
    sub b
    jr nc,.there
.gone:
    xor a
    ld [wStone],a
    ld [wStoneY],a
    jr .wind
.right:
    add b
    jr c,.gone
    cp 160
    jr nc,.gone
.there:
    ld [wStoneX],a
    ld b,a
    ld a,[hl+]
    ld [wStoneY],a
    ld a,[hl]
    and a
    jr z,.wind
    ld e,a                                      ; it touches the water
    ld a,[LAKE_HALF]
    dec a
    cp e
    ld hl,Splash
    jr c,.big
    ld l,LOW(Splash)+4
.big:
    ld c,$20
REPT 4
    ld a,[hl+]
    ldh [c],a
    inc c
ENDR
    ld a,b
    call .sliver
    ret z
    ld b,a
    ld a,[LAKE_HALF]
    dec a
    cp e
    ld a,b
    jp c,GlowDropBig
    jp GlowDropMid
.wind:
    ld hl,wClock
    inc [hl]
    ld a,[WIND]
    and a
    jr z,.step
    and [hl]
    jr nz,.step
    call .random
    and 15
    inc a
    inc a
    call .there2
    jr z,.step
    ld b,a
    call .random
    ld e,a
    ld a,[WIND_LINES]
    and e
    add 4
    ld e,a
    ld a,b
    call GlowDropSmall
.step:
    ldh a,[$FF44]                               ; late already? Then the water waits, not the game
    cp 60
    jr c,.go
    cp 144
    ret c
.go:
    jp GlowLakeStep
.sliver:                                        ; A: x. Gives A: sliver, Z: no drop here
    srl a
    srl a
    srl a
.there2:
    ld l,a
    ld h,HIGH(wPlan)
    bit 0,[hl]
    ret
.random:
    ld a,[wGust]
    ld l,a
    add a
    add a
    add l
    add 73
    ld [wGust],a
    swap a
    ret
SECTION "splash",ROM0,ALIGN[4]
Splash:
    db $30,$71,$33,$80, $30,$41,$22,$80         ; near, far
