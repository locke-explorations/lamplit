# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
from art import *
import pickle
m=np.load('pic.npy') if '-k' in sys.argv else picture()
PALS=[l.split() for l in """sky leaf1_f leaf2_f haze
sky leaf1_n leaf2_n wood_n
sky haze grass1 wood_n
sky leaf1_n leaf2_n leaf2_f
sky wood_n leaf1_f leaf2_f
sky grass0 grass1 grass2
grass1 path0 path1 grass0
grass1 grass0 grass2 blue""".split('\n')]
P=np.array([[N[c] for c in l] for l in PALS]); col=np.array([c for c,_,_ in L.mats],float)*[1,1.4,1]; D=((col[:,None]-col[None])**2).sum(-1)
nm=[n for n in N]; 
for a in ('wood_n','sky'): D[N[a]]+=60; D[N[a],N[a]]=0
def allowed(r): return (0,1,2,3,4) if r<14 else (5,) if r==14 else (6,7)
lab=np.zeros((H,W),int); att=np.zeros((18,32),int)
for r in range(18):
    for c in range(32):
        t=m[r*8:r*8+8,c*8:c*8+8]; best=min((sum(D[t][...,P[p]].min(-1).ravel()),p) for p in allowed(r)); p=best[1]; att[r,c]=p; lab[r*8:r*8+8,c*8:c*8+8]=D[t][...,P[p]].argmin(-1)
# rows 9 to 12 are rows 8 to 5 upside down
tiles={}; order=[]; tm=np.zeros((18,32),int); fl=np.zeros((18,32),int)
def key(t): return t.astype(np.uint8).tobytes()
for r in range(18):
    for c in range(32):
        t=lab[r*8:r*8+8,c*8:c*8+8]
        for f,v in ((0,t),(0x20,t[:,::-1]),(0x40,t[::-1]),(0x60,t[::-1,::-1])):
            if key(v) in tiles: tm[r,c]=tiles[key(v)]; fl[r,c]=f; break
        else: tiles[key(t)]=len(order); tm[r,c]=len(order); order.append(t.copy())
print('tiles',len(order),'bytes',len(order)*16,'per row',[len(set(tm[r])) for r in range(18)])
pickle.dump(dict(tiles=np.array(order),tm=tm,fl=fl,att=att,lab=lab,P=P),open('fit.pkl','wb'))
f=P[np.kron(att,np.ones((8,8),int)),lab]; Image.fromarray(rgb(f)).resize((W*5,H*5),0).save('fit.png')
import zlib
def b(t): return np.stack([np.packbits((t&1).astype(np.uint8),axis=1)[:,0],np.packbits((t>>1).astype(np.uint8),axis=1)[:,0]],1).tobytes()
raw=b''.join(b(t) for t in order); print('zlib',len(zlib.compress(raw,9)))
