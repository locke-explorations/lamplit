; Cartridge stress: MBC5 + 128 KB RAM. Live light on, HBlank DMA running, and the CPU writes the mapper and cartridge RAM without pause.
; Synthetic test only, not a game. build.sh makes it in five versions.
; SPDX-License-Identifier: MIT
; Copyright (C) 2026 locke-explorations
INCLUDE "hardware.inc"
INCLUDE "light.inc"
SECTION "H",ROM0[$100]
 nop
 jp Start
 ds $150-@,0
SECTION "G",ROM0
Start:
 di
 ld sp,$E000
.w ldh a,[rLY]
 cp 144
 jr nz,.w
 xor a
 ldh [rLCDC],a
IF DEF(FAST)
 ld a,1
 ldh [$FF4D],a
 stop
 nop
ENDC
 ld a,$0A
 ld [$0000],a      ; cartridge RAM on
 ; background: palette 0 color 0 grey, tile 1 all color 3 bright
 ld hl,$8000
 xor a
 ld b,16
.t0 ld [hl+],a
 dec b
 jr nz,.t0
 ld a,$FF
 ld b,16
.t1 ld [hl+],a
 dec b
 jr nz,.t1
 ld hl,$9800
 ld bc,$400
.m xor a
 ld [hl+],a
 dec bc
 ld a,b
 or c
 jr nz,.m
 ld a,1
 ld [$9800+32*7+9],a
 ld [$9800+32*7+10],a
 ld a,1
 ldh [rVBK],a
 ld hl,$9800
 ld bc,$400
.m2 xor a
 ld [hl+],a
 dec bc
 ld a,b
 or c
 jr nz,.m2
 ldh [rVBK],a
 ld a,$80
 ldh [rBGPI],a
 ld hl,Pal
 ld b,8
.p ld a,[hl+]
 ldh [rBGPD],a
 dec b
 jr nz,.p
 ; light: 64 marks, ambient, on
 ld a,$80
 ldh [rLIGHTADDR],a
 xor a
 ld b,3
.z ldh [rLIGHTDATA],a
 dec b
 jr nz,.z
 ld a,$C0
 ldh [rLIGHTDATA],a
 xor a
 ld b,60
.z2 ldh [rLIGHTDATA],a
 dec b
 jr nz,.z2
 ld a,20
 ldh [rLIGHTDATA],a
 ldh [rLIGHTDATA],a
 ld a,40
 ldh [rLIGHTDATA],a
 ld a,1
 ldh [rLIGHTDATA],a
 ld a,$91
 ldh [rLCDC],a
 ld a,SRC
 ldh [$FF51],a
 xor a
 ldh [$FF52],a
 ld a,$10          ; VRAM $9000, tiles nobody shows
 ldh [$FF53],a
 xor a
 ldh [$FF54],a
 ld hl,$A000
 ld d,0
 ld e,1
Loop:
REPT 7
 ld a,e
 ld [$2000],a      ; bank e
 ld a,d
 ld [hl],a         ; cartridge RAM
 xor $5A
 ld [$2000],a
 inc d
ENDR
 inc l
 ld a,l
 and $0F
 ld l,a
 ld a,d
 rrca
 and $0F
 inc a
.slip dec a          ; shift the next writes against the picture
 jr nz,.slip
 bit 0,l
 jr z,.odd
 nop
.odd
 ldh a,[$FF55]       ; HBlank DMA done? start again
 rlca
 jr nc,.go
 ld a,SRC
 ldh [$FF51],a
 xor a
 ldh [$FF52],a
 ld a,$10
 ldh [$FF53],a
 xor a
 ldh [$FF54],a
 ldh a,[$FF43]     ; fine scroll moves the start of HBlank by single dots
 inc a
 and 7
 ldh [$FF43],a
 ld a,$87
 ldh [$FF55],a
.go inc e
 ld a,e
 and $0F
 ld e,a
 jp Loop
Pal: dw $2108,$2108,$2108,$7FFF
SECTION "B1",ROMX,BANK[1]
 ds 256,$33
