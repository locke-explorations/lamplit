; game.asm: the smallest game around a glowing scene. A shows the next look. Start opens a text box over the lower lines.
; Build: sh build.sh (needs RGBDS 1.0.1, and first: node ../make.js ../lanterns/scene.json ../lanterns/out)
; SPDX-License-Identifier: MIT
; With a lake (build.sh makes both): the parts between IF DEF(GLOW_LAKE) and ENDC. B throws a stone into the water.
INCLUDE "../player/glow.asm"
INCLUDE "scene.inc"
DEF BOX EQU 112                                 ; first line of the text box
IF DEF(GLOW_LAKE)
INCLUDE "../player/lake.asm"
INCLUDE "scene_water.asm"
REDEF BOX EQU GLOW_LAKE+GLOW_LAKE_LINES+8
ENDC

SECTION "vblank int",ROM0[$40]
    jp VBlank
SECTION "stat int",ROM0[$48]
    jp GlowLine
SECTION "header",ROM0[$100]
    nop
    jp Start
    ds $150-@,0

SECTION "game",ROM0[$150]
Start:
    di
    ld sp,$E000
    ld a,1                                      ; 1. double speed
    ldh [$FF4D],a
    ld a,$30
    ldh [$FF00],a
    stop
.wait: ldh a,[$FF44]                            ; 2. screen off, in the pause between two pictures
    cp 145
    jr nz,.wait
    xor a
    ldh [$FF40],a
    ldh [$FF42],a
    ldh [$FF43],a
    ldh [hGlowText],a
    ld hl,wLook                                 ; work memory starts with random values, so clear yours
    ld b,wEnd-wLook
.clear: ld [hl+],a
    dec b
    jr nz,.clear
    ld hl,$FE00
    ld b,160
.oam: ld [hl+],a
    dec b
    jr nz,.oam
    inc a
    ldh [hRomBank],a
    call Box
    ld a,BANK(scene_Tiles)                      ; 3. the scene's tiles, once
    ld b,$60                                    ; the window is on, its map is at 9C00
    call GlowLoad
IF DEF(GLOW_LAKE)
    ld a,BANK(scene_Lake)                       ; and its lake, after GlowLoad
    ld hl,scene_Lake
    call GlowLakeLoad
ENDC
    ld hl,scene_Look                            ; 4. how it looks at first
    call GlowLook
    ld a,7                                      ; 5. interrupts and screen on
    ldh [$FF4B],a
    ld a,200
    ldh [$FF45],a
    ldh [$FF4A],a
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
    halt
    nop
    ld a,[wFrame]                               ; once for every picture
    ld hl,wSeen
    cp [hl]
    jr z,Loop
    ld [hl],a
    ld a,$10
    ldh [$FF00],a
    ldh a,[$FF00]
    ldh a,[$FF00]
    ldh a,[$FF00]
    cpl
    ld b,a
    ld a,$30
    ldh [$FF00],a
    ld a,[wKeys]
    cpl
    and b
    ld c,a                                      ; buttons that have just been pressed
    ld a,b
    ld [wKeys],a
    bit 0,c
    jr z,.box
    ld a,[wLook]                                ; A: the next look. This is all it takes to change the light
    inc a
    cp scene_COUNT                              ; how many there are
    jr c,.ok
    xor a
.ok: ld [wLook],a
    ld e,a
    ld d,0
    ld hl,scene_Look
    add hl,de
    add hl,de
    add hl,de
    push bc
    call GlowLook
    pop bc
.box:
    bit 3,c
    jr z,.water
    ldh a,[hGlowText]                           ; Start: text box over the lower lines, or none
    xor BOX
    ld [wBox],a
.water:
IF DEF(GLOW_LAKE)                               ; the water moves once for every picture, or something falls into it
    bit 1,c
    jr z,.step
    ld a,10                                     ; x / 8
    ld e,GLOW_LAKE_LINES/2                      ; line of the lake
    call GlowDropBig
    jp Loop
.step:
    call GlowLakeStep
ENDC
    jp Loop

VBlank:
    push af
    push hl
    push de
    push bc
    ld a,[wBox]
    ldh [hGlowText],a
    and a
    jr nz,.at
    ld a,200                                    ; below the screen
.at: ldh [$FF4A],a
    call GlowFrame                              ; first thing, always
    ld hl,wFrame
    inc [hl]
    pop bc
    pop de
    pop hl
    pop af
    reti

Box:                                            ; the text box: tiles in half 1 of video memory, palette 0 to 3 only
    ld a,1
    ldh [$FF4F],a
    ld hl,$9000
    ld de,Letters
    ld b,LettersEnd-Letters
.t: ld a,[de]
    inc de
    ld [hl+],a
    dec b
    jr nz,.t
    ld hl,$9C00
    ld bc,1024
.a: ld a,$08
    ld [hl+],a
    dec bc
    ld a,b
    or c
    jr nz,.a
    xor a
    ldh [$FF4F],a
    ld hl,$9C00
    ld bc,1024
.m: xor a
    ld [hl+],a
    dec bc
    ld a,b
    or c
    jr nz,.m
    ld hl,$9C21
    ld de,Text
.w: ld a,[de]
    inc de
    and a
    ret z
    ld [hl+],a
    jr .w
Text: db 1,2,3,3,4,0                            ; hello
MACRO letter
    REPT 8
    db %\1,%\1
    SHIFT
    ENDR
ENDM
Letters:
    ds 16,0
    letter 01000010,01000010,01000010,01111110,01000010,01000010,01000010,00000000
    letter 01111110,01000000,01000000,01111100,01000000,01000000,01111110,00000000
    letter 01000000,01000000,01000000,01000000,01000000,01000000,01111110,00000000
    letter 00111100,01000010,01000010,01000010,01000010,01000010,00111100,00000000
LettersEnd:
GlowTextColors::                                ; palettes 0 to 3 while the text box is open
    REPT 4
    dw $2063,$56B5,$56B5,$7FFF
    ENDR

SECTION "variables",WRAM0
wLook: ds 1
wFrame: ds 1
wSeen: ds 1
wKeys: ds 1
wBox: ds 1
wEnd:
