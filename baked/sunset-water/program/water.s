; made by water.js, a lake on lines 80 to 111
; SPDX-License-Identifier: MIT
.module water
.globl lake_out
.area _CODE
; Jump here from the interrupt two lines above the lake's last line before it, its colors written. SP: the colors that follow.
_lake::
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 ld a,#0x20
 ldh (0x41),a
 xor a,a
 ldh (0x0F),a
 ld b,#208
 ld c,#0x42
 halt
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 ldh a,(245)
 and a,#0xFB
 ldh (0x40),a
 ld hl,#0xFF69
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
lake_go:
 ld h,b
 ld l,#0xA0
 nop
 nop
 nop
 nop
 nop
 nop
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,#4
 ldh (0x43),a
 ld l,#192
 xor a,a
 ldh (0x0F),a
 halt
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 xor a,a
 ldh (0x43),a
 ld hl,#0xFF69
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 ld h,b
 ld l,#0xE0
 nop
 nop
 nop
 nop
 nop
 nop
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,#4
 ldh (0x43),a
 ld l,#128
 inc h
 xor a,a
 ldh (0x0F),a
 halt
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 nop
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 ld a,(hl+)
 ldh (c),a
 inc b
 ld a,b
 cp a,#208+8
 jr z,lake_end
 nop
 nop
 nop
 nop
 nop
 nop
 xor a,a
 ldh (0x43),a
 ld hl,#0xFF69
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 jp lake_go
lake_end:
 ldh a,(246)
 ldh (0x40),a
 nop
 nop
 nop
 xor a,a
 ldh (0x43),a
 ld hl,#0xFF69
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 pop de
 ld (hl),e
 ld (hl),d
 xor a,a
 ldh (0x42),a
 ld a,#113
 ldh (0x45),a
 jp lake_out
_waves_even::
 push bc
 ld h,a
 add a,#4
 ldh (239),a
waves_even_go:
 ld a,h
 sub a,#208
 srl a
 ld d,a
 add a,a
 add a,d
 add a,#52
 ld d,a
 ld l,#1
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#65
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#33
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#160
 ld (hl),a
 dec d
 ld l,#2
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#66
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#34
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#161
 ld (hl),a
 dec d
 ld l,#5
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#69
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#37
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#164
 ld (hl),a
 dec d
 ld l,#6
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#70
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#38
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#165
 ld (hl),a
 dec d
 ld l,#7
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#71
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#39
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#166
 ld (hl),a
 dec d
 ld l,#8
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#72
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#40
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#167
 ld (hl),a
 dec d
 ld l,#9
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#73
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#41
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#168
 ld (hl),a
 dec d
 ld l,#10
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#74
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#42
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#169
 ld (hl),a
 dec d
 ld l,#11
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#75
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#43
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#170
 ld (hl),a
 dec d
 ld l,#12
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#76
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#44
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#171
 ld (hl),a
 dec d
 ld l,#13
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#77
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#45
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#172
 ld (hl),a
 dec d
 ld l,#14
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#78
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#46
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#173
 ld (hl),a
 dec d
 ld l,#15
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#79
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#47
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#174
 ld (hl),a
 dec d
 ld l,#16
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#80
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#48
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#175
 ld (hl),a
 dec d
 ld l,#17
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#81
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#49
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#176
 ld (hl),a
 dec d
 ld l,#18
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#82
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#50
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#177
 ld (hl),a
 dec d
 ld l,#19
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#83
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#51
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#178
 ld (hl),a
 dec d
 ld l,#20
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#84
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#52
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#179
 ld (hl),a
 dec d
 ld l,#65
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#1
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#97
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#224
 ld (hl),a
 inc d
 ld l,#66
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#2
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#98
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#225
 ld (hl),a
 dec d
 ld l,#69
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#5
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#101
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#228
 ld (hl),a
 inc d
 ld l,#70
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#6
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#102
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#229
 ld (hl),a
 dec d
 ld l,#71
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#7
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#103
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#230
 ld (hl),a
 inc d
 ld l,#72
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#8
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#104
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#231
 ld (hl),a
 dec d
 ld l,#73
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#9
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#105
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#232
 ld (hl),a
 inc d
 ld l,#74
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#10
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#106
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#233
 ld (hl),a
 dec d
 ld l,#75
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#11
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#107
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#234
 ld (hl),a
 inc d
 ld l,#76
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#12
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#108
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#235
 ld (hl),a
 dec d
 ld l,#77
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#13
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#109
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#236
 ld (hl),a
 inc d
 ld l,#78
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#14
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#110
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#237
 ld (hl),a
 dec d
 ld l,#79
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#15
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#111
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#238
 ld (hl),a
 inc d
 ld l,#80
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#16
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#112
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#239
 ld (hl),a
 dec d
 ld l,#81
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#17
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#113
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#240
 ld (hl),a
 inc d
 ld l,#82
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#18
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#114
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#241
 ld (hl),a
 dec d
 ld l,#83
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#19
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 dec h
 ld l,#115
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#242
 ld (hl),a
 inc d
 ld l,#84
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#20
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 dec h
 ld l,#116
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#243
 ld (hl),a
 dec d
 inc h
 ldh a,(239)
 cp a,h
 jp nz,waves_even_go
 pop bc
 ret
