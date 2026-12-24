;; SPDX-License-Identifier: MIT
;; Skyfire, from the skyfire-music folder: built there by build.py, engine and song in one file.
;; Changed for this scene: 16 of its 48 bars, 4 parts of 4 bars, and the hour alone says which part it is.
;; Music engine for the Game Boy Color. Four voices, one call a picture, follows the hour of the night.
;; The game provides _hour: 0 to 255, 16 for every bar.
;; State lives at 0xCC00-0xCC7F. Uses A, BC, DE, HL. No interrupts are switched off.
	.module engine
	.globl _hour
	.globl _m_order, _m_patterns, _m_macros, _m_inst, _m_waves, _m_drums, _m_drum_at, _m_freq, _m_shift, _m_vibrato

SPEED_EVEN = 7
SPEED_ODD = 7
ECHO_ROWS = 3
PAGE	= 0xCC
; one voice, 16 bytes: 0,1 pattern  2 wait  3 length  4,5 instrument  6 note  7 macro  8 vibrato  9,10 pitch now  11 gate  12 flags  13 wave  14 wave clock
G_TICK	= 0xCC40
G_ROW	= 0xCC41
G_SHIFT	= 0xCC44
G_ECHO	= 0xCC45
G_A	= 0xCC46
G_B	= 0xCC47
RING	= 0xCC50

	.area _CODE_1
_music_init::
	ld	hl, #0xCC00
	ld	b, #0x80
	xor	a, a
1$:	ld	(hl+), a
	dec	b
	jr	nz, 1$
	ld	a, #0x80
	ldh	(0x26), a
	ld	a, #0x77
	ldh	(0x24), a
	ld	a, #0xFF
	ldh	(0x25), a
	ld	a, #2
	ld	(G_TICK), a
	ld	a, #15
	ld	(G_ROW), a
	ld	a, #0x08
	ldh	(0x12), a
	ldh	(0x17), a
	ldh	(0x21), a
	xor	a, a
	ldh	(0x10), a
	ret

	.area _CODE_1
_music_tick::
	push	bc
	ld	hl, #G_TICK
	dec	(hl)
	jr	z, 2$
	ld	a, (hl+)		; the next bar is fetched one picture early
	dec	a
	jr	nz, update
	ld	a, (hl)
	cp	a, #15
	jr	nz, update
	call	new_bar
	jr	update
2$:	inc	hl
	ld	a, (hl)
	inc	a
	and	a, #15
	ld	(hl), a
	rrca				; even steps may last longer than odd ones
	ld	a, #SPEED_ODD
	jr	c, 1$
	ld	a, #SPEED_EVEN
1$:	ld	(G_TICK), a
	ld	a, (G_ROW)
	or	a, #0x50
	ld	l, a
	ld	h, #PAGE
	ld	(hl), #0
	ld	b, #0x00
	call	row
	ld	b, #0x10
	call	row
	call	echo
	ld	b, #0x20
	call	row
	ld	b, #0x30
	call	row
update:
	ld	b, #0x00
	call	pulse
	ld	b, #0x10
	call	pulse
	call	wave
	call	noise
	pop	bc
	ret

;; ---- which of the 16 bars this hour belongs to, and its patterns
new_bar:
	ld	a, (_hour)
	add	a, #8			; half a bar early, in case the hour is a little behind
	swap	a
	and	a, #15
	ld	c, a
	rrca				; every part of 4 bars has its own pitch
	rrca
	and	a, #3
	ld	e, a
	ld	d, #0
	ld	hl, #_m_shift
	add	hl, de
	ld	a, (hl)
	ld	(G_SHIFT), a
	ld	e, c
	ld	hl, #_m_loud		; one byte a bar: how loud everything is
	add	hl, de
	ld	a, (hl)
	ldh	(0x24), a
	ld	l, c
	ld	h, d
	add	hl, hl
	add	hl, hl
	ld	de, #_m_order
	add	hl, de
	ld	b, #0
