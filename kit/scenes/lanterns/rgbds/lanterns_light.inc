; The light table "lanterns_light", written by draw.py in the way of editor.html. To change it, open the built game in the editor.
; One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much
; light it gives, the second how much it blocks. $80 is a lantern, $0A a wall, $00 nothing, $0F always plain.
; Include it once, after light.inc. It brings its own section, so it can stand at the top of your file.
PUSHS
SECTION "Light table lanterns_light", ROM0
lanterns_light::
    ; Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.
    db $0F, $0F, $0F, $0F ; background 0
    db $0F, $0F, $0F, $0F ; background 1
    db $0F, $0F, $0F, $0F ; background 2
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
    db $00, $00, $10, $03 ; background 0
    db $01, $01, $01, $00 ; background 1
    db $00, $00, $03, $20 ; background 2
    db $00, $00, $03, $20 ; background 3
    db $00, $00, $03, $20 ; background 4
    db $00, $00, $00, $00 ; background 5
    db $00, $01, $03, $00 ; background 6
    db $0F, $0F, $0F, $0F ; background 7
    db $00, $A0, $80, $00 ; sprite 0
    db $00, $A0, $80, $00 ; sprite 1
    db $00, $A0, $80, $00 ; sprite 2
    db $00, $A0, $80, $00 ; sprite 3
    db $00, $A0, $80, $00 ; sprite 4
    db $00, $02, $05, $05 ; sprite 5
    db $00, $80, $90, $02 ; sprite 6
    db $00, $00, $00, $00 ; sprite 7
    db 42, 44, 76 ; light that is everywhere: red, green, blue
    db LIGHT_ON
POPS
