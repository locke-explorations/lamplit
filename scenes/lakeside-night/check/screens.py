# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""python3 screens.py labels.bin [first every]: is every background line of every screen the drawn line, moved by one whole shift?
Lines of one depth must share one shift. The hours without clouds use the second map, where the cloud tiles are plain sky. Sprites left out."""
import sys, os, pickle
import numpy as np
here=os.path.dirname(os.path.abspath(__file__)); q=pickle.load(open(os.environ.get('FIT',here+'/../build/fit.pkl'),'rb'))
lab,att,cloud=q['lab'],q['att'],[p for p,x in enumerate(q['P']) if x[3]==max(max(y) for y in q['P'])][0]
big=np.kron(att,np.ones((8,8),int)); with_=lab+4*big; without=np.where(big==cloud,0,with_)
idx=(np.arange(256)[:,None]+np.arange(160)[None])&255; W=[np.stack([w[y][idx] for y in range(144)]) for w in (with_,without)] # line, shift, x
bands=[(y,y+4) for y in range(0,24,4)]+[(24,80)]+[(y,y+2) for y in range(80,112,2)]+[(y,y+4) for y in range(112,144,4)]
f=open(sys.argv[1],'rb'); n=bad=torn=0; kinds=[0,0]; worst=0; where=[]
while 1:
    a=np.frombuffer(f.read(144*160),np.uint8)
    if a.size<144*160: break
    a=(a&63).reshape(144,160); best=None
    for k,w in enumerate(W):
        miss=((w!=a[:,None])&(a<32)[:,None]).sum(2); lo=miss.min(1); t=0
        for y0,y1 in bands: t+=not (miss[y0:y1]==lo[y0:y1,None]).all(0).any()
        r=(int(lo.sum()),t,k)
        if best is None or r<best: best=r
    n+=1; bad+=best[0]; torn+=best[1]; kinds[best[2]]+=1; worst=max(worst,best[0])
    if best[0] or best[1]: where.append((n-1,)+best)
print('screens',n,'with clouds',kinds[0],'without',kinds[1],'| wrong pixels',bad,'| bands whose lines moved apart',torn,where[:6])
