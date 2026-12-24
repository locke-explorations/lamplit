# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""The moon's path on the lake, for lines 80 to 111: it starts START lines below the bank, narrow, and widens toward you. How many small waves face the light: Cox and Munk 1954 (J. Opt. Soc. Am. 44, 838). Painted on the PC, it costs the Game Boy nothing.
glitter(picture 32 x 160 x 3, moon's line, wind in m/s, strength, keep): the picture with the path, never darker than before. keep: dots that stay free (the deer, the stems)"""
import numpy as np
F=154.; START=7; MANY=.5; BLUE=(90,150,255); BRIGHT=(165,205,255)
def streaks(seed=7):
    r=np.random.RandomState(seed); o=[]
    for y in range(32):
        x=-r.randint(4)
        while x<160:
            n=2+int(r.rand()*(2+y*.14)); o.append((y,x,n,.05+.95*r.rand(),.55+.45*r.rand(),r.rand(),r.rand()<.14)); x+=n+(r.rand()<.6)
    return np.array(o)
S=streaks()
def glitter(p,top,wind=3.,power=.1,keep=None,seed=None):
    s=S if seed is None else streaks(seed); y,x,n,when,strong,few,bright=s.T; s2=.003+.00512*wind; down=(y+.5)/F; side=(x+n/2-80)/F; v=np.sqrt(side**2+1+down**2); up=max(.02,(79.5-top)/F); d=np.hypot(1,up)
    nx=-side/v; ny=1/d-1/v; nz=up/d+down/v; sx,sy=nx/nz,ny/nz; tilt=1+sx**2+sy**2; facing=(-nx*side-ny+nz*down)/v/np.sqrt(nx**2+ny**2+nz**2)
    many=power*(.02+.98*np.clip(1-facing,0,1)**5)*np.exp(-(sx**2+sy**2)/2/s2)/(2*np.pi*s2)/4/np.maximum(down/v,np.sqrt(s2)/2)*tilt**2
    wide=4+(y-START)*.75; many=many*np.exp(-np.maximum(0,np.abs(side*F)-wide)/2.5)*np.clip((y-START+1)/3,0,1)*(few<MANY) # the wedge, and only some of the streaks
    on=np.clip((many-when)/.15,0,1)*strong; o=np.asarray(p,float).copy(); keep=np.zeros((32,160),bool) if keep is None else keep
    for Y,X,N,a,b in zip(y.astype(int),x.astype(int),n.astype(int),on,bright):
        if a>.05: q=o[Y,max(0,X):X+N]; f=~keep[Y,max(0,X):X+N]; c=np.array(BRIGHT if b else BLUE,float); q[f]=np.maximum(q[f],q[f]+(c-q[f])*a)
    return o
