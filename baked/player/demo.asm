; demo.asm: walk past the lamps and switch them. The maker puts a scene behind this program, nothing here has to be changed.
; Left, right: walk. A: light or put out the nearest lamp. B: all of them.
; Or it shows pictures that are lit already, one after the other. A, right: next. B, left: the one before. Start: stop, go on.
; SPDX-License-Identifier: MIT
INCLUDE "glow.asm"
IF DEF(GLOW_LAKE)                               ; with a lake: Down skips a stone
DEF GLOW_WATER_HERE EQU 1
INCLUDE "lake.asm"
INCLUDE "demo-lake.asm"
DEF WALK EQU $78                                ; first tile of the walker
ELSE
DEF WALK EQU $68
ENDC

; what the maker fills in
DEF LAMPS     EQU $3000                         ; how many, 1 to 4. 0: pictures
DEF LEVELS    EQU $3001                         ; levels of each lamp, 2 to 5. Or how many pictures
DEF GROUND    EQU $3002                         ; line of the walker's feet, 0: no walker
DEF START_ON  EQU $3003                         ; bit for each lamp that is lit at the start. Or refreshes for each picture, 0: only the buttons
DEF LAMP_X    EQU $3004                         ; 4 bytes
DEF WEIGHT    EQU $3008                         ; 1, levels, levels squared ...
DEF WALKER    EQU $3010                         ; colors of the walker's bank 1 table: 20 places x looks x 6 bytes
DEF LOOKS     EQU $3100                         ; 3 bytes for each look: bank, address

SECTION "vblank int",ROM0[$40]
    jp VBlank
SECTION "stat int",ROM0[$48]
    jp GlowLine
SECTION "header",ROM0[$100]
    nop
    jp Start
    ds $150-@,0

SECTION "main",ROM0[$150]
Start:
    di
    ld sp,$E000
    ld a,1
    ldh [$FF4D],a
    ld a,$30
    ldh [$FF00],a
    stop
.wait: ldh a,[$FF44]
    cp 145
    jr nz,.wait
    xor a
    ldh [$FF40],a
    ldh [$FF42],a
    ldh [$FF43],a
    ldh [hGlowText],a
    ld hl,$C000
    ld b,0
.clr: ld [hl+],a
    dec b
    jr nz,.clr
    ld hl,$FE00
    ld b,160
.oam: ld [hl+],a
    dec b
    jr nz,.oam
    inc a
    ldh [hRomBank],a
    ld b,$06                                    ; tall sprites
    call GlowLoad
IF DEF(GLOW_LAKE)
    call WaterStart
ENDC
    ld hl,Walk
    ld de,$8000+WALK*16
    ld b,WalkEnd-Walk
.spr: ld a,[hl+]
    ld [de],a
    inc de
    dec b
    jr nz,.spr
    ld a,76
    ld [wX],a
    ld a,$A7
    ld [wSeed],a
    ld a,[START_ON]
    ld [wGoal],a
    ld a,$80                                    ; sound on
    ldh [$FF26],a
    ld a,$77
    ldh [$FF24],a
    ld a,$FF
    ldh [$FF25],a
    ld a,3
    ld [wBeat],a
    ld a,[LAMPS]
    and a
    call nz,Light                               ; the first look, before the screen goes on
    ld a,[LAMPS]
    and a
    call z,Show
    ld a,200
    ldh [$FF45],a
    ld a,$40
    ldh [$FF41],a
    xor a
    ldh [$FF0F],a
    ld a,3
    ldh [$FFFF],a
    ldh a,[hGlowLow]
    ldh [$FF40],a
    ei
Loop:
    ld a,[wDone]
    ld b,a
.sleep: ld a,[wDone]                            ; once for every refresh
    cp b
    jr z,.sleep
    ld a,[LAMPS]
    and a
    jr z,.pictures
    call Buttons
    call Light
    call Colors
IF DEF(GLOW_LAKE)
    call Water
ENDC
    jr Loop
.pictures:
    call Pictures
IF DEF(GLOW_LAKE)
    call Water
ENDC
    jr Loop

VBlank:
    push af
    push hl
    push de
    push bc
    call GlowFrame
    ld a,[GROUND]
    and a
    jr z,.none
    ld hl,$FE00
    add 16-15
    ld [hl+],a
    ld a,[wX]
    ld [hl+],a
    ld a,[wStep]                                ; standing, or one of two steps
    and $08
    rrca
    rrca
    add WALK
    ld b,a
    ld a,[wMoved]
    and a
    ld a,b
    jr nz,.m
    ld a,WALK
