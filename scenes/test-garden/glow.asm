; SPDX-License-Identifier: GPL-3.0-only
; Copyright (C) 2026 locke-explorations
; One cartridge, two pictures. On any Game Boy Color it shows an ordinary night.
; On a chip with the light part it finds two extra registers, hands over 68 bytes, and the light is real.
DEF rLIDX EQU $FF78 ; table address, steps on after each write. Reads $4C when the light part is there, $FF on every ordinary machine
DEF rLDAT EQU $FF79
DEF MAXORB EQU 8
DEF NFLY EQU 9
SECTION "vbl",ROM0[$40]
  push af
  ld a,1
  ldh [hV],a
  pop af
  reti
SECTION "start",ROM0[$100]
  nop
  jp start
  ds $150-@,0
SECTION "main",ROM0[$150]
start:
  di
  ld sp,$dffe
.w ldh a,[$ff44]
  cp 144
  jr nz,.w
  xor a
  ldh [$ff40],a
  ld hl,$c000
  ld bc,$1000
.clr xor a
  ld [hl+],a
  dec bc
  ld a,b
  or c
  jr nz,.clr
  ld hl,$ff80
  ld b,$70
.ch ld [hl+],a
  dec b
  jr nz,.ch
  ld a,0
  ldh [$ff4f],a
  ld de,tiles0
  ld hl,$8000
  ld bc,4096
  call copy
  ld de,mapd
  ld hl,$9800
  ld bc,1024
  call copy
  ld a,1
  ldh [$ff4f],a
  ld de,tiles1
  ld hl,$8000
  ld bc,16*224
  call copy
  ld de,sprd
  ld hl,$8e00
  ld bc,512
  call copy
  ld de,attrd
  ld hl,$9800
  ld bc,1024
  call copy
  ; is the light part there?
  ldh a,[$ff78]
  cp $4c
  ld a,0
  jr nz,.no
  inc a
.no ldh [hLit],a
  ldh [hHas],a
  call palettes
  ; copy the sprite copy routine
  ld de,dmac
  ld hl,$fff0-$20
  ld b,dmae-dmac
.dc ld a,[de]
  ld [hl+],a
  inc de
  dec b
  jr nz,.dc
  call home
  ld a,1
  ldh [hAuto],a
  ld a,$ff
  ldh [hKeys],a
  xor a
  ldh [$ff0f],a
  inc a
  ldh [$ffff],a
  ld a,%10010111 ; picture on, tiles at 8000, tall sprites
  ldh [$ff40],a
  ei
loop:
  halt
  nop
  ldh a,[hV]
  or a
  jr z,loop
  xor a
  ldh [hV],a
  call $ffd0
  ldh a,[hCX]
  ldh [$ff43],a
  ldh a,[hCY]
  ldh [$ff42],a
  call glowfade
  ld hl,hT
  inc [hl]
  jr nz,.nt
  inc l
  inc [hl]
.nt call keys
  call move
  call camera
  call sprites
  jr loop

copy: ld a,[de]
  ld [hl+],a
  inc de
  dec bc
  ld a,b
  or c
  jr nz,copy
  ret

palettes: ; full-light colors plus the light table, or the painted night
  ld hl,palnight
  ldh a,[hLit]
  or a
  jr z,.n
  ld hl,palday
.n ld a,$80
  ldh [$ff68],a
  ldh [$ff6a],a
  ld b,64
.a call vwait
  ld a,[hl+]
  ldh [$ff69],a
  dec b
  jr nz,.a
  ld b,64
.b call vwait
  ld a,[hl+]
  ldh [$ff6b],a
  dec b
  jr nz,.b
  ldh a,[hHas]
  or a
  ret z
  ld hl,lightd
  ld a,$80
  ldh [$ff78],a
  ld b,67
.c ld a,[hl+]
  ldh [$ff79],a
  dec b
  jr nz,.c
  ldh a,[hLit]
  ldh [$ff79],a ; on or off
  ret
vwait: ldh a,[$ff41]
  and 2
  jr nz,vwait
  ret

glowfade: ; the fireflies of palettes 2 and 3 breathe: two table bytes each
  ldh a,[hLit]
  or a
  ret z
  ldh a,[hT]
  ld d,a
  ld a,$80|(32+2*4+1)
  call .one
  ld a,d
  add 128
  ld d,a
  ld a,$80|(32+3*4+1)
.one ldh [$ff78],a
  ld a,d
  bit 7,a
  jr z,.up
  cpl
.up srl a
  srl a
  srl a ; 0..15
  cp 10
  jr c,.ok
  ld a,9
.ok ld e,a
  swap a
  ldh [$ff79],a
  ld a,e
  sub 3
  jr nc,.p
  xor a
.p swap a
  ldh [$ff79],a
  ret

keys: ld a,$20
  ldh [$ff00],a
  ldh a,[$ff00]
  ldh a,[$ff00]
  and 15
  ld b,a
  ld a,$10
  ldh [$ff00],a
  ldh a,[$ff00]
  ldh a,[$ff00]
  ldh a,[$ff00]
  ldh a,[$ff00]
  and 15
  swap a
  or b
  ld b,a ; 0 = held. low: right left up down, high: A B select start
  ld a,$30
  ldh [$ff00],a
  ldh a,[hKeys]
  ld c,a
  ld a,b
  ldh [hKeys],a
  cp $ff
  jr z,.idle
  xor a
  ldh [hAuto],a