7$:	ld	a, (hl+)
	push	hl
	ld	l, a
	ld	h, #0
	add	hl, hl
	ld	de, #_m_patterns
	add	hl, de
	ld	d, #PAGE
	ld	e, b
	ld	a, (hl+)
	ld	(de), a
	inc	e
	ld	a, (hl)
	ld	(de), a
	inc	e
	ld	a, #1
	ld	(de), a
	pop	hl
	ld	a, b
	add	a, #0x10
	ld	b, a
	cp	a, #0x40
	jr	nz, 7$
	ret

;; ---- one sixteenth of a bar for voice b
row:
	ld	h, #PAGE
	ld	a, b
	add	a, #2
	ld	l, a
	dec	(hl)
	ret	nz
	ld	l, b
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	ld	d, #PAGE
next:	ld	a, (hl+)
	bit	7, a
	jr	z, play
	cp	a, #0xC0
	jr	nc, legato
	sub	a, #0x90
	jr	nc, inst
	add	a, #0x11		; 0x80-0x8F: length 1 to 16
	ld	c, a
	ld	a, b
	add	a, #3
	ld	e, a
	ld	a, c
	ld	(de), a
	jr	next
legato:	ld	a, b
	add	a, #12
	ld	e, a
	ld	a, #2
	ld	(de), a
	jr	next
inst:	ld	c, a			; at most 31 instruments of 8 bytes
	ld	a, b
	add	a, #4
	ld	e, a
	ld	a, c
	add	a, a
	add	a, a
	add	a, a
	add	a, #<(_m_inst)
	ld	(de), a
	inc	e
	ld	a, #>(_m_inst)
	adc	a, #0
	ld	(de), a
	jr	next
play:	ld	c, a
	ld	e, b
	ld	a, l
	ld	(de), a
	inc	e
	ld	a, h
	ld	(de), a
	inc	e
	inc	e
	ld	a, (de)
	dec	e
	ld	(de), a
	ld	a, c
	cp	a, #0x7F
	ret	z
	cp	a, #0x7E		; from here on the lead's echo fills this voice
	jr	nz, 1$
	ld	(G_ECHO), a
	ret
1$:	ld	a, b
	cp	a, #0x10
	jr	nz, note
	xor	a, a
	ld	(G_ECHO), a

;; ---- start note c on voice b
note:	ld	h, #PAGE
	bit	5, b
	jr	z, 1$
	bit	4, b
	jp	nz, drum
1$:	ld	a, c
	or	a, a
	jp	z, off
	ld	a, b
	or	a, a
	jr	nz, 2$
	ld	a, (G_ROW)		; the lead leaves its notes here for the echo
	or	a, #0x50
	ld	l, a
	ld	(hl), c
2$:	ld	a, (G_SHIFT)
	add	a, c
	ld	c, a
	ld	a, b
	add	a, #6
	ld	l, a
	ld	(hl), c
	add	a, #6
	ld	l, a
	ld	a, (hl)
	ld	(hl), #1
	and	a, #2
	jr	z, 3$
	ld	(hl), #0		; legato: only the pitch changes
	ret
3$:	ld	a, b
	add	a, #4
	ld	l, a
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	ld	a, (hl+)		; 0: volume and its slope, or first wave
	ld	c, a
	ld	d, #PAGE
	ld	a, b
	add	a, #13
	ld	e, a
	ld	a, c
	ld	(de), a
	ld	a, b
	add	a, #7
	ld	e, a
	ld	a, (hl+)		; 1: macro
	ld	(de), a
	inc	e
	ld	a, (hl+)		; 2: rest before the vibrato
	ld	(de), a
	inc	hl
	ld	a, (hl+)		; 4: left, right
	inc	hl
	inc	hl
	push	af
	ld	a, b
	add	a, #3
	ld	e, a
	ld	a, (hl)			; 7: lets go this many pictures before the note ends, 0: never
	or	a, a
	jr	z, 6$
	ld	h, a
	ld	a, (de)			; length * 7 (for a speed of 7)
	ld	l, a
	add	a, a
	add	a, a
	add	a, a
	sub	a, l
	sub	a, h
