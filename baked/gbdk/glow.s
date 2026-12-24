;; glow.s: shows a baked glowing scene on any Game Boy Color, for GBDK-2020 4.5. glow.h explains how to use it.
;; SPDX-License-Identifier: MIT
	.module glow
	.globl _glow_load, _glow_look, _glow_start, _glow_stop, _glow_text_colors, _add_VBL, _remove_VBL, __current_bank

GLOW_P	= 2			; 2, or 4 for scenes made with --half

BANK	= 0xF0			; the look on the screen: its bank
START	= 0xF1			; and address
NEW	= 0xF3			; bank of the look that comes with the next picture
NEXT	= 0xF4			; the colors that come next
SP_OLD	= 0xF6
TOP	= 0xF8			; LCDC for lines 0 to 47
LOW	= 0xF9			; LCDC from line 48
TEXT	= 0xFB

	.area _GLOWVEC (ABS)
	.org 0x48
	jp glow_line

	.area _CODE
;; DE: tiles, A: bank
_glow_load::
	ld	c, a
	ldh	a, (__current_bank)
	push	af
	ld	a, c
	ld	(0x2000), a
	xor	a, a
	ldh	(0x4F), a
	ld	h, d
	ld	l, e
	ld	de, #0x8000
	ld	bc, #104*16
	call	10$
	ld	de, #0x8800
	ld	bc, #256*16
	call	10$
	push	hl
	ld	de, #0x9800		; tile numbers count up, with a gap of 24
	ld	hl, #0
	ld	b, #18
1$:	ld	c, #20
2$:	ld	a, h
	or	a, a
	ld	a, l
	jr	nz, 3$
	cp	a, #104
	jr	c, 4$
3$:	add	a, #24
4$:	ld	(de), a
	inc	hl
	inc	de
	dec	c
	jr	nz, 2$
	call	20$
	jr	nz, 1$
	pop	hl
	ld	a, #1			; attributes
	ldh	(0x4F), a
	ld	de, #0x9800
	ld	b, #18
5$:	ld	c, #20
6$:	ld	a, (hl+)
	ld	(de), a
	inc	de
	dec	c
	jr	nz, 6$
	call	20$
	jr	nz, 5$
	xor	a, a
	ldh	(0x4F), a
	pop	af
	ld	(0x2000), a
	ret
10$:	ld	a, (hl+)
	ld	(de), a
	inc	de
	dec	bc
	ld	a, b
	or	a, c
	jr	nz, 10$
	ret
20$:	ld	a, e			; the next row of the map
	add	a, #12
	ld	e, a
	adc	a, d
	sub	a, e
	ld	d, a
	dec	b
	ret

;; DE: points to the bank and address of a look
_glow_look::
	ld	h, d
	ld	l, e
	ld	a, (hl+)
	ld	b, a
	ld	a, (hl+)
	ld	c, a
	ld	a, (hl)
	ld	d, a
	ldh	a, (0xFF)		; no picture may start while half of it is written
	ld	e, a
	xor	a, a
	ldh	(0xFF), a
	ld	a, d
	ldh	(START+1), a
	ld	a, c
	ldh	(START), a
	ld	a, b
	ldh	(NEW), a
	ld	a, e
	ldh	(0xFF), a
	ret

;; A: LCDC bits
_glow_start::
	or	a, #0x81
	and	a, #0xE7
	ldh	(LOW), a
	or	a, #0x10
	ldh	(TOP), a
	xor	a, a
	ldh	(TEXT), a
	ldh	(0x42), a
	ldh	(0x43), a
	ld	a, #200
	ldh	(0x45), a
	ld	a, #0x40
	ldh	(0x41), a
	ld	de, #glow_frame
	call	_add_VBL
	di
	xor	a, a
	ldh	(0x0F), a
	ldh	a, (0xFF)
	or	a, #0x03
	ldh	(0xFF), a
	ldh	a, (LOW)
	ldh	(0x40), a
	ei
	ret

_glow_stop::
	di
	ldh	a, (0xFF)
	and	a, #0xFD
	ldh	(0xFF), a
	ei
	ld	de, #glow_frame
	jp	_remove_VBL

;; runs in every VBlank, about 580 machine cycles
glow_frame:
	ldh	a, (NEW)
	ldh	(BANK), a
	ld	(0x2000), a
	ldh	a, (START)
	ld	l, a
	ldh	a, (START+1)
	ld	h, a
	ld	a, #0xA0		; palettes 4 to 7 first, then 0 to 3, and on in turns
	ldh	(0x68), a
	ld	c, #0x69
	ld	b, #64
1$:	ld	a, (hl+)
	ldh	(c), a
	dec	b
	jr	nz, 1$
	ld	a, l
	ldh	(NEXT), a
	ld	a, h
	ldh	(NEXT+1), a
	ldh	a, (__current_bank)
	ld	(0x2000), a
	ldh	a, (TOP)
	ldh	(0x40), a
	ld	a, #GLOW_P-1
	ldh	(0x45), a
	ld	a, #0x40
	ldh	(0x41), a
	ret

;; the interrupt at the start of every line before a color change
glow_line:
	push	af
	push	hl
	push	de
	push	bc
	ld	(0xFF00+SP_OLD), sp
	ldh	a, (BANK)
	ld	(0x2000), a
	ldh	a, (0x45)
	cp	a, #47
	ldh	a, (TOP)
	jr	c, 1$
	ldh	a, (LOW)
1$:	ld	b, a
	ldh	a, (0x45)
	inc	a
	ld	hl, #0xFF00+TEXT
	cp	a, (hl)
	ld	hl, #_glow_text_colors	; the text box starts on the next line: its colors, then no more
	jr	z, 2$
	ldh	a, (NEXT)
	ld	l, a
	ldh	a, (NEXT+1)
	ld	h, a
2$:	ld	sp, hl
	ldh	a, (0xFF)
	ld	c, a
	ld	a, #2			; only the end of this line may wake us
	ldh	(0xFF), a
	ld	hl, #0xFF41
	ld	(hl), #0x08
	ld	l, #0x0F
	res	1, (hl)
	ld	l, #0x45		; the same line again: without this binjgb, the player on many web pages, sleeps too long
	ld	a, (hl)
	ld	(hl), a
	ld	l, #0x69
	halt
	nop
	ld	a, b
	ldh	(0x40), a
	.rept 16
	pop	de
	ld	(hl), e
	ld	(hl), d
	.endm
	ld	(0xFF00+NEXT), sp
	ldh	a, (0x45)		; which line is next?
	ld	b, a
	inc	a
	ld	hl, #0xFF00+TEXT
	cp	a, (hl)
	ld	a, #200			; none after the text box's colors
	jr	z, 3$
	ld	a, b
	add	a, #GLOW_P
	cp	a, #143
	jr	c, 3$
	ld	a, #200
3$:	ldh	(0x45), a
	ld	a, #0x40
	ldh	(0x41), a
	ld	hl, #0xFF0F
	res	1, (hl)
	ld	a, c
	ldh	(0xFF), a
	ldh	a, (__current_bank)
	ld	(0x2000), a
	ldh	a, (SP_OLD)
	ld	l, a
	ldh	a, (SP_OLD+1)
	ld	h, a
	ld	sp, hl
	pop	bc
	pop	de
	pop	hl
	pop	af
	reti
