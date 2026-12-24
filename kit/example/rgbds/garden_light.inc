; The light table "garden_light", written by editor.html. To change it, build your game and open it there again.
; One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much
; light it gives, the second how much it blocks. $80 is a lantern, $0A a wall, $00 nothing, $0F always plain.
; Include it once, after light.inc. It brings its own section, so it can stand at the top of your file.
; If ROM0 is full, change ROM0 below to ROMX, and switch to that bank before you call LightSet.
PUSHS
SECTION "Light table garden_light", ROM0
garden_light::
    ; Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.
    db $0F, $0F, $0F, $0F ; background 0
    db $0F, $0F, $0F, $0F ; background 1
    db $00, $80, $50, $00 ; background 2
    db $0F, $0F, $0F, $0F ; background 3
    db $0F, $0F, $0F, $0F ; background 4
    db $0F, $0F, $0F, $0F ; background 5
    db $0F, $0F, $0F, $0F ; background 6
    db $0F, $0F, $0F, $0F ; background 7
    db $0F, $0F, $0F, $0F ; sprite 0
    db $0F, $0F, $0F, $0F ; sprite 1
    db $0F, $0F, $0F, $0F ; sprite 2
    db $0F, $0F, $0F, $0F ; sprite 3
    db $0F, $0F, $0F, $0F ; sprite 4
    db $0F, $0F, $0F, $0F ; sprite 5
    db $0F, $0F, $0F, $0F ; sprite 6
    db $0F, $0F, $0F, $0F ; sprite 7
    ; First set: everything else.
    db $00, $00, $00, $00 ; background 0
    db $00, $00, $00, $00 ; background 1
    db $00, $09, $0A, $0A ; background 2
    db $00, $06, $05, $04 ; background 3
    db $00, $01, $01, $01 ; background 4
    db $00, $01, $01, $01 ; background 5
    db $00, $00, $00, $02 ; background 6
    db $00, $00, $00, $00 ; background 7
    db $00, $03, $02, $03 ; sprite 0
    db $00, $80, $60, $00 ; sprite 1
    db $00, $60, $40, $00 ; sprite 2
    db $00, $00, $00, $00 ; sprite 3
    db $00, $00, $00, $00 ; sprite 4
    db $00, $00, $00, $00 ; sprite 5
    db $00, $00, $00, $00 ; sprite 6
    db $00, $00, $00, $00 ; sprite 7
    db 9, 12, 26 ; light that is everywhere: red, green, blue
    db LIGHT_ON
POPS