_waves_odd::
 push bc
 ld h,a
 add a,#4
 ldh (239),a
waves_odd_go:
 ld a,h
 sub a,#208
 srl a
 ld d,a
 add a,a
 add a,d
 add a,#52
 ld d,a
 ld l,#32
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#96
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#65
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#192
 ld (hl),a
 dec d
 ld l,#33
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#97
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#66
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#193
 ld (hl),a
 dec d
 ld l,#37
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#101
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#70
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#197
 ld (hl),a
 dec d
 ld l,#38
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#102
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#71
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#198
 ld (hl),a
 dec d
 ld l,#39
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#103
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#72
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#199
 ld (hl),a
 dec d
 ld l,#40
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#104
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#73
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#200
 ld (hl),a
 dec d
 ld l,#41
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#105
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#74
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#201
 ld (hl),a
 dec d
 ld l,#42
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#106
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#75
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#202
 ld (hl),a
 dec d
 ld l,#43
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#107
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#76
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#203
 ld (hl),a
 dec d
 ld l,#44
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#108
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#77
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#204
 ld (hl),a
 dec d
 ld l,#45
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#109
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#78
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#205
 ld (hl),a
 dec d
 ld l,#46
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#110
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#79
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#206
 ld (hl),a
 dec d
 ld l,#47
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#111
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#80
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#207
 ld (hl),a
 dec d
 ld l,#48
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#112
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#81
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#208
 ld (hl),a
 dec d
 ld l,#49
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#113
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#82
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#209
 ld (hl),a
 dec d
 ld l,#50
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#114
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#83
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#210
 ld (hl),a
 dec d
 ld l,#51
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#115
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#84
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#211
 ld (hl),a
 dec d
 ld l,#52
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#116
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#85
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#212
 ld (hl),a
 dec d
 inc h
 ld l,#96
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#32
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#1
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#128
 ld (hl),a
 inc d
 ld l,#97
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#33
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#2
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#129
 ld (hl),a
 inc d
 ld l,#101
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#37
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#6
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#133
 ld (hl),a
 dec d
 ld l,#102
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#38
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#7
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#134
 ld (hl),a
 inc d
 ld l,#103
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#39
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#8
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#135
 ld (hl),a
 dec d
 ld l,#104
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#40
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#9
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#136
 ld (hl),a
 inc d
 ld l,#105
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#41
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#10
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#137
 ld (hl),a
 dec d
 ld l,#106
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#42
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#11
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#138
 ld (hl),a
 inc d
 ld l,#107
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#43
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#12
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#139
 ld (hl),a
 dec d
 ld l,#108
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#44
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#13
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#140
 ld (hl),a
 inc d
 ld l,#109
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#45
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#14
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#141
 ld (hl),a
 dec d
 ld l,#110
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#46
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#15
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#142
 ld (hl),a
 inc d
 ld l,#111
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#47
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#16
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#143
 ld (hl),a
 dec d
 ld l,#112
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#48
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#17
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#144
 ld (hl),a
 inc d
 ld l,#113
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#49
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#18
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#145
 ld (hl),a
 dec d
 ld l,#114
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#50
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#19
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#146
 ld (hl),a
 inc d
 ld l,#115
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#51
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 add a,b
 ld l,#20
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 dec d
 ld a,(de)
 ld l,#147
 ld (hl),a
 dec d
 ld l,#116
 dec h
 ld a,(hl+)
 add a,(hl)
 sra a
 ld b,a
 ld l,#52
 inc h
 ld a,(hl+)
 adc a,(hl)
 sra a
 ld c,a
 adc a,b
 ld l,#21
 sub a,(hl)
 ld e,a
 ld a,(de)
 ld (hl),a
 ld a,c
 sub a,b
 ld e,a
 inc d
 ld a,(de)
 ld l,#148
 ld (hl),a
 dec d
 ldh a,(239)
 cp a,h
 jp nz,waves_odd_go
 pop bc
 ret
