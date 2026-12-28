; LightTableFile "room.table" emits one 132-byte table for LightSet (RGBDS 1.0.1).
; SPDX-License-Identifier: MIT
IF !DEF(LAMPLIT_TABLE_FILE_INC)
DEF LAMPLIT_TABLE_FILE_INC EQU 1

MACRO LightTableFile
    IF _NARG != 1
        FAIL "LightTableFile needs one quoted file name"
    ENDC
    ; One extra byte catches oversized files. Count bytes even for binary zero and $FF.
    DEF _lightSize\@ EQU BYTELEN(READFILE(\1, 133))
    IF _lightSize\@ == 68
        ds 64, 0 ; $40 to $7F, the missing second set of marks
    ELIF _lightSize\@ != 132
        FAIL "LightTableFile needs a 68- or 132-byte .table"
    ENDC
    INCBIN \1, 0, _lightSize\@
    PURGE _lightSize\@
ENDM
ENDC
