;; SPDX-License-Identifier: MIT
;; Music engine for the Game Boy Color. Four voices, one call a picture, follows the hour of the day.
;; The game provides _hour (0 to 255) and _hour_step (positive: 0 to 255, negative: back to 0).
;; State lives at 0xCC00-0xCC7F. Uses A, BC, DE, HL. No interrupts are switched off.
;; composer.py puts the settings (SPEED_EVEN and so on) above PAGE and the song's data below the code.
	.module engine
	.globl _hour, _hour_step
	.globl _m_order, _m_patterns, _m_macros, _m_inst, _m_waves, _m_drums, _m_drum_at, _m_freq, _m_shift, _m_hours, _m_vibrato

PAGE	= 0xCC
; one voice, 16 bytes: 0,1 pattern  2 wait  3 length  4,5 instrument  6 note  7 macro  8 vibrato  9,10 pitch now  11 gate  12 flags  13 wave  14 wave clock
G_TICK	= 0xCC40
G_ROW	= 0xCC41
G_BAR	= 0xCC42
G_PART	= 0xCC43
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
	ld	(G_PART), a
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

	.area _CODE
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

;; ---- which part of the day it is, and its patterns
new_bar:
	ld	hl, #_m_hours
	ld	e, #0
	ld	a, (_hour_step)
	rlca
	ld	a, (_hour)
	jr	nc, 1$
	cpl
	ld	e, #HALF
1$:	cp	a, #255
	jr	nz, 6$
	dec	a
6$:	ld	c, a			; how far this half of the day has come
2$:	ld	a, c
	cp	a, (hl)			; the hours where the next part begins
	jr	c, 3$
	inc	hl
	inc	e
	jr	2$
3$:	ld	a, e
	cp	a, #2 * HALF
	jr	c, 4$
	xor	a, a
4$:	ld	hl, #G_PART
	cp	a, (hl)
	ld	(hl-), a		; now G_BAR
	ld	c, a
	ld	a, #0			; another part starts with its first bar
	jr	nz, 5$
	ld	a, (hl)
	inc	a
	and	a, #BARS - 1
5$:	ld	(hl), a
	ld	b, a
	ld	hl, #_m_shift
	ld	e, c
	ld	d, #0
	add	hl, de
	ld	a, (hl)
	ld	(G_SHIFT), a
	ld	a, c			; (part * BARS + bar) * 4
	.rept	BARLOG
	add	a, a
	.endm
	add	a, b
	ld	l, a
	ld	h, #0
	add	hl, hl
	add	hl, hl
	push	hl
	srl	h			; one byte a bar: how loud everything is
	rr	l
	srl	h
	rr	l
	ld	de, #_m_loud
	add	hl, de
	ld	a, (hl)
	ldh	(0x24), a
	pop	hl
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
	ld	a, c
	or	a, a
	jp	z, off
	bit	5, b
	jr	z, 1$
	bit	4, b
	jp	nz, drum
1$:	ld	a, b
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
	jr	c, 7$			; clamp when gate >= note length so it cannot wrap or disable
	jr	nz, 6$
7$:	ld	a, #1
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
2$:	bit	4, b
	jr	nz, 3$
	xor	a, a
	ldh	(0x1C), a
	ret
3$:	xor	a, a
	ld	(0xCC30 + 8), a		; stop the active drum and silence noise
	ld	a, #0x08
	ldh	(0x21), a
	ld	a, #0x80
	ldh	(0x23), a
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
	ld	a, (hl)
	or	a, a
	jp	z, same_wave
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
	jr	nz, 6$
	inc	l			; reached last wave without looping: stop reloading
	ld	(hl), #0
	jr	3$
6$:	ld	a, c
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