_drop_big::
 ld hl,#drop_big_is
 jr drop
_drop_mid::
 ld hl,#drop_mid_is
 jr drop
_drop_small::
 ld hl,#drop_small_is
 jr drop
drop:
 push bc
 ld b,a
 ld c,e
 ld d,h
 ld e,l
 ld a,(de)
 inc de
 add a,c
 ld c,a
 rrca
 rrca
 and a,#0x3F
 add a,#208
 ld h,a
 ld a,c
 and a,#3
 swap a
 add a,a
 add a,b
 dec a
 ld l,a
 ld a,(de)
 inc de
 ld c,a
drop_line:
 ld b,#6
drop_cell:
 ld a,(de)
 inc de
 add a,(hl)
 bit 7,a
 jr z,drop_ok
 cp a,#196
 jr nc,drop_ok
 ld a,#196
drop_ok:
 ld (hl+),a
 dec b
 jr nz,drop_cell
 ld a,l
 add a,#26
 ld l,a
 bit 7,l
 jr z,drop_same
 res 7,l
 inc h
drop_same:
 dec c
 jr nz,drop_line
 pop bc
 ret
drop_big_is:
 .db 253,9
 .db 255,253,252,253,255,0
 .db 255,251,245,245,251,255
 .db 249,235,226,235,249,255
 .db 251,234,210,210,234,251
 .db 243,215,196,215,243,254
 .db 251,234,210,210,234,251
 .db 249,235,226,235,249,255
 .db 255,251,245,245,251,255
 .db 255,253,252,253,255,0
drop_mid_is:
 .db 254,7
 .db 0,0,255,255,0,0
 .db 255,251,247,251,255,0
 .db 255,249,231,231,249,255
 .db 253,233,212,233,253,0
 .db 255,249,231,231,249,255
 .db 255,251,247,251,255,0
 .db 0,0,255,255,0,0
drop_small_is:
 .db 0,3
 .db 0,0,253,253,0,0
 .db 0,252,240,252,0,0
 .db 0,0,253,253,0,0