6$:	ld	h, a
	ld	a, b
	add	a, #11
	ld	e, a
	ld	a, h
	ld	(de), a
	ld	a, b
	add	a, #14
	ld	e, a
	ld	a, #1
	ld	(de), a
	pop	af
	ld	e, a
	ld	d, #0x11
	bit	5, b
	jr	nz, 5$
	ld	a, c			; pulse: volume
	bit	4, b
	jr	nz, 4$
	ldh	(0x12), a
	jr	pan
4$:	ldh	(0x17), a
	sla	d
	jr	pan
5$:	sla	d
	sla	d
pan:	ldh	a, (0x25)		; d: this voice's two bits, e: where it should be heard
	or	a, d
	xor	a, d
	ld	c, a
	ld	a, e
	and	a, d
	or	a, c
	ldh	(0x25), a
	ret

off:	ld	a, b
	add	a, #6
	ld	l, a
	ld	(hl), #0
	bit	5, b
	jr	nz, 2$
	ld	a, #0x08
	bit	4, b
	jr	nz, 1$
	ldh	(0x12), a
	ld	a, #0x80
	ldh	(0x14), a
	ret
1$:	ldh	(0x17), a
	ld	a, #0x80
	ldh	(0x19), a
	ret
2$:	xor	a, a
	ldh	(0x1C), a
	ret

drum:	ld	hl, #_m_drum_at
	ld	d, #0
	ld	e, c
	add	hl, de
	ld	e, (hl)
	ld	hl, #_m_drums
	add	hl, de
	ld	a, (hl+)
	ld	c, a
	ld	a, l
	ld	(0xCC30 + 6), a
	ld	a, h
	ld	(0xCC30 + 7), a
	ld	a, #1
	ld	(0xCC30 + 8), a
	ld	e, c
	ld	d, #0x88
	jr	pan

;; ---- every picture
echo:	ld	a, (G_ECHO)
	or	a, a
	ret	z
	ld	a, (G_ROW)
	sub	a, #ECHO_ROWS
	and	a, #15
	or	a, #0x50
	ld	l, a
	ld	h, #PAGE
	ld	c, (hl)
	inc	c
	dec	c
	ret	z
	jp	note

;; macro, slide and vibrato of voice b. Gives pitch de, macro byte c. Zero flag: silent
voice:	ld	h, #PAGE
	ld	a, b
	add	a, #6
	ld	l, a
	ld	a, (hl+)
	or	a, a
	ret	z
	push	af
	ld	a, (hl)
	inc	(hl)
	push	hl
	ld	de, #_m_macros
	ld	l, a
	ld	h, #0
	add	hl, de
	ld	a, (hl+)
	cp	a, #0x20		; go to
	jr	nz, 1$
	ld	a, (hl)
	pop	hl
	ld	(hl), a
	inc	(hl)
	push	hl
	ld	l, a
	ld	h, #0
	add	hl, de
	ld	a, (hl)
1$:	pop	hl
	ld	c, a
	and	a, #0x3F
	bit	5, a
	jr	z, 2$
	or	a, #0xC0
2$:	ld	e, a
	pop	af
	add	a, e
	add	a, a
	ld	e, a
	ld	d, #0
	ld	hl, #_m_freq - 2
	add	hl, de
	ld	a, (hl+)
	ld	e, a
	ld	d, (hl)
	; de = where the pitch should go
	ld	h, #PAGE
	ld	a, b
	add	a, #4
	ld	l, a
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	inc	hl
	inc	hl
	inc	hl
	ld	a, (hl)			; 3: vibrato depth and slide
	ld	(G_A), a
	and	a, #15
	jr	z, stay
	add	a, a
	ld	(G_B), a
	ld	h, #PAGE
	ld	a, b
	add	a, #9
	ld	l, a
	push	hl
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a			; hl = pitch now
	ld	a, e
	sub	a, l
	ld	a, d
	sbc	a, h
	ld	a, (G_B)
	jr	c, 3$
	add	a, l			; up
	ld	l, a
	jr	nc, 4$
	inc	h
