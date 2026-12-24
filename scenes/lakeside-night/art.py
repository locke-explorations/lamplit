# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""A lakeside under broken clouds, 256 pixels around, drawn as materials. No light in here: a material is a color and how much light it stops."""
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
    a('c1',(31,24,26)); a('c2',(30,19,25),0,1); a('c3',(24,15,25),0,11) # the clouds: the dark parts stop the light
    return L
L=materials(); N=L.names
def per(cell,seed,oct=3): # noise that repeats every 256 pixels
    a=noise((H,W*2),cell,seed,oct); w=np.linspace(0,1,W)[None]; return a[:,:W]*w+a[:,W:]*(1-w)
FARTREES=[(8,27,1,0),(30,31,2,1),(52,25,0,0),(66,29,3,1),(92,22,1,0),(118,25,2,0),(150,31,0,1),(172,26,3,0),(196,32,1,1),(214,24,0,0),(236,29,2,1)]
NEARTREES=[(20,53,0,0),(79,46,2,1),(138,55,3,0),(163,42,1,1),(222,50,1,0)]
STAG="""
..#...#..........
#.#.#.#.#........
.##.#.##.........
..#####..........
...####..........
.######..........
####.##..........
.....###.......#.
.....############
.....###########.
.....###########.
......##########.
......###....###.
......#.#.....###
......#.#.....#.#
......#..#....#.#
......#..#...#..#
......#..#...#..#""".split()
def far(trees=NEARTREES,fars=FARTREES):
    m=np.full((H,W),N['sky']); x=np.arange(W)*2*np.pi/W
    h1=9+4*np.sin(x*2+1)+2.5*np.sin(x*5+2); m[(Y>HZ-3-h1[None])]=N['haze']
    for sx,h,k,f in fars:
        for d in (-W,0,W): stamp(m,N,sx+d,HZ-2,h,k,bool(f),20)
    for sx,h,k,f in trees:
        for d in (-W,0,W): stamp(m,N,sx+d,HZ,h,k,bool(f),10)
    g=per((4,9),5); m[(Y>=HZ-3)&(m!=N['wood_n'])]=N['grass1']; m[(Y==HZ-3)&(g>.5)&(m==N['grass1'])]=N['haze']
    for j,l in enumerate(STAG): # it stands on the shore
        for i,p in enumerate(l):
            if p=='#': m[HZ-2-len(STAG)+j,103+i]=N['wood_n']
    m[:TOP]=N['sky']; return m
