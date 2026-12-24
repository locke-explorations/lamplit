# SPDX-License-Identifier: GPL-3.0-only
"""python3 same.py sameboy.u16 other.u16 name: finds how many pictures later the other one starts, then compares every picture"""
import sys,numpy as np
a,b=[np.memmap(p,np.uint16,'r').reshape(-1,144,160) for p in sys.argv[1:3]]; best=None
for s in range(-40,41):
    ks=[k for k in range(150,min(len(a),len(b))-41,37)][:12]; d=np.mean([(a[k]!=b[k+s]).mean() for k in ks])
    if best is None or d<best[0]: best=(d,s)
s=best[1]; n=min(len(a),len(b)-s,len(b)); L=[]; rows=np.zeros(144,int)
for k in range(max(70,-s),min(len(a),len(b)-s)):
    e=a[k]!=b[k+s]
    if e.any(): L.append((k,int(e.sum()))); rows+=e.sum(1)
print(sys.argv[3],'starts',s,'later;',n-70,'pictures,',len(L),'differ, worst',max([v for _,v in L] or [0]),'dots; first ones',L[:6],'lines',[(int(y),int(rows[y])) for y in rows.argsort()[::-1][:6] if rows[y]])
