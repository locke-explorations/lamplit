# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""The lakeside's light for any hour, place and trunk. The hours' tables are the ones of the lakeside for the live light (src/build.py), the light is worked out by the live light's own program (light.c)."""
import os,sys,re,ctypes,math,numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__))); sys.path[:0]=['.','../src']
from art import *
m=picture()                                   # materials, 144 x 256
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../src/build.py')).read(); src=src[src.index('def rgb15'):src.index('# ---- sprites')]; exec(src)
lib=ctypes.CDLL('./field.so'); fp=np.ctypeslib.ndpointer(np.float32); u8=np.ctypeslib.ndpointer(np.uint8); u16=np.ctypeslib.ndpointer(np.uint16)
lib.field.argtypes=[u16,u8,u8,fp,ctypes.c_int]; lib.air.argtypes=[u8,ctypes.c_int,fp]
CF=min(t for t in range(256) if lerp(t,SHOW)[0]>0); CT=max(t for t in range(256) if lerp(t,SHOW)[0]>0)
def amb(h):
    r=hours[h]; a=air[r[7]*18:r[7]*18+36]; f=r[8]; now=[a[i]+(a[i+18]-a[i])*f/256 for i in range(18)]; o=np.zeros((144,3))
    for y in range(144): i,g=stop[y//4*2],stop[y//4*2+1]; o[y]=[now[i+q]+(now[i+3+q]-now[i+q])*g/256 for q in range(3)]
    return np.clip(np.round(o),0,255).astype(np.uint8)
def colors(h):
    c=np.array([x[0] for x in L.mats],float); s=np.array(lerp(h,SKYCOL)); c[N['sky']]=s
    k=cloud(h) if CF<=h<=CT else list(s)*3+[0]
    for i in range(3): c[N[f'c{i+1}']]=k[i*3:i*3+3]
    return c,k[9]
COVER={'haze':4,'leaf1_n':1,'wood_n':14}
def marks(h): k=np.zeros(len(L.mats),np.uint8); [k.__setitem__(N[n],v) for n,v in COVER.items()]; k[N['c3']]=round(colors(h)[1]); return k
u5=lambda lo,hi:np.array([(lo|hi<<8)>>s&31 for s in (0,5,10)])
def sun(h): r=hours[h]; return r[0],u5(r[1],r[2]),r[3],u5(r[4],r[5]),r[6] # height, color, mark, heart's color, heart's mark
def disc_mask(R): y,x=np.mgrid[:32,:32]; return (x-15.5)**2+(y-15.5)**2<=R*R+R*.4
WAVE=[0,0,1,1,1,1,1,0,0,0,-1,-1,-1,-1,-1,0]
def see(h): return (N['sky'],) if CF<=h<=CT else (N['sky'],N['c1'],N['c2'],N['c3'])  # outside their hours the clouds are plain sky and hide nothing
def view(h,s,T,ground=None,water=0): # material picture on the screen: shore scroll s, trunk's left edge T (or None), ground strips' scrolls
    X=np.arange(160); v=np.zeros((144,160),int); cs=(128-(T if T is not None else 200))&255; v[:24]=m[:24][:,(X+cs)&255]; v[24:112]=m[24:112][:,(X+s)&255]
    for i in range(8): v[112+4*i:116+4*i]=m[112+4*i:116+4*i][:,(X+(ground[i] if ground is not None else s))&255]
    return v
def trunk_mask(T):
    a=np.zeros((144,160),np.uint8)
    for y in range(144):
        l,q=T+3,T+13
        if y>=128: e=((y-128)/15)**2.6*8; l-=e; q+=e*.9
        a[y,max(0,int(l)):max(0,min(160,int(q)))]=1
    return a
def light(h,s,T=None,ground=None,flies=(),drawsun=True,mark=None):
    SEE=see(h)
    """multiplier of every channel at every pixel"""
    v=view(h,s,T,ground); c,_=colors(h); c=np.round(c).astype(int); k=marks(h)[v]; px=c[v]; px=px[...,0]|px[...,1]<<5|px[...,2]<<10
    top,sc,sk,hc,hk=sun(h); sk,hk=(sk,hk) if mark is None else (mark,mark); w5=lambda q:int(q[0])|int(q[1])<<5|int(q[2])<<10
    big=disc_mask(12 if h<150 else 6); heart=disc_mask(5) if h<150 else disc_mask(6)&False
    if drawsun and top<80+14:
        for y in range(32):
            Y=top-16+y
            if 0<=Y<80:
                for x in range(32):
                    if big[y,x] and v[Y,64+x] in SEE: b=heart[y,x]; px[Y,64+x]=w5(hc if b else sc); k[Y,64+x]=hk if b else sk
            Y2=2*79+1-(top-16+y); g=(y%5)
            if 80<=Y2<112 and top-16+y<80 and g and (g!=2 or y<19):
                for x in range(32):
                    if big[y,x] and v[Y2,64+x] in SEE: b=heart[y,x]; q=hk if b else sk; px[Y2,64+x]=w5(hc if b else sc); k[Y2,64+x]=q-0x30 if q>0x30 else 0
    if T is not None: t=trunk_mask(T)>0; k[t]=14
    for x,y,g in flies:
        for dx,dy in ((0,0),(1,0),(0,1),(1,1)):
            if 0<=x+dx<160 and 0<=y+dy<144: px[y+dy,x+dx]=27|31<<5|9<<10; k[y+dy,x+dx]=g<<4
    M=np.zeros((144,160,3),np.float32); lib.field(np.ascontiguousarray(px.astype(np.uint16)),np.ascontiguousarray(k.astype(np.uint8)),np.ascontiguousarray(amb(h)),M,0); return M

def air_only(h): a=amb(h); M=np.zeros((144,3),np.float32); lib.air(np.ascontiguousarray(a),432,M); return M
def show(h,s,T=None,ground=None,M=None):
    v=view(h,s,T,ground); M=light(h,s,T,ground) if M is None else M; c=colors(h)[0]; o=np.minimum(255,c[v]*M*255/31)
    if T is not None: t=trunk_mask(T)>0; o[t]=np.minimum(255,np.array([5,3,4])*M[t]*255/31)
    return o.astype(np.uint8)
if __name__=='__main__':
    import time; t=time.time(); f=[show(h,s,T) for h,s,T in ((60,40,None),(60,40,55),(88,90,120),(95,90,None),(110,130,40),(140,20,None),(180,60,100),(230,170,None))]; print(time.time()-t); np.array(f).tofile('../d.rgb')