.idle ld a,b
  cpl
  and c
  ldh [hNew],a ; newly pressed
  bit 4,a
  call nz,orb
  ldh a,[hNew]
  bit 5,a
  call nz,clearorbs
  ldh a,[hNew]
  bit 6,a
  jr z,.ns
  ldh a,[hHas]
  or a
  jr z,.ns
  ldh a,[hLit]
  xor 1
  ldh [hLit],a
  jp palettes
.ns ret

home: ld a,84
  ldh [hX],a
  ld a,250
  ldh [hY],a
clearorbs: xor a
  ldh [hNorb],a
  ret
orb: ldh a,[hNorb]
  cp MAXORB
  jr c,.room
  xor a
  ldh [hNorb],a
.room ld e,a
  inc a
  ldh [hNorb],a
  ld d,0
  ld hl,wOX
  add hl,de
  ldh a,[hX]
  ld [hl],a
  ld hl,wOY
  add hl,de
  ldh a,[hY]
  ld [hl],a
  ret

; walk. In the show nobody has to press anything: a list of (keys, frames) does the walking
move: ldh a,[hKeys]
  ld b,a
  ldh a,[hAuto]
  or a
  jr z,.man
  ldh a,[hN]
  or a
  jr nz,.go
  ldh a,[hStep]
  ld e,a
  ld d,0
  ld hl,script
  add hl,de
  ld a,[hl+]
  or a
  jr nz,.new
  ldh [hStep],a
  ld hl,script
  ld a,[hl+]
  push af
  call home
  pop af
  ld hl,script+1
.new ldh [hCmd],a
  ld a,[hl]
  ldh [hN],a
  ldh a,[hStep]
  add 2
  ldh [hStep],a
  ldh a,[hCmd]
  bit 4,a
  call z,orb
.go ld hl,hN
  dec [hl]
  ldh a,[hCmd]
  ld b,a
.man xor a
  ldh [hWalk],a
  ldh a,[hT]
  and 1
  ret nz ; one step every second picture
  bit 0,b
  jr nz,.nr
  ld a,2
  ld c,0
  ld de,$0100
  call step
.nr bit 1,b
  jr nz,.nl
  ld a,2
  ld c,1
  ld de,$ff00
  call step
.nl bit 2,b
  jr nz,.nu
  ld a,1
  ld c,0
  ld de,$00ff
  call step
.nu bit 3,b
  ret nz
  xor a
  ld c,0
  ld de,$0001
step: ldh [hFace],a
  ld a,c
  ldh [hFlip],a
  ld a,1
  ldh [hWalk],a
  ldh a,[hX]
  add d
  ld d,a
  ldh a,[hY]
  add e
  ld e,a
  ; feet at (x,y): look up whether that square is solid
  sub 2
  and $f8
  ld l,a
  ld h,0
  add hl,hl
  add hl,hl
  ld a,d
  rrca
  rrca
  rrca
  and 31
  or l
  ld l,a
  push de
  ld de,solidd
  add hl,de
  pop de
  ld a,[hl]
  or a
  ret nz
  ld a,d
  cp 6
  ret c
  cp 250
  ret nc
  ld a,e
  cp 16
  ret c
  cp 254
  ret nc
  ld a,d
  ldh [hX],a
  ld a,e
  ldh [hY],a
  ret

camera: ldh a,[hX]
  sub 80
  jr nc,.a
  xor a
.a cp 96
  jr c,.b
  ld a,96
.b ldh [hCX],a
  ldh a,[hY]
  sub 80
  jr nc,.c
  xor a
.c cp 112
  jr c,.d
  ld a,112
.d ldh [hCY],a
  ret

; put: b = y on screen (0 = top, may be off), c = x, d = tile, e = attributes. hl = place in the list
put: ld a,b
  add 16
  cp 161
  jr nc,.off
  ld b,a
  ld a,c
  add 8
  cp 168
  jr nc,.off
  ld c,a
  ld [hl],b
  inc l
  ld [hl],c
  inc l
  ld [hl],d
  inc l
  ld [hl],e
  inc l
  ret
.off ld a,0
  ld [hl+],a
  inc l
  inc l
  inc l
  ret
sprites: ld hl,$c100
  ; lantern first so it is on top
  ldh a,[hFlip]
  or a
  ld a,3
  jr z,.lr
  ld a,-10
.lr ld d,a
  ldh a,[hFace]
  or a
  jr nz,.lk
  ld d,3
