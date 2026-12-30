# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""The light for every place of the firefly, and for the end. Writes looks.u8 to the folder WORK (581 pictures of 160 x 144, 40 MB) and groups.json here.
It starts from two photographs of the live light's lakeside in night-and-moon.bin: what color each dot has, how much light it lets through, the light of the sky."""
import sys,os,json,math,zlib,ctypes,numpy as np
from multiprocessing import Pool
HERE=os.path.dirname(os.path.abspath(__file__)); W=os.environ['WORK']; P=lambda a:a.ctypes.data_as(ctypes.c_void_p); f32=ctypes.c_float
field=ctypes.CDLL(W+'/field.so'); point=ctypes.CDLL(W+'/point.so'); SHAPE=(144,160)
X0,Y0,STEP,NX,NY=12,11,6,25,21                                  # the places: 25 across, 21 down, six dots apart
BX=[0,5,10,15,20,25]; BY=[0,4,8,12,16,21]                       # 25 blocks of places. The places of a block share their tiles
FRIENDS=[(30,29),(49,50),(112,40),(146,60),(27,104),(70,101),(133,106),(96,125)]
HOME=(83,60)                                                    # above the stag's antlers
GOLD,LIME=(1,.80,.28),(.80,1,.25)
LIGHT,FRIEND_LIGHT=14000,5500                                   # how bright. 1024 is a dot in its full color

