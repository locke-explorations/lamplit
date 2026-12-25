# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
import sys; sys.path.insert(0,'APYCULA'); sys.path.insert(0,'.')
from io_ import *
import numpy as np
R='CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs'
a=load(R)[1]; b=load(sys.argv[1])[1]
def dec(s): return U.parse_attrvals(s,db.rev_logicinfo('PLL'),db.shortval[1024]['PLL'],attrids.pll_attrids,'PLL')
x=dec(a[8]); k=[q for q in b if q!=1]; print('PLL slots',k); y=dec(b[k[0]])
print('PLL differences from the vendor main PLL:',{q:(x.get(q),y.get(q)) for q in set(x)|set(y) if x.get(q)!=y.get(q)})
A,B=np.array(a[8]),np.array(b[k[0]]); print('bits differing',[tuple(map(int,z)) for z in np.argwhere(A!=B)]); print('ADC slot equal',np.array_equal(np.array(a[1]),np.array(b[1])))