.lk ldh a,[hX]
  add d
  ld c,a
  ldh a,[hCX]
  cpl
  inc a
  add c
  ld c,a
  ldh a,[hY]
  sub 16
  ld b,a
  ldh a,[hCY]
  cpl
  inc a
  add b
  ld b,a
  ld d,$e0+18
  ld e,8|1
  push bc
  call put
  pop bc
  ldh a,[hX]
  sub 4
  ld c,a
  ldh a,[hCX]
  cpl
  inc a
  add c
  ld c,a
  ldh a,[hFace]
  add a
  ld d,a
  ldh a,[hFace]
  add d
  ld d,a ; face*3
  ldh a,[hWalk]
  ld e,a
  ldh a,[hKeys]
  ldh a,[hT]
  and 8
  jr z,.st
  ldh a,[hStepAnim]
.st ld a,0
  push af
  ldh a,[hCmd]
  pop af
  ; walking frame from the clock
  ldh a,[hMoving]
  or a
  jr z,.still
  ldh a,[hT]
  and 16
  ld a,1
  jr z,.still
  ld a,2
.still add d
  add a
  add $e0
  ld d,a
  ldh a,[hFlip]
  or a
  ld e,8|0
  jr z,.nf
  ld e,8|$20
.nf call put
  ; walking or not, remembered over the skipped picture
  ldh a,[hT]
  and 1
  jr nz,.keep
  ldh a,[hWalk]
  ldh [hMoving],a
.keep
  ; fireflies
  xor a
.fly ldh [hI],a
  push hl
  ld e,a
  ld d,0
  ld hl,flyx
  add hl,de
  ld c,[hl]
  ld hl,flyy
  add hl,de
  ld b,[hl]
  ld hl,flyp
  add hl,de
  ldh a,[hT]
  add [hl]
  ld e,a
  ld hl,sind
  add hl,de
  ld a,[hl]
  add c
  ld c,a
  ldh a,[hT]
  add a
  add e
  ld e,a
  ld hl,sind
  add hl,de
  ld a,[hl]
  sra a
  add b
  ld b,a
  pop hl
  ldh a,[hCX]
  cpl
  inc a
  add c
  ld c,a
  ldh a,[hCY]
  cpl
  inc a
  add b
  ld b,a
  ldh a,[hI]
  and 1
  add 8|2
  ld e,a
  ld d,$e0+20
  call put
  ldh a,[hI]
  inc a
  cp NFLY
  jr c,.fly
  ; orbs
  xor a
.orb ldh [hI],a
  ld e,a
  ldh a,[hNorb]
  cp e
  jr z,.rest
  push hl
  ld d,0
  ld hl,wOX
  add hl,de
  ld c,[hl]
  ld hl,wOY
  add hl,de
  ld b,[hl]
  ldh a,[hI]
  swap a
  add a
  ld e,a
  ldh a,[hT]
  add e
  ld e,a
  ld hl,sind
  add hl,de
  ld a,[hl]
  sra a
  add c
  sub 4
  ld c,a
  ld a,e
  add a
  ld e,a
  ld hl,sind
  add hl,de
  ld a,[hl]
  sra a
  sra a
  sra a
  add b
  sub 20
  ld b,a
  pop hl
  ldh a,[hCX]
  cpl
  inc a
  add c
  ld c,a
  ldh a,[hCY]
  cpl
  inc a
  add b
  ld b,a
  ldh a,[hI]
  and 3
  add 8|4
  ld e,a
  ld d,$e0+22
  call put
  ldh a,[hI]
  inc a
  jr .orb
.rest ld a,l
  cp 160
  ret nc
  xor a
  ld [hl+],a
  jr .rest

dmac: ld a,$c1
  ldh [$ff46],a
  ld a,40
.w dec a
  jr nz,.w
  ret
dmae:
; keys held (0 = pressed; low: right left up down; bit 4 clear = drop an orb), pictures
script:
  db $fb,130
  db $fa,70
  db $fe,16
  db $fb,84
  db $ff,50
  db $e7,40
  db $f7,44
  db $f7,16
  db $fd,130
  db $ef,60
  db $fe,40
  db $ee,90
  db $f6,28
  db $fe,50
  db $ef,70
  db $f7,30
  db $fd,30
  db $ff,60
  db $ed,40
  db $ff,80
  db 0
flyx: db 170,190,150,206,120,60,40,90,230
flyy: db 176,196,214,170,196,150,190,214,120
flyp: db 0,40,90,130,170,210,20,70,250
tiles0: INCBIN "tiles0.bin"
mapd: INCBIN "map.bin"
attrd: INCBIN "attr.bin"
SECTION "more",ROMX[$4000],BANK[1]
tiles1: INCBIN "tiles1.bin"
sprd: INCBIN "spr.bin"
palday: INCBIN "pal_day.bin"
palnight: INCBIN "pal_night.bin"
lightd: INCBIN "light.bin"
sind: INCBIN "sin.bin"
solidd: INCBIN "solid.bin"
SECTION "w",WRAM0[$c200]
wOX: ds MAXORB
wOY: ds MAXORB
SECTION "h",HRAM[$ff80]
hV: db
hT: dw
hLit: db
hHas: db
hX: db
hY: db
hCX: db
hCY: db
hKeys: db
hNew: db
hAuto: db
hN: db
hCmd: db
hStep: db
hFace: db
hFlip: db
hWalk: db
hMoving: db
hStepAnim: db
hI: db
hNorb: db
