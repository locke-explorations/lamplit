# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""A lakeside at sunset, 256 pixels around, drawn as materials for a 16 KB game. No light in here."""
import sys
import numpy as np
import scenery; from scenery import stamp, Land, noise, Image
W=256; H=144; HZ=80; LAKE1=112; TOP=24
scenery.W=W; scenery.H=H
Y,X=np.mgrid[:H,:W]
def materials():
    L=Land(); a=L.mat
    a('sky',(26,22,27)); a('haze',(16,12,18)); a('leaf1_f',(24,14,11)); a('leaf2_f',(30,20,10))
    a('wood_n',(6,4,5),0,13); a('leaf1_n',(20,9,3),0,1); a('leaf2_n',(31,17,4))
    a('grass0',(11,12,5)); a('grass1',(17,17,7)); a('grass2',(26,24,9)); a('path0',(19,14,9)); a('path1',(27,21,14)); a('blue',(9,11,31))
    return L
L=materials(); N=L.names
def per(cell,seed,oct=3): # noise that repeats every 256 pixels
    a=noise((H,W*2),cell,seed,oct); w=np.linspace(0,1,W)[None]; return a[:,:W]*w+a[:,W:]*(1-w)
FARTREES=[(8,27,1,0),(30,31,2,1),(52,25,0,0),(66,29,3,1),(92,22,1,0),(118,25,2,0),(150,31,0,1),(172,26,3,0),(196,32,1,1),(214,24,0,0),(236,29,2,1)]
NEARTREES=[(20,53,0,0),(79,46,2,1),(138,55,3,0),(163,42,1,1),(222,50,1,0)]
DEER=(104,HZ-1)
def far(trees=NEARTREES,fars=FARTREES):
    m=np.full((H,W),N['sky']); x=np.arange(W)*2*np.pi/W
    h1=9+4*np.sin(x*2+1)+2.5*np.sin(x*5+2); m[(Y>HZ-3-h1[None])]=N['haze']
    for sx,h,k,f in fars:
        for d in (-W,0,W): stamp(m,N,sx+d,HZ-2,h,k,bool(f),20)
    for sx,h,k,f in trees:
        for d in (-W,0,W): stamp(m,N,sx+d,HZ,h,k,bool(f),10)
    g=per((4,9),5); m[(Y>=HZ-3)&(m!=N['wood_n'])]=N['grass1']; m[(Y==HZ-3)&(g>.5)&(m==N['grass1'])]=N['haze']
    im=np.array(Image.fromarray((scenery.DM*255).astype(np.uint8)).resize((14,12),Image.BOX))>95; x0,y0=DEER; m[y0-12:y0,x0:x0+14][im]=N['wood_n']
    m[:TOP]=N['sky']; return m
def canopy(m):
    """the crowns of the trees close by, over your head. The trunk stands at x = 128 and moves with them"""
    x=np.arange(W)*2*np.pi/W; e=17+3.5*np.sin(x*3+.4)+2.5*np.sin(x*7+2); clump=per((7,9),31,2); leaf=per((2.6,3.2),32,2); tone=per((3.4,4.6),33,2)
    d=clump*.75+leaf*.55-.62+.42*np.clip((e[None]-Y)/9,-1.6,1.05)-.34*np.exp(-((np.arange(W)-205)/15.)**2)[None]; on=d>.02; m[:TOP]=N['sky']
    w=np.zeros((H,W),bool)
    for x1,y1,q in ((58,4,1.6),(84,-2,1.4),(178,2,1.7),(196,10,1.1),(150,-4,1.2)):
        for t in np.linspace(0,1,160):
            px=128+(x1-128)*t+2*np.sin(t*9+x1); py=25+(y1-25)*t**.75; r0=(1-t)*q+.5
            for a in range(int(-r0),int(r0)+1): 
                if 0<=int(py+a)<TOP: w[int(py+a),int(px)%W]=True
    c=np.where(on,np.where(tone+.35*(clump-.5)>.52,N['leaf2_n'],N['leaf1_n']),np.where(w,N['wood_n'],N['sky'])); c=np.where(w&(leaf<.52),N['wood_n'],c)
    m[:TOP]=c[:TOP]; return m
def near(m):
    x=np.arange(W)*2*np.pi/W; shore=112.6+1.2*np.sin(x*2+.6)+.9*np.sin(x*5+2)+.5*np.sin(x*9)
    big=per((9,34),11); mid=per((4,11),12); fine=per((1.6,4),13,2); v=.9*(big-.5)+.6*(mid-.5)+.2*(fine-.5)
    g=np.where(v>.13,N['grass2'],np.where(v<-.12,N['grass0'],N['grass1'])); G=Y>=shore[None]
    pc=128+1.8*np.sin(x*3+2)+1.5*np.sin(x*7); pw=5.2+3*(mid-.5); d=np.abs(Y-pc[None]); g=np.where(d<pw,np.where((d>pw-1.5)|(fine<.33),N['path0'],N['path1']),g)
    m=np.where(G,g,m); m[(Y>=shore[None])&(Y<shore[None]+1.6)]=N['grass0']
    r=np.random.default_rng(6)
    def blade(x,y,h,lean,c1,c2):
        for t in range(int(h)+1):
            xx=int(round(x+lean*t*t/max(h,1)))%W; yy=int(round(y-t))
            if (112 if y<126 else 0)<=yy<H: m[yy,xx]=c2 if t>h*.45 else c1
    for c in (18,46,92,131,170,226): # reeds
        for i in range(9): blade(c+r.normal(0,6),117+r.uniform(0,3),r.uniform(4,8),r.normal(0,.35),N['grass0'],N['grass2'])
    for i in range(26): blade(r.uniform(0,W),r.uniform(136,143),r.uniform(3,6),r.normal(0,.3),N['grass0'],N['grass2'])
    for i in range(44):
        x0=r.normal(r.choice([70,205]),17)%W; y0=r.uniform(136,142); m[int(y0),int(x0)%W]=N['blue']; m[int(y0),int(x0+1)%W]=N['blue']; m[min(H-1,int(y0)+1),int(x0)%W]=N['grass0']
    return m
def picture():
    m=far(); m[HZ:LAKE1]=m[2*HZ-LAKE1:HZ][::-1]; m[LAKE1:]=N['sky']; return canopy(near(m))
def rgb(m): return (np.array([c for c,_,_ in L.mats])[m]*255//31).astype(np.uint8)
if __name__=='__main__':
    m=picture(); np.save('pic.npy',m.astype(np.uint8)); Image.fromarray(rgb(m)).resize((W*5,H*5),0).save('pic.png')
