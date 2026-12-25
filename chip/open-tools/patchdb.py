# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
import sys; sys.path.insert(0,'APYCULA')
from apycula import chipdb
import copy
S='APYCULA_RELEASE_0_36/apycula/'
db=chipdb.load_chipdb(S+'GW5A-25A.msgpack.xz'); ref=chipdb.load_chipdb(S+'GW5AST-138C.msgpack.xz')
for t in sorted(db.tile_types['C']):
    T=db.tiles[t]
    for b in ('DFF6','DFF7'): T.bels[b].portmap.update(CLK='CLK2',LSR='LSR2',CE='CE2')
print(sorted(db.chip_flags))
chipdb.save_chipdb(db,'APYCULA/apycula/GW5A-25A.msgpack.xz')

# The table of PLL clock pads puts every PLL of this chip at (0,0), a placeholder. nextpnr then drops the clock input
# and the PLL never gets a clock. Pad IOB89A (pin M2 in UG256) has the function BPLL_T_IN0, so it belongs to the
# bottom PLL at row 36, column 45. The vendor file uses that PLL for this pin, with A_CLKIN_SEL=CLKIN2 and no
# routed clock. Only this pad was checked, so the others are removed (their clock is then routed as usual).
db.pad_pll.clear(); db.pad_pll['IOB89A'] = (36, 45, 'CLKIN_T', 'PLL')
chipdb.save_chipdb(db,'APYCULA/apycula/GW5A-25A.msgpack.xz')