4$:	ld	a, e
	sub	a, l
	ld	a, d
	sbc	a, h
	jr	c, 6$
	jr	5$
3$:	cpl				; down
	inc	a
	add	a, l
	ld	l, a
	jr	c, 7$
	dec	h
7$:	ld	a, l
	sub	a, e
	ld	a, h
	sbc	a, d
	jr	c, 6$
5$:	ld	e, l
	ld	d, h
6$:	pop	hl
	jr	kept
stay:	ld	h, #PAGE
	ld	a, b
	add	a, #9
	ld	l, a
kept:	ld	a, e
	ld	(hl+), a
	ld	(hl), d
	ld	a, (G_A)
	swap	a
	and	a, #15
	jr	z, 9$
	dec	l			; vibrato
	dec	l
	ld	h, a
	ld	a, l
	ld	l, h
	ld	h, #PAGE
	push	hl
	ld	l, a
	ld	a, (hl)
	sub	a, #1
	jr	nc, 10$
	ld	a, #9
10$:	ld	(hl), a
	pop	hl
	cp	a, #10
	jr	nc, 9$
	push	de
	ld	d, a
	ld	a, l			; depth * 10 + place
	add	a, a
	ld	e, a
	add	a, a
	add	a, a
	add	a, e
	add	a, d
	ld	e, a
	ld	d, #0
	ld	hl, #_m_vibrato - 10
	add	hl, de
	pop	de
	ld	a, (hl)
	call	bend
9$:	or	a, #1
	ret

bend:	ld	l, a			; de = de + signed a
	rlca
	sbc	a, a
	ld	h, a
	add	hl, de
	ld	e, l
	ld	d, h
	ret

pulse:	call	voice
	ret	z
	ld	h, #PAGE
	ld	a, b
	add	a, #11
	ld	l, a
	ld	a, (hl)
	or	a, a
	jr	z, 3$
	dec	(hl)
	jr	nz, 3$
	inc	l			; the gate closes: another volume
	ld	(hl), #1
	ld	a, b
	add	a, #4
	ld	l, a
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	push	bc
	ld	bc, #6
	add	hl, bc
	pop	bc
	ld	a, (hl)			; 6
	bit	4, b
	jr	nz, 2$
	ldh	(0x12), a
	jr	3$
2$:	ldh	(0x17), a
3$:	ld	h, #PAGE
	ld	a, b
	add	a, #12
	ld	l, a
	ld	a, (hl)
	ld	(hl), #0
	rrca				; bit 0 to bit 7
	and	a, #0x80
	or	a, d
	ld	d, a
	ld	a, c
	and	a, #0xC0
	bit	4, b
	jr	nz, 4$
	ldh	(0x11), a
	ld	a, e
	ldh	(0x13), a
	ld	a, d
	ldh	(0x14), a
	ret
4$:	ldh	(0x16), a
	ld	a, e
	ldh	(0x18), a
	ld	a, d
	ldh	(0x19), a
	ret

wave:	ld	b, #0x20
	call	voice
	ret	z
	ld	hl, #0xCC20 + 11	; gate
	ld	a, (hl)
	or	a, a
	jr	z, 1$
	dec	(hl)
	jr	nz, 1$
	jp	off
1$:	ld	a, c
	rrca
	and	a, #0x60
	ldh	(0x1C), a
	ld	hl, #0xCC20 + 14
	dec	(hl)
	jp	nz, same_wave
	push	de
	ld	hl, #0xCC20 + 4		; the next wave
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	ld	c, (hl)			; 0: first wave
	ld	de, #5
	add	hl, de
	ld	a, (hl+)		; 5: last wave
	ld	b, a
	ld	d, (hl)			; 6: pictures a wave, 0: only one wave, +128: around and around
	ld	hl, #0xCC20 + 14
	ld	(hl), d
	res	7, (hl)
	dec	l
	ld	e, (hl)
	ld	a, d
	or	a, a
	jr	z, 3$
	ld	a, e
	cp	a, b
	jr	z, 4$
	jr	c, 5$
	dec	a
	jr	2$
5$:	inc	a
	jr	2$
