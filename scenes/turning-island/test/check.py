# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""compares every refresh of a run with the pictures the cartridge was made from. check.py run.raw fit2.bin lit.rgb.meta [skip]"""
import numpy as np,sys
NB=73; rec=23040+360+NB*32+69120; P=np.memmap(sys.argv[2],np.uint8,'r').reshape(-1,rec); skip=int(sys.argv[4]) if len(sys.argv)>4 else 30
a=np.memmap(sys.argv[1],np.uint8,'r').reshape(-1,69408); ref=((P[:,-69120:].astype(np.uint16)*31+127)//255).astype(np.uint8).reshape(-1,144,160,3); key=ref[:,2:120:9,::7].reshape(len(ref),-1).astype(np.int16)
meta=np.fromfile(sys.argv[3],np.uint8).reshape(-1,4); V=[];bad=[];maxl=0
for i in range(skip,len(a)):
    f=a[i,:69120].reshape(144,160,3); v=int(np.abs(key-f[2:120:9,::7].reshape(-1).astype(np.int16)).sum(1).argmin()); V.append(v); w=(f!=ref[v]).any(-1); w[meta[v,0]:]=False # the open water in front moves
    o=a[i,69120:69280].reshape(40,4).astype(int); n=np.zeros(144,int)
    for y,x,t,q in o:
        if y: w[max(0,y-16):max(0,y-8),max(0,x-8):max(0,x)]=False; n[max(0,y-16):max(0,y-8)]+=1
    maxl=max(maxl,n.max()); bad.append(int(w.sum()))
    if w.sum() and len([b for b in bad if b])<4: print('refresh',i,'picture',v,'wrong',w.sum(),'lines',np.nonzero(w.any(1))[0][:12])
V=np.array(V); bad=np.array(bad); d=np.diff(V)%460; ch=np.nonzero(d)[0]; g=np.diff(ch)
print(len(V),'refreshes, wrong pixels in',(bad>0).sum(),'worst',bad.max(),'; most sprites on a line',maxl,'; pictures seen',len(set(V)),'; refreshes between pictures',dict(zip(*np.unique(g,return_counts=True))),'; steps',dict(zip(*np.unique(d[ch],return_counts=True))))
