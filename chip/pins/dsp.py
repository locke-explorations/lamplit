# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# decode every multiplier block: vendor file and ours. dsp.py ours.fs [layout.json]
import sys,json; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
a=load('CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs')[0]; b=load(sys.argv[1])[0]
inv={}
for k,v in attrids.dsp_5a_attrvals.items(): inv.setdefault(v,[]).append(k)
def dec(tb):
    o={}
    for r in range(db.rows):
        for c in range(db.cols):
            t=db[r,c].ttyp; tab=db.shortval.get(t,{}).get('5A_DSP')
            if tab is None: continue
            try: d=U.parse_attrvals(tb[r,c],db.rev_logicinfo('5A_DSP'),tab,attrids.dsp_5a_attrids,'5A_DSP')
            except Exception as e: d={'ERR':str(e)[:60]}
            if d: o[r,c]={k:inv.get(v,[v])[0] for k,v in d.items()}
    return o
A,B=dec(a),dec(b)
print('vendor tiles',len(A),sorted(A)[:60]); print('our tiles',len(B),sorted(B)[:60])
import pickle; pickle.dump((A,B),open('/tmp/dsp.pkl','wb'))