4$:	bit	7, d
	jr	z, 2$
	ld	a, c
2$:	ld	(hl), a
3$:	ld	l, e			; wave e into the chip
	pop	de
	ld	h, #0
	add	hl, hl
	add	hl, hl
	add	hl, hl
	add	hl, hl
	ld	bc, #_m_waves
	add	hl, bc
	xor	a, a
	ldh	(0x1A), a
AT = 0x30
	.rept	16
	ld	a, (hl+)
	ldh	(AT), a
AT = AT + 1
	.endm
	ld	a, #0x80
	ldh	(0x1A), a
	or	a, d
	ld	d, a
same_wave:
	ld	a, e
	ldh	(0x1D), a
	ld	a, d
	ldh	(0x1E), a
	ret

noise:	ld	hl, #0xCC30 + 8
	ld	a, (hl)
	or	a, a
	ret	z
	dec	(hl)
	ret	nz
	ld	hl, #0xCC30 + 6
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	ld	a, (hl+)
	cp	a, #0xFF
	ret	z
	ld	b, a
	or	a, a
	jr	z, 1$
	ldh	(0x21), a
1$:	ld	a, (hl+)
	ldh	(0x22), a
	ld	a, b
	or	a, a
	jr	z, 2$
	ld	a, #0x80
	ldh	(0x23), a
2$:	ld	a, (hl+)
	ld	c, a
	ld	a, l
	ld	(0xCC30 + 6), a
	ld	a, h
	ld	(0xCC30 + 7), a
	ld	a, c
	ld	(0xCC30 + 8), a
	ret

	.area _CODE_1
_m_loud::
	.db	51, 68, 68, 85, 119, 119, 119, 119, 51, 68, 68, 85, 119, 119, 119, 119
_m_freq::
	.dw	44, 157, 263, 363, 457, 547, 631, 711, 786, 856, 923, 986, 1046, 1102, 1155, 1205
	.dw	1253, 1297, 1339, 1379, 1417, 1452, 1486, 1517, 1547, 1575, 1602, 1627, 1650, 1673, 1694, 1714
	.dw	1732, 1750, 1767, 1783, 1798, 1812, 1825, 1837, 1849, 1860, 1871, 1881, 1890, 1899, 1907, 1915
	.dw	1923, 1930, 1936, 1943, 1949, 1954, 1959, 1964, 1969, 1974, 1978, 1982, 1985, 1989, 1992, 1995
	.dw	1998, 2001, 2004, 2006, 2009, 2011, 2013, 2015, 2017, 2018, 2020, 2022, 2023, 2025, 2026, 2027
	.dw	2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035
	.area _CODE_1
_m_shift::
	.db	0, 0, 0, 2
_m_order::
	.db	11, 15, 19, 5, 12, 16, 20, 6, 13, 17, 21, 7, 14, 18, 22, 8
	.db	23, 27, 31, 1, 24, 28, 32, 0, 25, 29, 33, 0, 26, 30, 34, 2
	.db	12, 16, 20, 5, 38, 41, 44, 6, 39, 42, 45, 7, 40, 43, 46, 9
	.db	47, 27, 50, 4, 48, 28, 51, 3, 49, 29, 52, 3, 35, 10, 36, 37
_m_macros::
	.db	95, 86, 78, 72, 67, 64, 64, 128, 128, 192, 0, 32, 10, 64, 32, 13
	.db	128, 32, 16, 80, 75, 71, 68, 66, 64, 128, 128, 192, 0, 32, 28, 140
	.db	128, 128, 64, 64, 128, 128, 128, 32, 36, 140, 128, 76, 128, 32, 41, 128
	.db	128, 64, 64, 32, 47, 76, 64, 64, 0, 0, 64, 32, 54, 140, 64, 64
	.db	0, 32, 64, 24, 12, 128, 128, 64, 64, 32, 69, 158, 149, 141, 135, 130
	.db	128, 32, 80, 128, 64, 0, 64, 32, 83, 12, 128, 0, 32, 91, 128, 132
	.db	135, 140, 64, 68, 71, 76, 32, 94, 128, 131, 135, 140, 64, 67, 71, 76
	.db	32, 104