.m: ld [hl+],a
    ld a,[wTurn]
    ld [hl],a
    ld a,$82
    ldh [$FF6A],a
    ld hl,wColors
    ld c,$6B
REPT 6
    ld a,[hl+]
    ldh [c],a
ENDR
.none:
IF DEF(GLOW_LAKE)
    call WaterSprite
ENDC
    ld hl,wDone
    inc [hl]
    pop bc
    pop de
    pop hl
    pop af
    reti

Buttons:
    ld a,$20
    ldh [$FF00],a
    ldh a,[$FF00]
    ldh a,[$FF00]
    ld b,a
    xor a
    ld [wMoved],a
    ld hl,wX
    bit 0,b
    jr nz,.r
    ld a,[hl]
    cp 158
    jr nc,.r
    xor a
    ld [wTurn],a
    call .step
    jr nz,.r
    inc [hl]
.r: bit 1,b
    jr nz,.l
    ld a,[hl]
    cp 11
    jr c,.l
    ld a,$20
    ld [wTurn],a
    call .step
    jr nz,.l
    dec [hl]
.l: ld a,$10
    ldh [$FF00],a
    ldh a,[$FF00]
    ldh a,[$FF00]
    ldh a,[$FF00]
    ldh a,[$FF00]
    cpl
    and 3
    ld b,a
    ld a,$30
    ldh [$FF00],a
    ld a,[wKeys]
    cpl
    and b
    ld c,a
    ld a,b
    ld [wKeys],a
    bit 1,c
    jr nz,.all
    bit 0,c
    ret z
    ; the nearest lamp
    ld a,[LAMPS]
    ld b,a
    ld hl,LAMP_X
    ld de,$FF01                                 ; D: smallest distance, E: its bit
    ld c,1
.near:
    ld a,[wX]
    sub 4
    sub [hl]
    jr nc,.pos
    cpl
    inc a
.pos: cp d
    jr nc,.far
    ld d,a
    ld e,c
.far: inc hl
    sla c
    dec b
    jr nz,.near
    ld a,[wGoal]
    xor e
    ld [wGoal],a
    and e
    ret z
    ld hl,Notes
.note: srl e
    jr c,.play
    inc hl
    inc hl
    jr .note
.play:
    ld a,$80
    ldh [$FF16],a
    ld a,$A5
    ldh [$FF17],a
    ld a,[hl+]
    ldh [$FF18],a
    ld a,[hl]
    ldh [$FF19],a
    ret
.all:
    ld a,[LAMPS]
    ld b,a
    xor a
.bits: scf
    rla
    dec b
    jr nz,.bits
    ld b,a
    ld a,[wGoal]
    cp b
    ld a,b
    jr nz,.set
    xor a
.set: ld [wGoal],a
    ret
.step:                                          ; three dots in four refreshes. Z: move
    ld a,1
    ld [wMoved],a
    ld a,[wStep]
    inc a
    ld [wStep],a
    and 3
    cp 3
    jr z,.rest
    xor a
    ret
.rest: and a
    ret
Notes:                                          ; E5, G5, B5, D6
    dw $8000|1849,$8000|1881,$8000|1915,$8000|1936

Light:                                          ; every fourth refresh the lamps move one level, a burning one flickers
    ld hl,wBeat
    inc [hl]
    ld a,[hl]
    and 3
    ret nz
    ld a,[LAMPS]
    ld b,a
    ld a,[wGoal]
    ld c,a
    ld hl,wLevel
    ld de,WEIGHT
    xor a
    ld [wSum],a
.lamp:
    srl c
    jr c,.on
    ld a,[hl]
    and a
    jr z,.set
    dec [hl]
    jr .set
.on:
    ld a,[LEVELS]
    dec a
    cp [hl]
    jr z,.flicker
    inc [hl]
    jr .set
.flicker:
    ld a,[LEVELS]
    cp 3
    jr c,.set
    ld a,[wSeed]                                ; now and then one level down
    ld [wOld],a
    add a
    add a
    add a,73
    push hl
    ld hl,wOld
    add [hl]
    ld [wSeed],a
    pop hl
    xor b
    and $38
    jr nz,.set
    dec [hl]
.set:
    ld a,[hl+]                                  ; add level times weight
    push bc
    ld b,a
    ld a,[de]
    ld c,a
    inc de
    xor a
    inc b
    jr .in
