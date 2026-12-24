; made by Lamplit's maker. INCLUDE this once, after glow.asm.
; 64 looks, 3 lamps with 4 levels: look = amber + rose * 4 + teal * 16
ASSERT GLOW_P == 2
SECTION "scene tiles",ROMX[$4000]
scene_Tiles:: INCBIN "scene.tiles"
SECTION "scene looks 0",ROMX
scene_Looks0: INCBIN "scene.looks",0,16352
SECTION "scene looks 1",ROMX
scene_Looks1: INCBIN "scene.looks",16352,16352
SECTION "scene looks 2",ROMX
scene_Looks2: INCBIN "scene.looks",32704,16352
SECTION "scene looks 3",ROMX
scene_Looks3: INCBIN "scene.looks",49056,16352
SECTION "scene looks 4",ROMX
scene_Looks4: INCBIN "scene.looks",65408,16352
SECTION "scene looks 5",ROMX
scene_Looks5: INCBIN "scene.looks",81760,16352
SECTION "scene looks 6",ROMX
scene_Looks6: INCBIN "scene.looks",98112,16352
SECTION "scene looks 7",ROMX
scene_Looks7: INCBIN "scene.looks",114464,16352
SECTION "scene looks 8",ROMX
scene_Looks8: INCBIN "scene.looks",130816,16352
SECTION "scene looks 9",ROMX
scene_Looks9: INCBIN "scene.looks",147168,2336
DEF scene_COUNT EQU 64
SECTION "scene look table",ROM0
scene_Look:: ; 3 bytes for each look, for GlowLook
    db BANK(scene_Looks0)
    dw scene_Looks0+0
    db BANK(scene_Looks0)
    dw scene_Looks0+2336
    db BANK(scene_Looks0)
    dw scene_Looks0+4672
    db BANK(scene_Looks0)
    dw scene_Looks0+7008
    db BANK(scene_Looks0)
    dw scene_Looks0+9344
    db BANK(scene_Looks0)
    dw scene_Looks0+11680
    db BANK(scene_Looks0)
    dw scene_Looks0+14016
    db BANK(scene_Looks1)
    dw scene_Looks1+0
    db BANK(scene_Looks1)
    dw scene_Looks1+2336
    db BANK(scene_Looks1)
    dw scene_Looks1+4672
    db BANK(scene_Looks1)
    dw scene_Looks1+7008
    db BANK(scene_Looks1)
    dw scene_Looks1+9344
    db BANK(scene_Looks1)
    dw scene_Looks1+11680
    db BANK(scene_Looks1)
    dw scene_Looks1+14016
    db BANK(scene_Looks2)
    dw scene_Looks2+0
    db BANK(scene_Looks2)
    dw scene_Looks2+2336
    db BANK(scene_Looks2)
    dw scene_Looks2+4672
    db BANK(scene_Looks2)
    dw scene_Looks2+7008
    db BANK(scene_Looks2)
    dw scene_Looks2+9344
    db BANK(scene_Looks2)
    dw scene_Looks2+11680
    db BANK(scene_Looks2)
    dw scene_Looks2+14016
    db BANK(scene_Looks3)
    dw scene_Looks3+0
    db BANK(scene_Looks3)
    dw scene_Looks3+2336
    db BANK(scene_Looks3)
    dw scene_Looks3+4672
    db BANK(scene_Looks3)
    dw scene_Looks3+7008
    db BANK(scene_Looks3)
    dw scene_Looks3+9344
    db BANK(scene_Looks3)
    dw scene_Looks3+11680
    db BANK(scene_Looks3)
    dw scene_Looks3+14016
    db BANK(scene_Looks4)
    dw scene_Looks4+0
    db BANK(scene_Looks4)
    dw scene_Looks4+2336
    db BANK(scene_Looks4)
    dw scene_Looks4+4672
    db BANK(scene_Looks4)
    dw scene_Looks4+7008
    db BANK(scene_Looks4)
    dw scene_Looks4+9344
    db BANK(scene_Looks4)
    dw scene_Looks4+11680
    db BANK(scene_Looks4)
    dw scene_Looks4+14016
    db BANK(scene_Looks5)
    dw scene_Looks5+0
    db BANK(scene_Looks5)
    dw scene_Looks5+2336
    db BANK(scene_Looks5)
    dw scene_Looks5+4672
    db BANK(scene_Looks5)
    dw scene_Looks5+7008
    db BANK(scene_Looks5)
    dw scene_Looks5+9344
    db BANK(scene_Looks5)
    dw scene_Looks5+11680
    db BANK(scene_Looks5)
    dw scene_Looks5+14016
    db BANK(scene_Looks6)
    dw scene_Looks6+0
    db BANK(scene_Looks6)
    dw scene_Looks6+2336
    db BANK(scene_Looks6)
    dw scene_Looks6+4672
    db BANK(scene_Looks6)
    dw scene_Looks6+7008
    db BANK(scene_Looks6)
    dw scene_Looks6+9344
    db BANK(scene_Looks6)
    dw scene_Looks6+11680
    db BANK(scene_Looks6)
    dw scene_Looks6+14016
    db BANK(scene_Looks7)
    dw scene_Looks7+0
    db BANK(scene_Looks7)
    dw scene_Looks7+2336
    db BANK(scene_Looks7)
    dw scene_Looks7+4672
    db BANK(scene_Looks7)
    dw scene_Looks7+7008
    db BANK(scene_Looks7)
    dw scene_Looks7+9344
    db BANK(scene_Looks7)
    dw scene_Looks7+11680
    db BANK(scene_Looks7)
    dw scene_Looks7+14016
    db BANK(scene_Looks8)
    dw scene_Looks8+0
    db BANK(scene_Looks8)
    dw scene_Looks8+2336
    db BANK(scene_Looks8)
    dw scene_Looks8+4672
    db BANK(scene_Looks8)
    dw scene_Looks8+7008
    db BANK(scene_Looks8)
    dw scene_Looks8+9344
    db BANK(scene_Looks8)
    dw scene_Looks8+11680
    db BANK(scene_Looks8)
    dw scene_Looks8+14016
    db BANK(scene_Looks9)
    dw scene_Looks9+0