_m_inst::
	.db	10, 0, 0, 0, 255, 10, 0, 0, 9, 13, 0, 0, 255, 4, 2, 0
	.db	4, 13, 0, 0, 255, 1, 3, 0, 2, 13, 0, 0, 255, 9, 6, 0
	.db	0, 16, 30, 16, 255, 5, 9, 0, 10, 19, 0, 0, 255, 10, 0, 0
	.db	214, 31, 20, 16, 255, 0, 82, 4, 231, 41, 20, 16, 255, 0, 82, 4
	.db	247, 47, 18, 34, 255, 0, 8, 0, 214, 53, 20, 16, 255, 0, 8, 0
	.db	194, 61, 0, 0, 255, 0, 8, 0, 115, 63, 0, 0, 15, 0, 8, 0
	.db	100, 10, 0, 0, 240, 0, 8, 0, 179, 67, 24, 16, 255, 0, 8, 0
	.db	210, 63, 0, 0, 240, 0, 8, 0, 210, 63, 0, 0, 15, 0, 8, 0
	.db	241, 75, 0, 0, 255, 0, 8, 0, 76, 83, 0, 2, 255, 0, 8, 0
	.db	161, 89, 0, 0, 255, 0, 8, 0, 195, 94, 0, 0, 255, 0, 8, 0
	.db	195, 104, 0, 0, 255, 0, 8, 0, 42, 94, 0, 0, 255, 0, 8, 0
	.db	42, 104, 0, 0, 255, 0, 8, 0
_m_drum_at::
	.db	0, 0, 11, 25, 30, 38, 43, 57, 65, 73, 81, 89, 97
_m_drums::
	.db	255, 241, 67, 1, 209, 69, 1, 0, 86, 2, 255, 255, 241, 49, 1, 226
	.db	66, 3, 0, 51, 2, 0, 36, 4, 255, 255, 81, 16, 2, 255, 255, 130
	.db	17, 3, 0, 16, 2, 255, 255, 49, 0, 1, 255, 255, 241, 49, 1, 245
	.db	50, 6, 0, 34, 12, 0, 33, 10, 255, 255, 31, 99, 56, 135, 99, 40
	.db	255, 255, 129, 83, 2, 0, 68, 2, 255, 255, 161, 67, 2, 0, 66, 2
	.db	255, 255, 177, 66, 3, 145, 51, 4, 255, 255, 209, 51, 3, 177, 50, 4
	.db	255, 255, 28, 82, 14, 0, 68, 14, 0, 66, 14, 0, 52, 14, 0, 50
	.db	14, 0, 36, 14, 0, 34, 14, 0, 18, 14, 255
_m_vibrato::
	.db	0, 255, 255, 255, 255, 0, 1, 1, 1, 1, 0, 255, 254, 254, 255, 0
	.db	1, 2, 2, 1, 0, 254, 253, 253, 254, 0, 2, 3, 3, 2
_m_patterns::
	.dw	p5
	.dw	p6
	.dw	p7
	.dw	p8
	.dw	p9
	.dw	p15
	.dw	p16
	.dw	p17
	.dw	p18
	.dw	p19
	.dw	p24
	.dw	p32
	.dw	p33
	.dw	p34
	.dw	p35
	.dw	p36
	.dw	p37
	.dw	p38
	.dw	p39
	.dw	p40
	.dw	p41
	.dw	p42
	.dw	p43
	.dw	p44
	.dw	p45
	.dw	p46
	.dw	p47
	.dw	p48
	.dw	p49
	.dw	p50
	.dw	p51
	.dw	p52
	.dw	p53
	.dw	p54
	.dw	p55
	.dw	p59
	.dw	p64
	.dw	p65
	.dw	p100
	.dw	p101
	.dw	p102
	.dw	p103
	.dw	p104
	.dw	p105
	.dw	p106
	.dw	p107
	.dw	p108
	.dw	p109
	.dw	p110
	.dw	p111
	.dw	p113
	.dw	p114
	.dw	p115
