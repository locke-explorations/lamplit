# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""The meteor: a lump of rock with craters that tumbles while it comes closer, worked out as a body in space, straight on the dots of the screen.
Every picture is a few 8x16 sprites. 1 so hot that it glows, 2 rock in the light, 3 dark rock"""
import numpy as np
FRONT=np.array([-.62,.48,.62]); FRONT/=np.linalg.norm(FRONT) # where it flies to: left, down and toward you. The air burns there
AXIS=np.array([.55,.78,.3]); AXIS/=np.linalg.norm(AXIS)
g=np.random.default_rng(5)
def dirs(n): v=g.normal(size=(n,3)); return v/np.linalg.norm(v,axis=1,keepdims=True)
BUMP=dirs(9); BH=g.uniform(-.36,.3,9); CR=np.array([[.1,.2,1],[.9,-.3,.2],[-.5,.7,.5],[-.8,-.5,-.1],[.2,-.9,-.3],[.3,.5,-.9],[-.4,-.1,-1],[.75,.6,.1]],float); CR/=np.linalg.norm(CR,axis=1,keepdims=True); CS=np.array([.5,.42,.4,.46,.44,.5,.4,.34])
def radius(d):
    """how far the surface is from the middle in the direction d (last axis x y z)"""
    r=1+sum(h*np.exp((d@b-1)*4.5) for b,h in zip(BUMP,BH))
    for c,s in zip(CR,CS): a=np.arccos(np.clip(d@c,-1,1))/s; r=r-.2*np.clip(1-a**2,0,1)**.6+.07*np.exp(-((a-1.08)/.2)**2)
    return r
def floor(d): return max_([1-np.arccos(np.clip(d@c,-1,1))/s for c,s in zip(CR,CS)]) # above 0 inside a crater
def max_(v): return np.max(v,axis=0)
def turn(a):
    x,y,z=AXIS; c,s=np.cos(a),np.sin(a); C=1-c
    return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
def frame(size,angle,box):
    """box x box dots with the rock in the middle, size dots wide"""
    R=turn(angle); u=(np.arange(box)+.5-box/2)/(size/2)*1.04; X,Y=np.meshgrid(u,u); hit=np.zeros((box,box),bool); P=np.zeros((box,box,3))
    for z in np.linspace(1.35,-.6,160): # from the front, the first place inside the rock
        p=np.stack([X,Y,np.full_like(X,z)],-1); l=np.linalg.norm(p,axis=-1); new=~hit&(l<radius((p/np.maximum(l,1e-6)[...,None])@R)); P[new]=p[new]; hit|=new
    e=.02; f=lambda q: np.linalg.norm(q,axis=-1)-radius(q/np.maximum(np.linalg.norm(q,axis=-1),1e-6)[...,None]@R)
    N=np.stack([f(P+np.eye(3)[k]*e)-f(P-np.eye(3)[k]*e) for k in range(3)],-1); N/=np.maximum(np.linalg.norm(N,axis=-1),1e-6)[...,None]
    LIGHT=np.array([-.75,-.2,.62]); l=N@(LIGHT/np.linalg.norm(LIGHT))-.45*(floor((P/np.maximum(np.linalg.norm(P,axis=-1),1e-6)[...,None])@R)>.12); s=P[...,0]*-.79+P[...,1]*.61; q=np.pad(hit,2); rim=hit&~(q[2:-2,3:-1]&q[2:-2,1:-3]&q[1:-3,2:-2]&q[3:-1,2:-2]&(q[4:,2:-2]&q[2:-2,:-4]|(size<14)))&(s>.12); o=np.where(hit,3,0); o[hit&(l>.28)]=2; o[hit&(s>.68+.12*(l<.2))|rim]=1
    for y in range(box): # a single dot that looks like none of its neighbors would only sparkle
        for x in range(box):
            if o[y,x]:
                q=[o[b,a] for a,b in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)) if 0<=a<box and 0<=b<box and o[b,a]]
                if q and o[y,x] not in q: o[y,x]=max(set(q),key=q.count)
    return o
SIZES=[6,8]+[round(4+27*((160+6*k)**3>>16)/256) for k in range(16)] # it grows the way things do that come closer: slowly for a long time, then all at once
def shape(size): return (1,1) if size<=8 else (2,1) if size<=16 else (3,2) if size<=24 else (4,2) # so many sprites wide and high
def pictures():
    """the tiles of every picture, column after column, from the top"""
    o=[]
    for k,s in enumerate(SIZES):
        w,h=shape(s); a=frame(s,.42*k+1.26,32)[16-8*h:16+8*h,16-4*w:16+4*w]
        o.append([a[y*8:y*8+8,x*8:x*8+8] for x in range(w) for y in range(2*h)])
    return o
TAIL=9; HIGH=[2]*5+[1]*4 # columns of the tail, and how many sprites high each one is
def tail():
    """the fire behind it, 8 dots to the right and 6 up from one column to the next: 1 white, 2 yellow, 3 orange. Near the rock it is as wide as the rock at its largest, a smaller one only gets the thin end"""
    r=np.random.default_rng(4); G=r.uniform(-1,1,(40,40)); o=[]
    def noise(a,b): i,j=int(np.floor(a)),int(np.floor(b)); u,v=a-i,b-j; u=u*u*(3-2*u); v=v*v*(3-2*v); g=lambda p,q:G[p%40,q%40]; return (g(i,j)*(1-u)+g(i+1,j)*u)*(1-v)+(g(i,j+1)*(1-u)+g(i+1,j+1)*u)*v
    for c in range(TAIL):
        h=HIGH[c]*16; a=np.zeros((h,8),int)
        for y in range(h):
            for x in range(8):
                dx=c*8+x+.5-4; dy=y+.5-h/2-6*c; s=dx*.8-dy*.6; q=dx*.6+dy*.8
                w=17.5*max(0,1-s/76)**.85+.01; v=1-abs(q)/w+(.6*noise(s/15+3,q/2.6+9)+.3*noise(s/6,q/1.8))*(.45+max(s,0)/60)
                a[y,x]=0 if v<.12 or s<-6 else 1 if v>.62+max(s,0)/110 else 2 if v>.36 else 3
        o.append([a[k*8:k*8+8] for k in range(h//8)])
    return o
if __name__=='__main__': # python3 meteor.py picture.png: eight of the pictures with their fire, to look at
    import sys
    from PIL import Image
    pal=np.array([(40,44,90),(255,214,120),(150,84,52),(58,34,40)],np.uint8); fire=np.array([(40,44,90),(255,255,230),(255,200,70),(255,96,20)],np.uint8)
    P=pictures(); T=tail(); S=[]
    for k in (0,1,3,6,9,12,15,17):
        I=np.zeros((112,112,3),np.uint8)+np.uint8((40,44,90)); w,h=shape(SIZES[k]); k0=max(0,7-round((SIZES[k]-4)/27*8)); ox,oy=26,84
        for c in range(k0,TAIL):
            a=np.vstack(T[c]); y0=oy-6*(c-k0)-len(a)//2-(2 if k0 else 0); x0=ox+8*(c-k0)+(2 if k0 else -4)
            for y in range(len(a)):
                for x in range(8):
                    if a[y,x] and 0<=y0+y<112 and x0+x<112: I[y0+y,x0+x]=fire[a[y,x]]
        for x in range(w):
            a=np.vstack(P[k][x*2*h:x*2*h+2*h])
            for y in range(16*h):
                for u in range(8):
                    if a[y,u]: I[oy-8*h+y,ox-4*w+x*8+u]=pal[a[y,u]]
        S.append(I)
    I=np.vstack([np.hstack(S[:4]),np.hstack(S[4:])]); Image.fromarray(I).resize((I.shape[1]*4,I.shape[0]*4),0).save(sys.argv[1])