.area _WATER (ABS)
.org 0x3400
 .db 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
 .db 16,17,18,19,20,21,22,23,23,24,25,26,27,28,29,30
 .db 31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46
 .db 46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,197,198,199,200,201,202,203,204,205,206,207,208,209
 .db 210,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224
 .db 225,226,227,228,229,230,231,232,233,233,234,235,236,237,238,239
 .db 240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255
 .db 72,72,72,70,70,70,70,70,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,74,74,74,74,74,72,72
 .db 0,0,1,2,3,4,5,6,6,7,8,9,10,11,12,13
 .db 13,14,15,16,17,18,19,20,20,21,22,23,24,25,26,27
 .db 27,28,29,30,31,32,33,34,34,35,36,37,38,39,40,41
 .db 41,42,43,44,45,46,47,48,48,49,50,51,52,53,54,55
 .db 55,56,57,58,59,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,197,198,199,200
 .db 201,201,202,203,204,205,206,207,208,208,209,210,211,212,213,214
 .db 215,215,216,217,218,219,220,221,222,222,223,224,225,226,227,228
 .db 229,229,230,231,232,233,234,235,236,236,237,238,239,240,241,242
 .db 243,243,244,245,246,247,248,249,250,250,251,252,253,254,255,0
 .db 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
 .db 16,17,18,19,20,21,22,23,23,24,25,26,27,28,29,30
 .db 31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46
 .db 46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,197,198,199,200,201,202,203,204,205,206,207,208,209
 .db 210,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224
 .db 225,226,227,228,229,230,231,232,233,233,234,235,236,237,238,239
 .db 240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255
 .db 72,72,70,70,70,68,68,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,76,76,74,74,74,72
 .db 0,0,1,2,3,4,5,6,6,7,8,9,10,11,12,13
 .db 13,14,15,16,17,18,19,20,20,21,22,23,24,25,26,27
 .db 27,28,29,30,31,32,33,34,34,35,36,37,38,39,40,41
 .db 41,42,43,44,45,46,47,48,48,49,50,51,52,53,54,55
 .db 55,56,57,58,59,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,197,198,199,200
 .db 201,201,202,203,204,205,206,207,208,208,209,210,211,212,213,214
 .db 215,215,216,217,218,219,220,221,222,222,223,224,225,226,227,228
 .db 229,229,230,231,232,233,234,235,236,236,237,238,239,240,241,242
 .db 243,243,244,245,246,247,248,249,250,250,251,252,253,254,255,0
 .db 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
 .db 16,17,18,19,20,21,22,23,23,24,25,26,27,28,29,30
 .db 31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46
 .db 46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,197,198,199,200,201,202,203,204,205,206,207,208,209
 .db 210,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224
 .db 225,226,227,228,229,230,231,232,233,233,234,235,236,237,238,239
 .db 240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255
 .db 72,72,70,70,68,68,66,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,78,76,76,74,74,72
 .db 0,0,1,2,3,4,5,6,6,7,8,9,10,11,12,13
 .db 13,14,15,16,17,18,19,20,20,21,22,23,24,25,26,27
 .db 27,28,29,30,31,32,33,34,34,35,36,37,38,39,40,41
 .db 41,42,43,44,45,46,47,48,48,49,50,51,52,53,54,55
 .db 55,56,57,58,59,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,197,198,199,200
 .db 201,201,202,203,204,205,206,207,208,208,209,210,211,212,213,214
 .db 215,215,216,217,218,219,220,221,222,222,223,224,225,226,227,228
 .db 229,229,230,231,232,233,234,235,236,236,237,238,239,240,241,242
 .db 243,243,244,245,246,247,248,249,250,250,251,252,253,254,255,0
 .db 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
 .db 16,17,18,19,20,21,22,23,23,24,25,26,27,28,29,30
 .db 31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46
 .db 46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,197,198,199,200,201,202,203,204,205,206,207,208,209
 .db 210,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224
 .db 225,226,227,228,229,230,231,232,233,233,234,235,236,237,238,239
 .db 240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255
 .db 72,72,70,70,68,68,66,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 112,112,112,112,112,112,112,112,112,112,112,112,112,112,112,112
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,144,144,144,144,144,144
 .db 144,144,144,144,144,144,144,144,144,144,78,78,76,76,74,74
 .db 0,0,1,2,3,4,5,6,6,7,8,9,10,11,12,13
 .db 13,14,15,16,17,18,19,20,20,21,22,23,24,25,26,27
 .db 27,28,29,30,31,32,33,34,34,35,36,37,38,39,40,41
 .db 41,42,43,44,45,46,47,48,48,49,50,51,52,53,54,55
 .db 55,56,57,58,59,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,196,196,196,196
 .db 196,196,196,196,196,196,196,196,196,196,196,196,197,198,199,200
 .db 201,201,202,203,204,205,206,207,208,208,209,210,211,212,213,214
 .db 215,215,216,217,218,219,220,221,222,222,223,224,225,226,227,228
 .db 229,229,230,231,232,233,234,235,236,236,237,238,239,240,241,242
 .db 243,243,244,245,246,247,248,249,250,250,251,252,253,254,255,0
