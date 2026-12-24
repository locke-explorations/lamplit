# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Own demo scene: a cottage garden at night. 256x256 pixels, 8 background palettes of 4 colors, tiles of 8x8.
import numpy as np
from PIL import Image
S=256
rng=np.random.default_rng(7)
G=(9,17,8)
BGP=[ # full-light colors, 0..31
 [G,(6,13,7),(13,21,9),(28,24,17)],            # 0 grass, white flowers
 [G,(16,12,8),(21,17,11),(25,21,14)],          # 1 path
 [G,(3,8,7),(6,15,8),(13,22,9)],               # 2 leaves
 [G,(8,5,4),(16,10,6),(24,17,10)],             # 3 wood
 [(26,24,20),(19,17,15),(10,8,9),(15,10,7)],   # 4 wall: plaster, shade, stone line, beam
 [(9,4,6),(18,7,7),(24,11,8),(28,17,11)],      # 5 roof
 [(31,28,16),(8,5,4),(26,24,20),(31,20,8)],    # 6 window: glow, frame, plaster, amber
 [(6,11,19),(9,16,24),(16,24,29),G],           # 7 water
]
col=np.zeros((S,S),np.uint8); pal=np.zeros((S//8,S//8),np.uint8)
def setpal(x,y,w,h,p): pal[y//8:(y+h+7)//8, x//8:(x+w+7)//8]=p
def grass():
    for y in range(0,S,8):
        for x in range(0,S,8):
            r=rng.random()
            if r<.30:
                a,b=rng.integers(1,6),rng.integers(2,7); col[y+b,x+a]=2; col[y+b-1,x+a]=2; col[y+b,x+a+1]=1
            elif r<.42:
                a,b=rng.integers(1,6),rng.integers(2,7); col[y+b,x+a]=1; col[y+b-1,x+a+1]=1
            elif r<.47:
                a,b=rng.integers(1,6),rng.integers(1,6); col[y+b,x+a]=3; col[y+b,x+a+1]=3; col[y+b+1,x+a]=1
def path(segs,r=9):
    yy,xx=np.mgrid[0:S,0:S]; d=np.full((S,S),1e9)
    for (x0,y0),(x1,y1) in segs:
        vx,vy=x1-x0,y1-y0; t=np.clip(((xx-x0)*vx+(yy-y0)*vy)/(vx*vx+vy*vy),0,1); d=np.minimum(d,np.hypot(xx-x0-t*vx,yy-y0-t*vy))
    d+=1.4*np.sin(xx*.7)+1.2*np.cos(yy*.9+xx*.2)
    for ty in range(S//8):
        for tx in range(S//8):
            s=np.s_[ty*8:ty*8+8,tx*8:tx*8+8]
            if (d[s]<r).any() and pal[ty,tx]==0:
                pal[ty,tx]=1; m=d[s]; c=np.zeros((8,8),np.uint8); c[m<r]=2; c[(m<r)&(m>r-1.6)]=1
                for _ in range(3):
                    a,b=rng.integers(0,8,2)
                    if m[b,a]<r-2: c[b,a]=rng.choice([1,3])
                col[s]=c
def leaves(cx,cy,rx,ry,seed,p=2):
    r=np.random.default_rng(seed); x0,x1=(cx-rx)//8*8,(cx+rx+7)//8*8; y0,y1=(cy-ry)//8*8,(cy+ry+7)//8*8
    H=np.full((S,S),-1.0); yy,xx=np.mgrid[0:S,0:S]
    n=int(rx*ry/7)
    base=((xx+.5-cx)/(rx*.86))**2+((yy+.5-cy)/(ry*.86))**2<1; H[base]=0; col[base]=1
    for i in range(n):
        a=r.random()*6.283; q=np.sqrt(r.random())*.86; px,py=cx+rx*q*np.cos(a),cy+ry*q*np.sin(a); rr=3.2+2.2*r.random()
        d=((xx+.5-px)**2+(yy+.5-py)**2)/rr**2; h=(-py*.10)+(1-d)*1.0+r.random()*.2
        lit=(-(xx-px)*.35-(yy-py)*.75)/rr
        m=(d<1)&(np.where(d<1,h,-9)+40>H); H[m]=(h+40)[m]
        col[m]=np.where(lit[m]>.35,3,np.where(lit[m]>-.35,2,1))
    m=H>=0; e=m&~(np.roll(m,1,0)&np.roll(m,-1,0)&np.roll(m,1,1)&np.roll(m,-1,1)); col[e]=1
    for ty in range(y0//8,y1//8):
        for tx in range(x0//8,x1//8):
            s=np.s_[ty*8:ty*8+8,tx*8:tx*8+8]
            if m[s].any(): pal[ty,tx]=p; c=col[s]; c[~m[s]]=0
def trunk(x,y,w=8,h=8):
    setpal(x,y,w,h,3); col[y:y+h,x:x+w]=0; col[y:y+h,x+1:x+w-1]=2; col[y:y+h,x+1]=1; col[y:y+h,x+w-2]=1; col[y:y+h,x+w//2-1]=3; col[y+h-1,x:x+w]=1
def tree(cx,by,seed,rx=16,ry=14): trunk(cx-4,by-8); leaves(cx,by-8-16,rx,15,seed)
def post(x,y):
    setpal(x,y,8,16,3); col[y:y+16,x:x+8]=0; col[y+1:y+15,x+2:x+6]=2; col[y+1:y+15,x+2]=1; col[y+2:y+14,x+4]=3; col[y:y+2,x+1:x+7]=3; col[y+2,x+1:x+7]=1; col[y+14:y+16,x+1:x+7]=1
def picket(x,y):
    setpal(x,y,8,8,3); col[y:y+8,x:x+8]=0
    for a in (0,4): col[y+1:y+8,x+a:x+a+2]=3; col[y+7,x+a:x+a+2]=1; col[y,x+a]=2
    col[y+3:y+5,x:x+8]=2; col[y+3:y+5,x]=3; col[y+3:y+5,x+4]=3
def lamp(x,y): # 8 wide, 24 tall, glowing head
    setpal(x,y,8,8,6); setpal(x,y+8,8,16,3); col[y:y+24,x:x+8]=0
    col[y:y+8,x:x+8]=1; col[y+2:y+7,x+2:x+6]=0; col[y+3:y+6,x+3:x+5]=0; col[y+2,x+2:x+6]=3
    col[y+8:y+24,x+3:x+5]=1; col[y+8:y+23,x+3]=2; col[y+22:y+24,x+1:x+7]=1
def house(x,y):
    W=88
    setpal(x,y,W,32,5) # roof
    for j in range(32):
        inset=max(0,8-j) if j<8 else 0
        for i in range(W):
            if i<inset or i>=W-inset: c=0
            else:
                row=j//4; o=(row&1)*4; c=2 if (j%4)<2 else 1
                if (i+o)%8==0: c=0
                if j%4==3: c=0 if (i+o)%8 in(0,7) else 1
                if j<2: c=3
            col[y+j,x+i]=c
    # corners outside the roof are leaves tiles so they can show grass: keep simple, square roof with ridge
    for j in range(8):
        for i in list(range(0,8-j))+list(range(W-8+j,W)): col[y+j,x+i]=0
    wy=y+32; setpal(x,wy,W,24,4); col[wy:wy+24,x:x+W]=0
    col[wy:wy+3,x:x+W]=2; col[wy+3,x:x+W]=1
    for i in (0,W-4): col[wy:wy+24,x+i:x+i+4]=3
    col[wy+20:wy+24,x:x+W]=1
    for i in range(0,W,8): col[wy+20:wy+24,x+i]=2
    col[wy+20,x:x+W]=2
    for wx in (x+16,x+56): # windows 16x16
        setpal(wx,wy+8,16,8,6)
        col[wy+8:wy+16,wx:wx+16]=1; col[wy+9:wy+15,wx+1:wx+7]=0; col[wy+9:wy+15,wx+9:wx+15]=0; col[wy+13:wy+15,wx+1:wx+7]=3; col[wy+13:wy+15,wx+9:wx+15]=3
        col[wy+7,wx:wx+16]=3; col[wy+16,wx:wx+16]=3
    dx=x+40; col[wy+5:wy+24,dx-1:dx+9]=2; setpal(dx,wy+8,8,16,4); col[wy+6:wy+24,dx:dx+8]=3; col[wy+6:wy+24,dx+2]=2; col[wy+6:wy+24,dx+5]=2; col[wy+15,dx+6]=0
def pond(cx,cy,rx,ry):
    yy,xx=np.mgrid[0:S,0:S]; d=np.hypot((xx-cx)/rx,(yy-cy)/ry)+.03*np.sin(xx*.5+yy*.3)
    for ty in range(S//8):
        for tx in range(S//8):
            s=np.s_[ty*8:ty*8+8,tx*8:tx*8+8]
            if (d[s]<1).any():
                pal[ty,tx]=7; m=d[s]; c=np.full((8,8),3,np.uint8); c[m<1]=0; c[(m<1)&(m>.9)]=2; c[m<.9]=0
                if rng.random()<.6:
                    a,b=rng.integers(0,4),rng.integers(1,7); q=m[b,a:a+4]<.85; c[b,a:a+4][q]=1
                if rng.random()<.25:
                    a,b=rng.integers(1,6),rng.integers(1,7)
                    if m[b,a]<.8 and m[b,a+1]<.8: c[b,a:a+2]=2
                col[s]=c
grass(); path([((128,100),(128,150)),((128,150),(84,180)),((84,180),(84,256)),((128,150),(172,172)),((172,172),(176,186))])
pond(212,212,30,22); house(84,40)
for i,(x,y) in enumerate([(30,62),(56,104),(218,70),(236,120),(20,140),(204,152),(240,176),(30,200),(156,244),(206,40),(12,96),(132,216)]): tree(x//8*8+4,y//8*8,20+i)
for i in range(4): post(40+i*16,128)
for x in range(8,72,8): picket(x,160) if x<64 else None
for x in range(136,176,8): picket(x,120)
lamp(104,128); lamp(184,168)
leaves(156,108,11,7,71); leaves(100,108,11,7,73)
if __name__=='__main__':
    P=np.array(BGP); im=P[np.repeat(np.repeat(pal,8,0),8,1),col]
    Image.fromarray((im*255/31).astype(np.uint8)).resize((768,768),0).save('world.png')
    t={ (col[y:y+8,x:x+8].tobytes()) for y in range(0,S,8) for x in range(0,S,8)}; print('tiles',len(t))
