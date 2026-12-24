# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Trees grown by a small program, noise that looks like ground and leaves, and a deer. Materials only, no light."""
import math
import numpy as np
from PIL import Image, ImageDraw
W,H=160,144
class Land:
    def __init__(s): s.mats=[]; s.names={}; s.m=np.zeros((H,W),int)
    def mat(s,name,c,glow=0,block=0): s.names[name]=len(s.mats); s.mats.append((c,glow,block)); return s.names[name]
def noise(shape,cell,seed,oct=3):
    r=np.random.default_rng(seed); out=np.zeros(shape); amp=1
    for o in range(oct):
        cy,cx=cell[0]/2**o,cell[1]/2**o; gh,gw=int(shape[0]/cy)+3,int(shape[1]/cx)+3; g=r.random((gh,gw))
        yy=np.arange(shape[0])/cy; xx=np.arange(shape[1])/cx; y0=yy.astype(int); x0=xx.astype(int); fy=(yy-y0)[:,None]; fx=(xx-x0)[None]; fy=fy*fy*(3-2*fy); fx=fx*fx*(3-2*fx)
        a=g[y0][:,x0];b=g[y0][:,x0+1];c=g[y0+1][:,x0];d=g[y0+1][:,x0+1]
        out+=amp*((a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy); amp*=.5
    return out/(2-2**(1-oct))
LEAFY=.70
def grow(seed,kind='oak',SZ=520):
    """a tree as a big mask: 1 wood, 2 leaf, 3 light leaf. foot at the bottom middle"""
    r=np.random.default_rng(seed); im=Image.new('L',(SZ,SZ),0); d=ImageDraw.Draw(im); tips=[]
    def br(x,y,a,l,w,dep):
        n=6; 
        for i in range(n):
            a+=r.normal(0,.07)+(.02 if dep else 0)*np.sign(a)*-1; x2=x+math.sin(a)*l/n; y2=y-math.cos(a)*l/n; w2=w*(1-.45*(i+1)/n)
            d.line((x,y,x2,y2),fill=1,width=max(1,int(round(w*(1-.45*i/n))))); d.ellipse((x2-w2/2,y2-w2/2,x2+w2/2,y2+w2/2),fill=1); x,y=x2,y2
            if dep and dep<4 and i>=2 and r.random()<.35: br(x,y,a+r.choice([-1,1])*r.uniform(.5,.9),l*r.uniform(.4,.6),w2*.6,dep+1)
        if dep>=2: tips.append((x,y))
        if dep<5:
            for s in ((-1,1) if r.random()<.8 else (-1,0,1)): br(x,y,a+s*r.uniform(.28,.62),l*r.uniform(.62,.8),w*.55*r.uniform(.8,1),dep+1)
    base=SZ-4; w0=SZ*.036
    d.polygon([(SZ/2-w0*1.1,base+4),(SZ/2-w0*.5,base-20),(SZ/2+w0*.5,base-20),(SZ/2+w0*1.2,base+4)],fill=1)
    br(SZ/2,base,r.normal(0,.03),SZ*.27,w0,0)
    a=np.array(im); leaf=np.zeros((SZ,SZ)); 
    for x,y in tips:
        for _ in range(5):
            cx,cy=x+r.normal(0,SZ*.03),y+r.normal(0,SZ*.025); q=r.uniform(.012,.03)*SZ; x0,x1,y0,y1=int(max(0,cx-q)),int(min(SZ,cx+q)),int(max(0,cy-q)),int(min(SZ,cy+q))
            if x1<=x0 or y1<=y0: continue
            yy,xx=np.mgrid[y0:y1,x0:x1]; leaf[y0:y1,x0:x1]=np.maximum(leaf[y0:y1,x0:x1],1-((xx-cx)**2+(yy-cy)**2)/q**2)
    n=noise((SZ,SZ),(SZ/40,SZ/40),seed+9,3); m=(leaf>.05)&(n+leaf*.35>LEAFY); l2=noise((SZ,SZ),(SZ/26,SZ/26),seed+5,2)
    a[m]=np.where(l2[m]>.52,3,2); return a
TREES=[grow(s) for s in (3,11,24,37)]
MIPS=[]
for t in TREES:
    m={}
    for k in (1,2,3): m[k]=[Image.fromarray(((t==k)*255).astype(np.uint8)).resize((520>>i,520>>i),Image.BOX) for i in range(5)]
    MIPS.append(m)
DEER=[".#....#......................",".##..##......................","..#..#.......................","..####.......................","...###.......................","..######.....................",".###.###.....................","......###....................","......####...................",".......#################.....",".......###################...",".......####################..",".......##################.##.","........#################..#.","........################.....","........###..........####....","........##.#.........#.##....","........##.#.........#..##...","........#..#.........#...#...","........#..#.........#...#...","........#..#.........#...#...","........#..#.........#...#...","........#..#.........#...#...","........##.##........##..##.."]
DM=np.array([[c=='#' for c in r] for r in DEER])
def stamp(m,N,sx,fy,px,k,flip,z0,mirror=False,zb=None):
    w=max(3,int(round(px))); lv=0
    while lv<4 and (520>>lv)>w*1.6: lv+=1
    x0,y0=sx-w/2,(fy if mirror else fy-w); X0,X1,Y0,Y1=max(0,int(round(x0))),min(W,int(round(x0+w))),max(0,int(round(y0))),min(H,int(round(y0+w)))
    if X1<=X0 or Y1<=Y0: return
    sc=(520>>lv)/w; top=520>>lv; box=(max(0,(X0-x0)*sc),max(0,(Y0-y0)*sc),min(top,(X1-x0)*sc),min(top,(Y1-y0)*sc)); cov={}
    for q in (1,2,3):
        src=MIPS[k][q][lv]
        if flip: src=src.transpose(Image.FLIP_LEFT_RIGHT)
        if mirror: src=src.transpose(Image.FLIP_TOP_BOTTOM)
        cov[q]=np.array(src.resize((X1-X0,Y1-Y0),Image.BILINEAR if sc<1.2 else Image.BOX,box=box)).astype(float)/255
    t='f' if z0>17 else 'n'; on=cov[1]*1.25+cov[2]+cov[3]>.45
    pick=np.where(cov[1]*1.6>=cov[2]+cov[3],(N['haze'] if t=='f' else N['wood_n']),np.where(cov[3]>cov[2],N['leaf2_'+t],N['leaf1_'+t])); sub=m[Y0:Y1,X0:X1]; sub[on]=pick[on]
    if zb is not None: zb[Y0:Y1,X0:X1][on]=z0
