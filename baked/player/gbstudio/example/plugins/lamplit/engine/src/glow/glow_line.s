;; glow_line.s: replaces 16 of the 32 background colors on every fourth line. SPDX-License-Identifier: MIT
;; Double speed. In this file "cycle" means one machine cycle, 228 a line.
	.module glow_line
	.globl _glow_start, _glow_frame, ___bank_glow_frame, _glow_on, _glow_bank, _glow_mask, _glow_vector, _glow_next_part
	.globl _glow_copy_menu, _glow_menu_colors
	.globl _glow_line, _glow_line_faded, _glow_to_black, _glow_early
	.globl b_fade_applypalettechange, _fade_applypalettechange, ___sdcc_bcall_ehl
	.globl _add_LCD, _remove_LCD, _add_VBL, _remove_VBL, .add_int, .remove_int, __current_bank

rSTAT	= 0x41
rLYC	= 0x45
rBCPS	= 0x68

	.area _HRAM
glow_next:	.ds 2			; the colors that come next
_glow_bank::	.ds 1			; and their bank
glow_index:	.ds 1			; the first palette they go to
glow_lcdc:	.ds 1
glow_menu:	.ds 1			; 1: palette 7 belongs to a menu at the side
glow_last:	.ds 1			; the last line of this part
glow_index_old:	.ds 1
glow_ie_old:	.ds 1
_glow_to_black::	.ds 1		; 1: GB Studio's fade goes to black, 0: to white
_glow_early::	.ds 1			; while the screen fades, everything starts one line earlier

	.area _DATA
_glow_on::	.ds 1
glow_sp:	.ds 2
glow_part:	.ds 2			; the part that comes next
_glow_mask::	.ds 2			; how far GB Studio's fade is
glow_buffer:	.ds 32			; 16 faded colors
lcd_list:	.ds 10

;; The interrupt jumps through memory: to GB Studio's own handlers, or straight to ours while a glowing scene is on the
;; screen, because colors have to change within one line.
	.area _INITIALIZED
_glow_vector::	.ds 3
	.area _INITIALIZER
	jp	lcd_normal

	.area _GLOWVEC (ABS)
	.org 0x48
	jp	_glow_vector

	.area _CODE
;; These two replace the ones in GBDK's library, which would claim the interrupt for themselves.
_add_LCD::
	ld	hl, #lcd_list
	jp	.add_int

;; GB Studio takes its handlers away before it loads another scene. That also ends the glow.
_remove_LCD::
	ld	a, (_glow_on)
	or	a, a
	jr	z, 1$
	push	de
	xor	a, a
	ld	(_glow_on), a
	ld	hl, #lcd_normal
	call	set_vector
	ld	de, #glow_vbl
	call	_remove_VBL
	ld	e, #b_fade_applypalettechange	; the last step of the fade, which nobody has shown yet
	ld	hl, #_fade_applypalettechange
	call	___sdcc_bcall_ehl
	pop	de
1$:	ld	hl, #lcd_list
	jp	.remove_int

set_vector:
	ld	a, l
	ld	(_glow_vector+1), a
	ld	a, h
	ld	(_glow_vector+2), a
	ret

lcd_normal:
	push	af
	push	hl
	push	bc
	push	de
	ld	hl, #lcd_list
1$:	ld	a, (hl+)
	ld	e, a
	ld	a, (hl+)
	ld	d, a
	or	a, e
	jr	z, 2$
	push	hl
	ld	h, d
	ld	l, e
	rst	0x20
	pop	hl
	jr	1$
2$:	pop	de
	pop	bc
	pop	hl
3$:	ldh	a, (rSTAT)
	and	a, #0x02
	jr	nz, 3$
	pop	af
	reti

;; Call with interrupts off.
_glow_start::
	ld	a, #1
	ld	(_glow_on), a
	ld	de, #glow_vbl
	jp	_add_VBL

;; Runs in every VBlank, after GB Studio's own handler has placed the window.
glow_vbl:
	ldh	a, (__current_bank)
	push	af
	ld	a, #<___bank_glow_frame
	ldh	(__current_bank), a
	ld	(0x2000), a
	call	_glow_frame
	pop	af
	ldh	(__current_bank), a
	ld	(0x2000), a
	ret

;; DE: a part of the picture
_glow_next_part::
	ld	h, d
	ld	l, e
next_part:				; HL: the same. Only the registers A, B and HL change
	ldh	a, (_glow_early)
	ld	b, a
	ld	a, (hl+)
	sub	a, b
	ldh	(rLYC), a
	ld	a, (hl+)
	ldh	(glow_last), a
	ld	a, (hl+)
	ldh	(glow_next), a
	ld	a, (hl+)
	ldh	(glow_next+1), a
	ld	a, (hl+)
	ldh	(glow_index), a
	ld	a, (hl+)
	ldh	(glow_lcdc), a
	ld	a, (hl+)
	ldh	(glow_menu), a
	ld	a, l
	ld	(glow_part), a
	ld	a, h
	ld	(glow_part+1), a
	ret

;; DE: 12 colors of the picture, for the line where a menu begins. MemcpyBanked is not for interrupts.
_glow_copy_menu::
	ldh	a, (_glow_bank)
	ld	(0x2000), a
	ld	hl, #_glow_menu_colors
	ld	c, #24
1$:	ld	a, (de)
	inc	de
	ld	(hl+), a
	dec	c
	jr	nz, 1$
	ldh	a, (__current_bank)
	ld	(0x2000), a
	ret

