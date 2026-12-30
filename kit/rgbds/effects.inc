; effects.inc: names for lights that move. Include it after light.inc. The code is in effects.asm.
; SPDX-License-Identifier: MIT
IF !DEF(EFFECTS_INC)
DEF EFFECTS_INC EQU 1

DEF LIGHT_FIRE    EQU 0 ; a campfire or a torch: restless
DEF LIGHT_CANDLE  EQU 1 ; steady, with a small dip now and then
DEF LIGHT_PULSE   EQU 2 ; breathes slowly: magic, a machine, a lighthouse far away
DEF LIGHT_FIREFLY EQU 3 ; glows twice, and is dark in between
DEF LIGHT_FLASH   EQU 4 ; a burst that dies away: fireworks, sparks. Dark from step 31 on

ENDC