p100::
	.db	150, 130, 53, 51, 129, 49, 130, 53, 51, 129, 49
p101::
	.db	150, 129, 55, 53, 51, 55, 53, 51, 128, 55, 53, 55, 53
p102::
	.db	151, 128, 54, 50, 54, 57, 54, 57, 62, 57, 54, 57, 62, 66, 131, 0
p103::
	.db	165, 128, 0, 130, 25, 128, 0, 130, 25, 128, 0, 130, 25, 128, 0, 130
	.db	25
p104::
	.db	165, 129, 27, 27, 27, 27, 27, 27, 27, 27
p106::
	.db	144, 129, 13, 145, 13, 13, 13, 144, 13, 145, 13, 13, 13
p107::
	.db	147, 128, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15
	.db	15, 15
p108::
	.db	147, 139, 38, 131, 0
p109::
	.db	151, 130, 48, 46, 129, 44, 131, 41, 44
p110::
	.db	151, 130, 46, 44, 129, 43, 133, 39, 129, 43
p111::
	.db	151, 130, 44, 43, 129, 41, 133, 49, 129, 48
p113::
	.db	144, 129, 13, 145, 128, 17, 29, 144, 129, 13, 145, 128, 29, 17, 144, 129
	.db	13, 145, 128, 17, 29, 144, 129, 13, 145, 128, 24, 29
p114::
	.db	144, 129, 13, 145, 128, 15, 27, 144, 129, 13, 145, 128, 27, 15, 144, 129
	.db	13, 145, 128, 15, 27, 144, 129, 13, 145, 128, 22, 27
p115::
	.db	144, 129, 13, 145, 128, 13, 25, 144, 129, 13, 145, 128, 25, 13, 144, 129
	.db	13, 145, 128, 13, 25, 144, 129, 13, 145, 128, 20, 25
_m_waves::
	.db	138, 188, 222, 255, 255, 237, 203, 168, 117, 67, 33, 0, 0, 18, 52, 87
	.db	155, 206, 255, 254, 237, 203, 169, 136, 119, 101, 67, 33, 16, 0, 19, 70
	.db	155, 223, 255, 237, 186, 152, 136, 136, 119, 119, 118, 84, 33, 0, 2, 70
	.db	156, 239, 237, 186, 153, 153, 153, 152, 118, 102, 102, 102, 84, 33, 1, 54
	.db	173, 254, 203, 170, 171, 186, 152, 135, 135, 118, 84, 69, 85, 67, 16, 37
	.db	175, 253, 187, 204, 186, 153, 153, 136, 119, 102, 102, 84, 51, 68, 32, 5
	.db	191, 235, 205, 203, 170, 169, 152, 136, 119, 118, 101, 85, 67, 35, 65, 4
	.db	207, 204, 220, 187, 186, 170, 152, 136, 119, 118, 85, 84, 68, 50, 51, 3
	.db	223, 222, 204, 203, 187, 170, 153, 135, 135, 102, 85, 68, 67, 51, 18, 2
	.db	255, 254, 221, 204, 187, 170, 153, 136, 119, 102, 85, 68, 51, 34, 16, 0
	.db	156, 239, 255, 238, 238, 255, 254, 201, 99, 16, 0, 17, 17, 0, 1, 54
p5::
	.db	129, 1, 4, 2, 128, 4, 3, 129, 1, 4, 2, 128, 4, 3
p6::
	.db	129, 6, 4, 2, 128, 4, 3, 129, 1, 4, 2, 128, 4, 3
p7::
	.db	129, 1, 4, 2, 128, 4, 3, 129, 1, 2, 128, 2, 11, 2, 11
p8::
	.db	128, 1, 3, 4, 3, 2, 3, 4, 3, 1, 3, 4, 1, 2, 3, 4
	.db	3
p9::
	.db	129, 6, 128, 4, 3, 2, 3, 4, 3, 1, 3, 4, 1, 2, 3, 4
	.db	3
p15::
	.db	131, 1, 8, 1, 129, 8, 8