;; The interrupt at the start of the line before a color change. The end of that line comes after 126 cycles at the earliest,
;; and the way to "halt" takes 93. Then 16 colors take 114 of about 130 cycles.
_glow_line::
	push	af
	push	hl
	push	de
	push	bc
	ld	hl, #0xFF00+rBCPS	; somebody may be writing colors right now
	ld	a, (hl)
	ldh	(glow_index_old), a
	ldh	a, (glow_index)
	ld	(hl), a
	ld	(glow_sp), sp
	ldh	a, (_glow_bank)
	ld	(0x2000), a
	ldh	a, (glow_lcdc)
	ld	b, a
	ldh	a, (glow_next)
	ld	l, a
	ldh	a, (glow_next+1)
	ld	h, a
	ld	sp, hl
	ldh	a, (0xFF)
	ld	c, a
	ld	a, #2			; only the end of this line may wake us
	ldh	(0xFF), a
	ldh	a, (glow_menu)
	rra				; carry: leave palette 7 alone
	ld	hl, #0xFF00+rSTAT
	ld	(hl), #0x08
	ld	l, #0x0F
	res	1, (hl)
	ld	l, #rLYC		; the same line again: without this write binjgb, GB Studio's own
	ld	a, (hl)			; player, misses the end of the line and every change comes late
	ld	(hl), a
	ld	l, #rBCPS+1
line_end:
	halt
	nop
	.rept 12
	pop	de
	ld	(hl), e
	ld	(hl), d
	.endm
	jr	c, 5$
	.rept 4
	pop	de
	ld	(hl), e
	ld	(hl), d
	.endm
5$:	ld	a, b
	ldh	(0x40), a
	ld	a, c
	ldh	(glow_ie_old), a

	ld	hl, #glow_sp
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	ld	sp, hl
	ldh	a, (__current_bank)
	ld	(0x2000), a
	ldh	a, (glow_index_old)
	ldh	(rBCPS), a
	ldh	a, (glow_index)
	xor	a, #0x20
	ldh	(glow_index), a
	ldh	a, (glow_next)
	add	a, #32
	ldh	(glow_next), a
	jr	nc, 4$
	ldh	a, (glow_next+1)
	inc	a
	ldh	(glow_next+1), a
4$:	ldh	a, (_glow_early)
	ld	b, a
	ldh	a, (rLYC)
	ld	c, a
	add	a, b
	ld	b, a
	ldh	a, (glow_last)
	cp	a, b
	jr	z, 1$
	ld	a, c
	add	a, #4
	ldh	(rLYC), a
	jr	2$
1$:	ld	hl, #glow_part
	ld	a, (hl+)
	ld	h, (hl)
	ld	l, a
	call	next_part
2$:	ld	a, #0x40
	ldh	(rSTAT), a
	ld	hl, #0xFF0F
	res	1, (hl)
	ldh	a, (glow_ie_old)
	ldh	(0xFF), a
	pop	bc
	pop	de
	pop	hl
3$:	ldh	a, (rSTAT)		; whoever was writing to video memory goes on only when that works
	and	a, #0x02
	jr	nz, 3$
	pop	af
	reti

;; While the screen fades: the same, with the arithmetic of GB Studio's fade. It starts one line earlier, puts the 16 colors
;; into a buffer, waits for its line and goes on above.
_glow_line_faded::
	push	af
	push	hl
	push	de
	push	bc
	ld	hl, #0xFF00+rBCPS
	ld	a, (hl)
	ldh	(glow_index_old), a
	ldh	a, (glow_index)
	ld	(hl), a
	ld	(glow_sp), sp
	ldh	a, (_glow_bank)
	ld	(0x2000), a
	ldh	a, (glow_next)
	ld	l, a
	ldh	a, (glow_next+1)
	ld	h, a
	ld	sp, hl
	ld	hl, #_glow_mask
	ld	a, (hl+)
	ld	b, (hl)
	ld	c, a
	ld	hl, #glow_buffer
	ldh	a, (_glow_to_black)
	or	a, a
	jr	nz, 2$
1$:	.rept 4
	pop	de
	ld	a, e
	or	a, c
	ld	(hl+), a
	ld	a, d
	or	a, b
	ld	(hl+), a
	.endm
	ld	a, l
	cp	a, #<(glow_buffer+32)
	jr	nz, 1$
	jr	3$
2$:	.rept 4
	pop	de
	ld	a, e
	and	a, c
	ld	(hl+), a
	ld	a, d
	and	a, b
	ld	(hl+), a
	.endm
	ld	a, l
	cp	a, #<(glow_buffer+32)
	jr	nz, 2$
3$:	ld	sp, #glow_buffer
	ldh	a, (glow_lcdc)
	ld	b, a
	ldh	a, (rLYC)
	inc	a
	ld	c, a
4$:	ldh	a, (0x44)		; the line before the change
	cp	a, c
	jr	c, 4$
	ldh	a, (0xFF)
	ld	c, a
	ld	a, #2
	ldh	(0xFF), a
	ldh	a, (glow_menu)
	rra
	ld	hl, #0xFF00+rSTAT
	ld	(hl), #0x08
	ld	l, #0x0F
	res	1, (hl)
	ld	l, #rLYC		; the same line again: without this write binjgb, GB Studio's own
	ld	a, (hl)			; player, misses the end of the line and every change comes late
	ld	(hl), a
	ld	l, #rBCPS+1
	jp	line_end
