; The light table "fireworks_light", written by draw.py in the way of editor.html. To change it, open the built game in the editor.
; One row per palette, one mark for each of its colors 0, 1, 2, 3. A mark is two digits: the first says how much
; light it gives, the second how much it blocks. $80 is a lantern, $0A a wall, $00 nothing, $0F always plain.
; Include it once, after light.inc. It brings its own section, so it can stand at the top of your file.
PUSHS
SECTION "Light table fireworks_light", ROM0
fireworks_light::
    ; Second set: tiles and sprites with LIGHT_SECOND in their attribute byte.
    db $0F, $0F, $0F, $0F ; background 0
    db $0F, $0F, $0F, $0F ; background 1
    db $0F, $0F, $0F, $0F ; background 2
    db $0F, $0F, $0F, $0F ; background 3
    db $0F, $0F, $0F, $0F ; background 4
    db $0F, $0F, $0F, $0F ; background 5
    db $0F, $0F, $0F, $0F ; background 6
    db $0F, $0F, $0F, $0F ; background 7
    db $00, $40, $30, $10 ; sprite 0
    db $00, $40, $30, $10 ; sprite 1
    db $00, $40, $30, $10 ; sprite 2
    db $00, $40, $30, $10 ; sprite 3
    db $0F, $0F, $0F, $0F ; sprite 4
    db $0F, $0F, $0F, $0F ; sprite 5
    db $0F, $0F, $0F, $0F ; sprite 6
    db $0F, $0F, $0F, $0F ; sprite 7
    ; First set: everything else.
    db $00, $00, $10, $00 ; background 0
    db $00, $00, $00, $02 ; background 1
    db $00, $06, $07, $40 ; background 2
    db $02, $06, $07, $40 ; background 3
    db $00, $00, $00, $40 ; background 4
    db $00, $06, $03, $00 ; background 5
    db $00, $06, $03, $07 ; background 6
    db $0F, $0F, $0F, $0F ; background 7
    db $00, $90, $70, $40 ; sprite 0
    db $00, $90, $70, $40 ; sprite 1
    db $00, $90, $70, $40 ; sprite 2
    db $00, $90, $70, $40 ; sprite 3
    db $00, $03, $06, $06 ; sprite 4
    db $0F, $0F, $0F, $0F ; sprite 5
    db $0F, $0F, $0F, $0F ; sprite 6
    db $0F, $0F, $0F, $0F ; sprite 7
    db 40, 42, 74 ; light that is everywhere: red, green, blue
    db LIGHT_ON
POPS
