# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""sky_row.py ../data/near.npz ../data/sky.npz : the crowns' last row of tiles, lines 16 to 23. Which of 5 lit palettes stands in which column, for every place and every 4 hours, and
their colors for every hour. 'python3 sky_row.py light' comes first and works out the light behind it (row2_light.npy)"""
import sys; A_=sys.argv[1:]; sys.argv=['x']; from scene import *; from multiprocessing import Pool
W_=np.array([1,1.35,.85]); CROWN=[N['sky'],N['leaf1_n'],N['leaf2_n'],N['wood_n']]; H6=(82,83,84,128,129,130)
def one(q): h,mark=q; return np.stack([light(h,4*j+2,mark=mark)[16:24] for j in range(64)])     # 64 x 8 x 160 x 3
def make():
    with Pool(4) as p: a=p.map(one,[(h,None) for h in range(256)]+[(h,0x40) for h in H6],4)
    a=np.pad(np.array(a),((0,0),(0,0),(0,0),(8,8),(0,0)),'edge').reshape(262,64,2,4,22,8,3).mean((3,5)); np.save('row2_light.npy',a.astype(np.float32)) # hour, place, half, column, rgb
if A_[0]=='light': make(); sys.exit()
M=np.load('row2_light.npy').astype(float); R=np.load(A_[0])['colors']; own=lambda w:np.stack([w&31,w>>5&31,w>>10&31],-1).astype(float)
hh=list(range(256))+list(H6); alb=np.array([colors(h)[0][CROWN] for h in hh]); n=np.array([(m[16:24]==i).sum() for i in CROWN],float); n/=n.sum(); print('sky, leaf, leaf, wood',n.round(2)); n[0]*=2
t=np.minimum(31,alb[:,None,None,None]*M[...,None,:]) # hour, place, half, column, number, rgb
up=np.array([[own(R[h][4,8+4*p:12+4*p].astype(int)) for p in (0,1)] for h in hh]) # what palettes 6 and 7 show in lines 16 to 19
halfw=np.array([.8,1.2]); LV=(1,2,3,6,7); KW=n[:,None]*W_[None]**2
def cost(C,hs): # C: hour, 5 levels, half, number, rgb -> place, column, level
    e=0
    for k,h in enumerate(hs): d=t[h][:,:,:,None]-np.moveaxis(C[k],1,0)[None,:,None]; e=e+((d**2)*KW).sum((-1,-2)).transpose(0,2,3,1)@halfw # place, half, col, level
    return e
def solve(a,hs,both): # best colors for given columns
    C=np.zeros((len(hs),5,2,4,3))
    for k,h in enumerate(hs):
        for l in range(5):
            s=(a==l)[:,None]&np.ones((1,2,1),bool); z=t[h]
            if l<3: w=np.where(s,halfw[None,:,None],0); c=(z*w[...,None,None]).sum((0,1,2))/max(1e-9,w.sum()); C[k,l,:]=c if w.sum()>0 else z.mean((0,1,2))
            else: w=s[:,1]; C[k,l,1]=z[:,1][w].mean(0) if w.any() else z[:,1].mean((0,1)); C[k,l,0]=up[h,l-3]
    return np.clip(np.round(C),0,31)
pal=np.zeros((64,64,22),np.uint8); c16=np.zeros((262,4,4,3),np.uint8); c20=np.zeros((262,2,4,3),np.uint8); a=None; err=[]
order=list(range(25,-1,-1))+list(range(26,64)); keep=None # from the pink hours outward, each block starts from its neighbor
for b in order:
    hs=list(range(4*b,4*b+4)); 
    if b==26: a=keep.copy()
    g=lambda a:((t[hs][...,0,:]).mean((0,2)).sum(-1)) # brightness of the sky, place x column
    starts=[np.clip((np.argsort(np.argsort(g(0).ravel()))*5//(64*22)).reshape(64,22),0,4)[...]]
    starts=[np.array([0,1,3,4,2])[starts[0]],np.array([0,1,2,3,4])[starts[0]],np.array([0,3,1,4,2])[starts[0]]]
    if a is not None: starts.append(a)
    best=None
    for q,s in enumerate(starts):
        s=s.copy()
        for i in range(25):
            C=solve(s,hs,True); e=cost(C,hs); z=e.argmin(-1); 
            if (z==s).all(): break
            s=z
        E=np.take_along_axis(e,s[...,None],-1).sum()*(.93 if q==3 else 1)
        if best is None or E<best[0]: best=(E,s,C,q)
    a=best[1]; 
    if b==25: keep=a.copy()
    pal[b]=np.array(LV)[a]; xs=hs+[256+H6.index(h) for h in hs if h in H6]; C=solve(a,xs,True)
    for k,h in enumerate(xs): c16[h,1:]=C[k,:3,0]; c20[h]=C[k,3:,1]
    err.append((b*4,round((best[0]/64/22/4/2/n.sum()/3)**.5*255/31,1),best[3]))
for k,h in enumerate(hh): c16[k,0]=np.clip(np.round(alb[k]*air_only(h)[16:24].mean(0)),0,31)
print(sorted(err)); print('level use',[(l,float((pal==l).mean().round(2))) for l in LV])
np.savez(A_[1],c16=c16[:256],c20=c20[:256],pal=pal,c16_hidden=c16[256:],c20_hidden=c20[256:],hidden=np.array(H6))
