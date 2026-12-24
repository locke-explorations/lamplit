# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Fits the picture into 8 palettes of 4 colors and into 8 by 8 tiles, turned around where that saves one."""
from art import *
import pickle, itertools
m=picture()
SKYSET=['c1','c2','c3','haze','leaf1_f','leaf2_f','leaf1_n','leaf2_n','wood_n','grass1']
FIX=[l.split() for l in """sky grass0 grass1 grass2
grass1 path0 path1 grass0
grass1 grass0 grass2 blue""".split('\n')]
col=np.array([c for c,_,_ in L.mats],float)*[1,1.4,1]; D=((col[:,None]-col[None])**2).sum(-1)
for a in ('wood_n','sky','c3'): D[N[a]]+=60; D[N[a],N[a]]=0
T0=m[:112].reshape(14,8,32,8).transpose(0,2,1,3).reshape(-1,64); C0=np.unique(np.stack([np.bincount(t,minlength=len(D)) for t in T0]),axis=0).astype(float)
cand=[('c1','c2','c3')]+list(itertools.combinations(SKYSET[3:],3)); E=np.array([C0@D[:,[N['sky']]+[N[x] for x in c]].min(1) for c in cand]) # what each set of colors costs each tile
best=(1e30,None)
for k in range(40): # five palettes for the sky, the lake and the trees, the best five of all sets
    r=np.random.default_rng(k); s=[0]+list(r.choice(np.arange(1,len(cand)),4,False)); last=1e30
    while 1:
        for q in range(1,5): o=np.min(E[[x for y,x in enumerate(s) if y!=q]],0); s[q]=int(np.minimum(E,o).sum(1).argmin())
        now=E[s].min(0).sum()
        if now>=last: break
        last=now
    if last<best[0]: best=(last,list(s))
PALS=[['sky']+list(cand[x]) for x in best[1]]+FIX; print('palettes',PALS[:5],'cost',best[0]/len(C0))
P=np.array([[N[c] for c in l] for l in PALS])
def allowed(r): return (0,1,2,3,4) if r<14 else (5,) if r==14 else (6,7)
CL=[N['c1'],N['c2'],N['c3']]; TREE=[N[x] for x in ('leaf1_f','leaf2_f','leaf1_n','leaf2_n','wood_n','haze','grass1')]
def labels(m):
    lab=np.zeros((H,W),int); att=np.zeros((18,32),int)
    for r in range(18):
        for c in range(32):
            t=m[r*8:r*8+8,c*8:c*8+8]
            if not np.isin(t,TREE).any() and np.isin(t,CL).any(): p=CLOUDPAL
            else: t=np.where(np.isin(t,CL),N['sky'],t); p=min((sum(D[t][...,P[p]].min(-1).ravel()),p) for p in allowed(r))[1] # no clouds in a tile with leaves, they stay as they were
            att[r,c]=p; lab[r*8:r*8+8,c*8:c*8+8]=D[t][...,P[p]].argmin(-1)
    return lab,att
# a tile may be used turned around
tiles={}; order=[]
def key(t): return t.astype(np.uint8).tobytes()
def tilemap(lab):
    tm=np.zeros((18,32),int); fl=np.zeros((18,32),int)
    for r in range(18):
        for c in range(32):
            t=lab[r*8:r*8+8,c*8:c*8+8]
            for f,v in ((0,t),(0x20,t[:,::-1]),(0x40,t[::-1]),(0x60,t[::-1,::-1])):
                if key(v) in tiles: tm[r,c]=tiles[key(v)]; fl[r,c]=f; break
            else: tiles[key(t)]=len(order); tm[r,c]=len(order); order.append(t.copy())
    return tm,fl
CLOUDPAL=[p for p,x in enumerate(P) if N['c1'] in x][0]; lab,att=labels(m); tm,fl=tilemap(lab); assert len(order)<=512
print('tiles',len(order),'bytes',len(order)*16,'per row',[len(set(tm[r])) for r in range(18)])
pickle.dump(dict(tiles=np.array(order),tm=tm,fl=fl,att=att,lab=lab,P=P),open('fit.pkl','wb'))
f=P[np.kron(att,np.ones((8,8),int)),lab]; Image.fromarray(rgb(f)).resize((W*5,H*5),0).save('fit.png')
def b(t): return np.stack([np.packbits((t&1).astype(np.uint8),axis=1)[:,0],np.packbits((t>>1).astype(np.uint8),axis=1)[:,0]],1).tobytes()
