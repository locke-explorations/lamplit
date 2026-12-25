# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# every pad of the chip, also those neither design uses and those without a ball: our file against the
# public Gowin-built one. allio.py ours.fs ours.cst
import sys; sys.path.insert(0,'.')
from io_ import *
R='CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs'; RC='CHROMATIC_FPGA_SGB_OC/esp32t/src/board/evt1_x2/evt1_x2.cst'
def locs(p):
    s=set()
    for n,l in re.findall(r'IO_LOC "([^"]+)" ([^;]+);',open(p).read()):
        for q in l.split(','): s.add(pins[q.strip()][0])
    return s
A,B=locs(RC),locs(sys.argv[2]); ball={v[0]:k for k,v in pins.items()}
ta,_,_,_=load(R); tb,_,_,_=load(sys.argv[1])
al=[]
for r in range(db.rows):
    for c in range(db.cols):
        for b in db[r,c].bels:
            if b not in('IOBA','IOBB'): continue
            s='T' if r==0 else 'B' if r==db.rows-1 else 'L' if c==0 else 'R'
            al.append('IO%s%d%s'%(s,(c if s in'TB' else r)+1,b[3]))
from collections import Counter
N=Counter(); g={}
drv=[]
for l in al:
    a,da,w=pin(ta,l); b,dd,_=pin(tb,l); u=('used' if l in A else 'free')+'/'+('used' if l in B else 'free')
    if b is not None and l not in B and (dd or {}).get('ODMUX_1') is not None or (dd or {}).get('TO') and l not in B: drv.append((l,ball.get(l),dd))
    N[u,'same' if a==b else 'different']+=1
    if a!=b and l not in B:
        k=(u,tuple(sorted((a or set())-(b or set()))),tuple(sorted((b or set())-(a or set())))); g.setdefault(k,[]).append((l,ball.get(l,'no ball'),da,dd))
print('reference/ours',dict(N)); print('unused pads of ours with an output setting:',drv)
for (u,x,y),v in g.items():
    print(u,'only ref',x,'only ours',y,len(v),[q[:2] for q in v][:14]); da,dd=v[0][2],v[0][3]
    print('     ',{k:q for k,q in (da or {}).items() if (dd or {}).get(k)!=q},'|',{k:q for k,q in (dd or {}).items() if (da or {}).get(k)!=q})