.mul: add c
.in: dec b
    jr nz,.mul
    ld c,a
    ld a,[wSum]
    add c
    ld [wSum],a
    pop bc
    dec b
    jr nz,.lamp
    ld a,[wSum]
    ld [wLook],a
    ld c,a
    ld b,0
    ld hl,LOOKS
    add hl,bc
    add hl,bc
    add hl,bc
    jp GlowLook

Pictures:
    ld a,$20
    call Pad                                    ; right 0, left 1
    ld d,a
    ld a,$10
    call Pad                                    ; A 0, B 1, start 3
    or d
    ld b,a
    ld a,[wKeys]
    cpl
    and b
    ld c,a
    ld a,b
    ld [wKeys],a
    bit 3,c
    jr z,.go
    ld a,[wGoal]                                ; the timer, on or off
    and a
    ld a,0
    jr nz,.set
    ld a,[START_ON]
.set: ld [wGoal],a
.go:
    bit 0,c
    jr nz,.next
    bit 1,c
    jr nz,.before
    ld a,[wGoal]
    and a
    ret z
    ld hl,wBeat
    inc [hl]
    cp [hl]
    jr z,.next
    ret nc
.next:
    ld a,[LEVELS]
    ld b,a
    ld a,[wLook]
    inc a
    cp b
    jr c,.show
    xor a
    jr .show
.before:
    ld a,[wLook]
    sub 1
    jr nc,.show
    ld a,[LEVELS]
    dec a
.show:
    ld [wLook],a
Show:
    xor a
    ld [wBeat],a
    ld a,[wLook]
    ld c,a
    ld b,0
    ld hl,LOOKS
    add hl,bc
    add hl,bc
    add hl,bc
    jp GlowLook
Pad:                                            ; A: $20 for the arrows, $10 for the buttons. Gives a bit for each that is down
    ldh [$FF00],a
REPT 4
    ldh a,[$FF00]
ENDR
    ld e,a
    ld a,$30
    ldh [$FF00],a
    ld a,e
    cpl
    and 15
    ret

Colors:                                         ; the walker stands in the light too: WALKER + (look * 20 + place) * 6
    ld a,[wLook]
    ld l,a
    ld h,0
    ld d,h
    ld e,l
    add hl,hl
    add hl,hl
    add hl,de
    add hl,hl
    add hl,hl                                   ; look * 20
    ld a,[wX]
    sub 4
    srl a
    srl a
    srl a
    ld e,a
    add hl,de
    add hl,hl                                   ; times 6
    ld d,h
    ld e,l
    add hl,hl
    add hl,de
    ld a,[WALKER]
    ld e,a
    ld a,[WALKER+1]
    ld d,a
    add hl,de
    ld de,wColors
    ld b,6
.c: ld a,[hl+]
    ld [de],a
    inc de
    dec b
    jr nz,.c
    ret

Walk:                                           ; . clear, 1 dark, 2 coat, 3 light
MACRO spr
REPT _NARG
    DEF lo = 0
    DEF hi = 0
FOR I,8
    DEF ch EQUS STRSLICE(\1,I,I+1)
    IF !STRCMP("{ch}","1") || !STRCMP("{ch}","3")
    DEF lo |= $80>>I
    ENDC
    IF !STRCMP("{ch}","2") || !STRCMP("{ch}","3")
    DEF hi |= $80>>I
    ENDC
    PURGE ch
ENDR
    db lo,hi
    SHIFT
ENDR
ENDM
    spr "..1111..",".111111.",".1111111","..1333..","..13133.","..3333..",".222222.","2.2222..",".122221.",".112211.",".311113.","..1111..","..1.11..","..1..1..","..1..1..","..11.11."
    spr "..1111..",".111111.",".1111111","..1333..","..13133.","..3333..",".222222.","22.222..",".122221.",".112211.","..311113","..1111..",".11.11..",".1...1..","11...11.","1......."
WalkEnd:

SECTION "vars",WRAM0[$C000]
wX:: ds 1
wTurn: ds 1
wStep: ds 1
wMoved: ds 1
wKeys: ds 1
wGoal:: ds 1
wLevel: ds 4
wBeat: ds 1
wSeed: ds 1
wOld: ds 1
wSum: ds 1
wLook:: ds 1
wColors: ds 6
wDone: ds 1

SECTION "text",ROM0
GlowTextColors::
    ds 32,0