p16::
	.db	129, 1, 8, 8, 8, 1, 8, 8, 128, 8, 8
p17::
	.db	129, 9, 9, 9, 9, 128, 9, 9, 9, 9, 9, 9, 9, 9
p18::
	.db	128, 10, 10, 10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 0, 0, 0
	.db	0
p19::
	.db	128, 10, 10, 10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 0, 0, 2
	.db	11
p24::
	.db	158, 128, 29, 32, 159, 36, 41, 158, 32, 36, 159, 41, 44, 158, 29, 32
	.db	159, 36, 41, 158, 32, 36, 159, 41, 44
p32::
	.db	150, 130, 48, 46, 129, 44, 130, 48, 46, 129, 44
p33::
	.db	150, 130, 49, 48, 129, 46, 130, 49, 48, 129, 46
p34::
	.db	150, 129, 53, 51, 49, 53, 51, 49, 128, 53, 51, 53, 51
p35::
	.db	151, 128, 52, 48, 52, 55, 52, 55, 60, 55, 52, 55, 60, 64, 131, 0
p36::
	.db	165, 128, 0, 130, 20, 128, 0, 130, 20, 128, 0, 130, 20, 128, 0, 130
	.db	20
p37::
	.db	166, 128, 0, 130, 22, 128, 0, 130, 22, 128, 0, 130, 22, 128, 0, 130
	.db	22
p38::
	.db	165, 129, 25, 25, 25, 25, 25, 25, 25, 25
p39::
	.db	161, 128, 24, 138, 48, 131, 0
p40::
	.db	144, 129, 13, 145, 20, 20, 20, 144, 13, 145, 20, 20, 20
p41::
	.db	144, 129, 13, 145, 10, 10, 10, 144, 13, 145, 10, 10, 10
p42::
	.db	147, 128, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13
	.db	13, 13
p43::
	.db	147, 139, 36, 131, 0
p44::
	.db	150, 130, 48, 46, 129, 44, 131, 41, 44
p45::
	.db	150, 130, 46, 44, 129, 43, 133, 39, 129, 43
p46::
	.db	150, 130, 44, 43, 129, 41, 133, 49, 129, 48
p47::
	.db	150, 130, 48, 46, 129, 44, 152, 135, 51
p48::
	.db	160, 129, 17, 164, 29, 160, 17, 164, 29, 160, 17, 164, 29, 160, 17, 164
	.db	29
p49::
	.db	160, 129, 17, 163, 27, 160, 17, 163, 27, 160, 17, 163, 27, 160, 17, 163
	.db	27
p50::
	.db	160, 129, 17, 163, 25, 160, 17, 163, 25, 160, 17, 163, 25, 160, 17, 163
	.db	25
p51::
	.db	160, 129, 17, 163, 20, 160, 17, 163, 20, 160, 17, 163, 20, 160, 17, 163
	.db	20
p52::
	.db	144, 129, 13, 145, 128, 17, 29, 144, 129, 13, 145, 128, 17, 29, 144, 129
	.db	13, 145, 128, 17, 29, 144, 129, 13, 145, 128, 17, 29
p53::
	.db	144, 129, 13, 145, 128, 15, 27, 144, 129, 13, 145, 128, 15, 27, 144, 129
	.db	13, 145, 128, 15, 27, 144, 129, 13, 145, 128, 15, 27
p54::
	.db	144, 129, 13, 145, 128, 13, 25, 144, 129, 13, 145, 128, 13, 25, 144, 129
	.db	13, 145, 128, 13, 25, 144, 129, 13, 145, 128, 13, 25
p55::
	.db	144, 129, 13, 145, 128, 20, 32, 144, 129, 13, 145, 128, 20, 32, 149, 129
	.db	32, 128, 32, 29, 129, 25, 22
p59::
	.db	150, 130, 44, 43, 137, 41
p64::
	.db	144, 129, 13, 145, 128, 17, 29, 145, 129, 17, 29, 148, 135, 17
p65::
	.db	135, 6, 7
p105::
	.db	161, 128, 26, 138, 50, 131, 0
