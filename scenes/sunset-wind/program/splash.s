;; SPDX-License-Identifier: MIT
;; uint8_t splash(uint8_t near): a stone touches the water. near = 0 is softer and shorter. Needs music.s.
;; It borrows the drum voice between two drums. Gives 1, or 0 if a drum is still sounding: then ask again in the next picture.
;; The next drum simply takes the voice back, so the beat never waits. At most 34 machine cycles.
	.module splash

NOISE	= 0xCC36	; the music's drum: two bytes where it goes on, then how many pictures to wait, 0: free

	.area _CODE
_splash::
	ld	hl, #NOISE + 2
	inc	(hl)
	dec	(hl)
	jr	nz, 2$
	inc	(hl)			; goes on in the next picture
	or	a, a
	ld	a, #<(far)
	jr	z, 1$
	ld	a, #<(close)
1$:	ld	l, #<(NOISE)
	ld	(hl+), a
	ld	(hl), #>(far)
	ld	a, #1
	ret
2$:	xor	a, a
	ret

; volume register or 0 to go on, noise register, pictures. 0xFF: the end. All in one 256-byte page
	.bndry	32
far:	.db	0x62, 0x32, 2, 0, 0x21, 3, 0, 0x11, 1, 0xFF
close:	.db	0xA2, 0x43, 2, 0, 0x32, 2, 0, 0x31, 3, 0, 0x21, 4, 0, 0x20, 1, 0xFF
