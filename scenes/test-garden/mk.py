# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Draws the scene (world.py) and writes the data files glow.asm includes. Run in a build folder.
# Three numbers after the command set the night sky's light (red, green, blue). Without them it is 9 12 26.
import math, sys
import numpy as np
import world as w
def rgb(c): return int(c[0])|int(c[1])<<5|int(c[2])<<10
def pals(ps,f=None): return b''.join((rgb(c if f is None else f(i,j,c))).to_bytes(2,'little') for i,p in enumerate(ps) for j,c in enumerate(p))
tiles={}; order=[]; tm=np.zeros((32,32),int)
for y in range(32):
    for x in range(32):
        t=w.col[y*8:y*8+8,x*8:x*8+8].tobytes()
        if t not in tiles: tiles[t]=len(order); order.append(t)
        tm[y,x]=tiles[t]
print('tiles',len(order)); assert len(order)<=256+224
def enc(t):
    a=np.frombuffer(t,np.uint8).reshape(8,8); o=b''
    for r in a: o+=bytes([sum(int(v&1)<<(7-i) for i,v in enumerate(r)),sum(int(v>>1)<<(7-i) for i,v in enumerate(r))])
    return o
data=b''.join(enc(t) for t in order); open('tiles0.bin','wb').write(data[:4096]); open('tiles1.bin','wb').write(data[4096:].ljust(16*224,b'\0'))
open('map.bin','wb').write((tm&255).astype(np.uint8).tobytes()); open('attr.bin','wb').write((w.pal|((tm>>8)<<3)).astype(np.uint8).tobytes())
def spr(rows): # 8x16
    a=np.zeros((16,8),np.uint8)
    for j,r in enumerate(rows):
        for i,ch in enumerate(r):
            if ch!='.': a[j,i]=int(ch)
    return enc(a[:8].tobytes())+enc(a[8:].tobytes())
hair=["..1111..",".111111.",".122221.",".121121.",".122221.","..1221.."]
back=["..1111..",".111111.",".111111.",".111111.",".111111.","..1111.."]
side=["..1111..",".111111.",".111222.",".111212.",".112222.","..1222.."]
body=[".133331.","13333331","12333321",".133331.",".133331."]
sb  =["..1331..",".133331.",".133321.",".133331.",".133331."]
A,B=["..1..1.."],["..1....."]; B2=[".....1.."]
S=[]
for h,b in ((hair,body),(back,body),(side,sb)):
    S+=[spr(["........"]*3+h+b+A),spr(["........"]*2+h+b+[".11..1..",".1......"]),spr(["........"]*2+h+b+["..1..11.","......1."])]
S.append(spr(["........"]*8+["..3.....",".333....",".111....",".111....",".222...."]))        # lantern
S.append(spr(["........"]*7+["...1....","..121...","...1...."]))                              # firefly
S.append(spr(["........"]*5+["..1111..",".111111.",".112211.",".112211.",".111111.","..1111.."])) # orb
open('spr.bin','wb').write(b''.join(S).ljust(512,b'\0')); print('sprite tiles',len(S)*2)
GLOW=(31,29,16)
OBP=[[(0,0,0),(5,4,6),(27,19,14),(12,14,24)],[(0,0,0),GLOW,(31,20,6),(9,5,4)],[(0,0,0),(24,31,12),(14,26,6),(0,0,0)],[(0,0,0),(24,31,12),(14,26,6),(0,0,0)],
     [(0,0,0),(31,9,7),(31,24,20),(0,0,0)],[(0,0,0),(8,14,31),(22,27,31),(0,0,0)],[(0,0,0),(26,8,31),(30,22,31),(0,0,0)],[(0,0,0),(31,16,4),(31,27,18),(0,0,0)]]
def nightb(i,j,c): 
    if i==6 and j in(0,3): return c
    return (round(c[0]*.34),round(c[1]*.40),round(c[2]*.62))
def nighto(i,j,c): return nightb(0,1,c) if i==0 or (i==1 and j==3) else c
open('pal_day.bin','wb').write(pals(w.BGP)+pals(OBP)); open('pal_night.bin','wb').write(pals(w.BGP,nightb)+pals(OBP,nighto))
# ---- the 64 light bytes: glow (0..15) and cover (0..15) for every palette color, then the light of the night sky
g=lambda G: 0 if G<=0 else int(np.clip(round(2*np.log2(4.82*G)),1,15))
m=np.zeros((16,4),np.uint8)
m[2,1:]=(7,6,5); m[3,1:]=(6,6,5); m[4]=1; m[5]=10; m[6]=(g(1.3)<<4|1,1,1,g(1.0)<<4|1)
m[8,1:]=3; m[9,1]=g(10)<<4; m[9,2]=g(7)<<4; m[9,3]=2
for p in (10,11): m[p,1]=g(5)<<4; m[p,2]=g(2)<<4
for p in (12,13,14,15): m[p,1]=g(3.4)<<4; m[p,2]=g(5)<<4
sky=[int(v) for v in sys.argv[1:4]] or [9,12,26]
L=m.tobytes()+bytes(sky+[1]); open('light.bin','wb').write(L); print(L.hex())
sin=bytes([int(round(20*math.sin(i*2*math.pi/256)))&255 for i in range(256)]); open('sin.bin','wb').write(sin)
solid=np.isin(w.pal,(4,5,6,7)).astype(np.uint8)
for y in range(32):
    for x in range(32):
        if w.pal[y,x]==3 and not (y>0 and w.pal[y-1,x]==6 and False): solid[y,x]=1
        if w.pal[y,x]==2 and (w.col[y*8:y*8+8,x*8:x*8+8]>0).mean()>.6: solid[y,x]=1
open('solid.bin','wb').write(solid.tobytes())
