# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# dual-purpose pin settings, global reset and everything else in the tiles that carry them: vendor against ours
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
a=load('CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs')[0]; b=load(sys.argv[1])[0]
for r in range(db.rows):
    for c in range(db.cols):
        t=db[r,c].ttyp
        for tab in db.shortval.get(t,{}):
            if tab in ('CFG','GSR','PINCFG') or 'CFG' in tab:
                f=db.shortval[t][tab]; allb=set().union(*f.values()); A={q for q in allb if a[r,c][q[0]][q[1]]}; B={q for q in allb if b[r,c][q[0]][q[1]]}
                rl=db.rev_logicinfo(tab) if tab in db.logicinfo else None
                ids=getattr(attrids,tab.lower()+'_attrids',None)
                def d(tb):
                    try: return U.parse_attrvals(tb[r,c],rl,f,ids,tab)
                    except Exception as e: return repr(e)[:60]
                print((r,c),t,tab,'same' if A==B else 'DIFFERENT','vendor',d(a),'ours',d(b), sorted(A^B)[:8])