def photograph(n):
    raw=np.frombuffer(zlib.decompress(open(HERE+'/night-and-moon.bin','rb').read()),np.uint8); r=raw[n*len(raw)//2:(n+1)*len(raw)//2]
    px=r[:46080].view(np.uint16).copy(); label,table,air=r[46080:69120].copy(),r[69120:69252].copy(),r[69252:].reshape(44,5)
    mark=np.zeros(23040,np.uint8); field.marks(P(label),P(table),P(mark)); sky=np.zeros((144,3),np.uint8); line=0
    for a in air:
        sky[line:]=a[2:5]; line=int(a[1])
        if not line: break
    return px,mark,sky
colors=lambda px:np.stack([(px>>5*q&31)/31 for q in range(3)],-1).reshape(144,160,3)

class Scene:
    def __init__(s):
        px,mark,sky=photograph(0); s.mark=mark.reshape(SHAPE); s.color=colors(px); s.base=np.repeat((sky*np.array([.33,.35,.45]))[:,None],160,1).astype(np.float32)*4
        solid=(s.mark&15).copy(); solid[solid==4]=1             # the far hills would swallow the light of a lamp in front of them
        near=np.zeros(SHAPE,bool); near[58:102,76:100]=1; s.stag=near&(solid>=8); solid[s.stag]=2; s.passes=((((16-solid)/16)**2.4)**.5).astype(np.float32)
        p=px.reshape(SHAPE)[24:47,20:]; blue=(s.mark[24:47,20:]==0)&(s.color[24:47,20:,2]>s.color[24:47,20:,0]); s.sky=np.isin(px.reshape(SHAPE),np.unique(p[blue]))
        px,mark,sky=photograph(1); s.moon_color=colors(px); m=mark.reshape(SHAPE)>>4>0; s.moon_mark=np.where(m,15,s.mark); s.moon_glow=m   # the same night with the moon and the shining stag
        s.moon_base=np.zeros((144,160,3),np.float32); sky=np.ascontiguousarray(sky); field.field(P(px),P(mark),P(sky),P(s.moon_base)); s.moon_paint=np.zeros((144,160,3),np.float32); field.paint(P(px),P(mark),P(s.moon_base),P(s.moon_paint))
    def lamp(s,x,y): # the light of a lamp of strength 1. The lake shows what the far shore gets, upside down
        o=np.zeros(SHAPE,np.float32); point.point(P(s.passes),f32(x+.5),f32(y+.5),f32(2.2),P(o))
        if y<80: above=o[48:80][::-1]; o[80:112]=o[80:112]*.35+above*.7
        return o
    def paint(s,base,lamps,haze,color,mark,dark_stag): # lamps: light, strength, color
        F=base.copy(); amount=np.zeros(SHAPE,np.float32); hue=np.zeros((144,160,3),np.float32)
        for o,p,c in lamps:
            a=o*p; c=np.array(c,np.float32); F+=a[...,None]*c*np.where(s.sky,.12,1)[...,None]; amount+=a/1024; hue+=a[...,None]/1024*c
        warm=hue/np.maximum(amount,1e-6)[...,None]*np.array([1,.87,.78])
        if dark_stag: F[s.stag]=base[s.stag]*.5
        v=F/1024; v=np.where(v>.8,.8+.32*(1-np.exp(-(v-.8)/.512)),v)    # a soft top: a color close to the lamp keeps its hue
        o=np.clip(color*np.maximum(v,1e-6)**(1/2.2),0,1)
        k=(1-np.exp(-np.where(s.sky,haze,haze*.45)*np.maximum(amount,0)**.95)); k=np.where(s.stag,k*.15,k)[...,None]; hot=np.clip(amount/9,0,1)[...,None]     # misty air glows around a lamp
        o=o*(1-k)+(warm*(1-hot)+np.array([1,.95,.70])*hot)*k
        return np.clip(np.where((mark==15)[...,None],color,o),0,1)
    def place(s,x,y): return s.paint(s.base,[(s.lamp(x,y),LIGHT,GOLD)],.5,s.color,s.mark,True)
    def end(s,mine,friends,moon): # how bright the firefly and its friends are, and how far the moon is up, 0 to 1
        if not hasattr(s,'eight'): s.eight=[s.lamp(*f) for f in FRIENDS]; s.home=s.lamp(*HOME)
        lamps=[(s.home,mine*LIGHT,GOLD)]+[(o,f*FRIEND_LIGHT,LIME if k%2 else GOLD) for k,(o,f) in enumerate(zip(s.eight,friends))]; haze=.5*(1-.6*moon)
        o=s.paint(s.base,lamps,haze,s.color,s.mark,True)
        if moon: q=s.paint(s.moon_base,lamps,haze,s.moon_color,s.moon_mark,False); q[s.moon_glow]=np.clip(s.moon_paint,0,1)[s.moon_glow]; o=(o**2.2*(1-moon)+q**2.2*moon)**(1/2.2)
        return o
breath=lambda t,k:.35+.65*(.5+.5*math.cos(2*math.pi*(t/32*(1+k%2)+k*.37)))
def start(): global S; S=Scene()   # every process of the Pool makes its own. Only Linux up to Python 3.13 hands them the one from the main program
def one(i):
    if i<NX*NY: o=S.place(X0+i%NX*STEP,Y0+i//NX*STEP)
    elif i<NX*NY+24: # the friends light up one after the other, then the moon rises
        t=i-NX*NY; c=min(1,max(0,(t-6)/17)); moon=c*c*(3-2*c); o=S.end(1-.35*moon,[min(1,max(0,(t+1-k)/2))*(1-moon*(1-breath(0,k))) for k in range(8)],moon)
    else: o=S.end(.65,[breath(i-NX*NY-24,k) for k in range(8)],1) # everybody breathes, a round of 32
    return (o*255+.5).astype(np.uint8)
GROUPS=[[y*NX+x for y in range(BY[j],BY[j+1]) for x in range(BX[i],BX[i+1])] for j in range(5) for i in range(5)]+[list(range(525,535)),list(range(535,549)),list(range(549,581))]
if __name__=='__main__':
    with Pool(4,start) as p: a=np.stack(p.map(one,range(581),8))
    a.tofile(W+'/looks.u8'); json.dump(GROUPS,open(HERE+'/../groups.json','w')); print(a.shape,len(GROUPS),'groups')
