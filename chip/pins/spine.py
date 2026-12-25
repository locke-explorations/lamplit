# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# which clock source every global clock line takes, read from the bits of one or more files
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
cent=[(r,c) for r in range(db.rows) for c in range(db.cols) if any(k.startswith('SPINE') for k in db[r,c].clock_pips)]
def lines(f):
    tb=load(f)[0]; o={}
    for n in range(32):
        d='SPINE%d'%n; allb=set(); src={}
        for yx in cent:
            for s,b in db[yx].clock_pips.get(d,{}).items():
                src.setdefault(s,set()).update((yx,q) for q in b); allb|={(yx,q) for q in b}
        on={(yx,q) for yx,q in allb if tb[yx][q[0]][q[1]]}
        if on: o[d]=sorted(s for s,b in src.items() if b==on) or 'unknown %d bits'%len(on)
    return o
for f in sys.argv[1:]: print(f.split('/')[-1]); [print('  ',k,v) for k,v in lines(f).items()]