LEAVES=[l.split('|') for l in ("..#..|#.#.#|#####|.###.|..#..",".##.|####|###.|.#..","#..|##.|###|.##","..##|.###|###.|#...",".#.|###|###|.#.")]
def canopy(m,seed=4,n=170,half=W//2):
    """the crowns of the trees close by, over your head, leaf by leaf. They repeat after 128 pixels, only the boughs of the trunk at x = 128 don't"""
    g=np.random.default_rng(seed); x=np.arange(half)*2*np.pi/half; edge=15+3*np.sin(x*2+.4)+2*np.sin(x*3+2)+1.4*np.sin(x*7+1); c=np.full((TOP,half),N['sky'])
    for px in range(half): c[:max(0,int(edge[px]-6)),px]=N['leaf1_n']
    p=[]
    for i in range(n): px=int(g.integers(half)); p.append((g.random()**.8*(edge[px]+2)-3,px))
    for py,px in sorted(p,reverse=True): # the lower ones hang behind the upper ones, each with a dark side
        l=LEAVES[g.integers(len(LEAVES))]; l=[r[::-1] for r in l] if g.random()<.5 else l; light=N['leaf2_n'] if g.random()<.6 else N['leaf1_n']
        for d,color in ((1,N['leaf1_n']),(0,light)):
            for a,r in enumerate(l):
                for b,ch in enumerate(r):
                    if ch=='#' and 0<=int(py)+a+d<TOP: c[int(py)+a+d,(px+b+d)%half]=color
    c=np.concatenate([c,c],1)
    for x1,y1,q in ((92,3,1.7),(104,-2,1.3),(156,-2,1.4),(166,6,1.6)):
        for t in np.linspace(0,1,160):
            px=128+(x1-128)*t+1.5*np.sin(t*7+x1); py=25+(y1-25)*t**.8; r0=(1-t)*q+.4
            for a in range(int(-r0),int(r0)+1):
                if 0<=int(py+a)<TOP and (t<.5 or c[int(py+a),int(px)%W]!=N['leaf2_n']): c[int(py+a),int(px)%W]=N['wood_n']
    m[:TOP]=c; return m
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
BAYER=np.tile(np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16+1/32-.5,(36,64))
class Noise: # value noise at any point
    def __init__(s,seed): s.g=np.random.default_rng(seed).random((512,512))
    def __call__(s,u,v,octaves=4,gain=.5):
        o=0;a=1;t=0; q=lambda i,j:s.g[j%512,i%512]
        for k in range(octaves):
            x,y=u*2**k+17*k,v*2**k+31*k; i,j=np.floor(x).astype(int),np.floor(y).astype(int); f,g=x-i,y-j; f=f*f*(3-2*f); g=g*g*(3-2*g)
            o=o+a*((q(i,j)*(1-f)+q(i+1,j)*f)*(1-g)+(q(i,j+1)*(1-f)+q(i+1,j+1)*f)*g); t+=a; a*=gain
        return o/t
def room(m):
    """how far every pixel is from the next tile that shows leaves, wood or hills: those tiles have no colors to spare for a cloud"""
    t=np.isin(m,[N[x] for x in ('leaf1_f','leaf2_f','leaf1_n','leaf2_n','wood_n','haze','grass1')]).reshape(H//8,8,W//8,8).any((1,3)); free=np.kron(~t,np.ones((8,8),bool)); d=np.zeros((H,W),int)
    for _ in range(12): d+=free; free=free&np.roll(free,1,1)&np.roll(free,-1,1)&np.vstack([free[:1],free[:-1]])&np.vstack([free[1:],free[-1:]])
    return d
def high_clouds(seed,cover,size,space,vanish=78,warp=.5):
    """one flat layer of thin clouds seen from below, going back to the horizon. They let the light through"""
    n,w=Noise(seed),Noise(seed+50); z=54./np.clip(vanish-Y,4,99)
    def at(x): u=(x-128)*z/(38*size); v=z*2.6/size; return n(u+warp*(w(u*1.3,v*1.3,2)-.5),v+warp*(w(u*1.3+9,v*1.3+5,2)-.5),4,.55)
    k=np.arange(W)/W; k=(k*k*(3-2*k))[None]; a,b=at(X.astype(float)),at(X.astype(float)-W); d=(a*(1-k)+b*k-.5)/np.sqrt(k*k+(1-k)**2) # the left edge meets the right one
    s=d[TOP:64]; d=(d-np.quantile(s,1-cover))/s.std(); y=np.arange(H)[:,None]
    d=d-1.6*np.clip((33-y)/9,0,1)-1.1*np.clip((y-50)/14,0,1)+BAYER*.35; d[space<6*per((2,5),51,2)]=-9; d[:TOP]=-9; return np.where(d>.75,2,np.where(d>0,1,0))
def low_clouds(seed,clouds,space):
    """thick clouds in the gaps between the trees. They stop the light, so the rays come past them. clouds: middle, base line, half the width, height"""
    r=np.random.default_rng(seed); f=np.full((H,W),-9.); up=np.zeros((H,W))
    for i,(cx,b,w,h) in enumerate(clouds):
        g=np.full((H,W),-9.)
        for j in range(int(8+w/3)):
            u=np.clip(r.normal(0,.5),-1,1); px=cx+u*w; R=h*(1.05-.7*u*u)*r.uniform(.4,.9)+1; py=b-R*r.uniform(.45,.9)
            dx=(X-px+W/2)%W-W/2; g=np.maximum(g,R-np.sqrt((dx*.7)**2+(Y-py)**2*1.15))
        g=np.minimum(g,(b+1.2-Y)*1.6+1.2*np.sin(X*.33+i)); new=g>f; up=np.where(new,(b-Y)/h,up); f=np.maximum(f,g)
    n1=per((2.6,5),seed+7,2)-.5; n2=per((6,15),seed+8,2)-.5; f=f+n1*3.2+n2*4.5; edge=space-6.5*per((3,4),52,2); f[edge<0]=-9; t=np.minimum(edge*1.6+1,f+n1*4-2.9*np.clip(1-up*2.2,0,1))
    return np.where(f<=0,0,np.where(t>4.2,3,np.where(t>1.6,2,1)))
SEEDS=(7,.45,.55,2); CLOUDS=[(182,45,13,9),(240,38,14,8),(207,31,8,4),(58,40,14,9),(104,46,12,9),(82,31,8,4)] # where the thick ones are
def picture():
    m=far(); a,cover,size,b=SEEDS; q=room(canopy(m.copy())); c=low_clouds(b,CLOUDS,q); c=np.where(c>0,c,high_clouds(a,cover,size,q)); s=(m==N['sky'])&(Y<HZ)
    for i in (1,2,3): m[s&(c==i)]=N[f'c{i}']
    m[HZ:LAKE1]=m[2*HZ-LAKE1:HZ][::-1]; m[LAKE1:]=N['sky']; m[:TOP]=N['sky']; return canopy(near(m))
def rgb(m): return (np.array([c for c,_,_ in L.mats])[m]*255//31).astype(np.uint8)
if __name__=='__main__': m=picture(); Image.fromarray(rgb(m)).resize((W*5,H*5),0).save('pic.png')
