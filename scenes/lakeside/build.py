# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the picture, the sprites and the evening's light into tables for a 16 KB game."""
import math, os, subprocess
from fit import *
def rgb15(c): return int(c[0])|int(c[1])<<5|int(c[2])<<10
def lerp(t,keys):
    ts=[k[0] for k in keys]; return [float(np.interp(t,ts,[k[1][j] for k in keys])) for j in range(len(keys[0][1]))]
def emit(c,g):
    """color and glow for a light of color c with strength 2^(g/2), g not whole"""
    k=math.ceil(g-1e-9); s=2**((g-k)/4.4); return [max(0,min(31,round(v*s))) for v in c],k
SUN=[(0,(46,31,25,13,5.6)),(40,(55,31,20,8,7)),(84,(66,31,14,5,8.8)),(112,(75,31,10,4,10)),(140,(93,31,8,4,10)),(255,(93,31,8,4,10))]
MOON=[(150,(92,17,18,31,2)),(166,(76,17,19,31,3)),(214,(44,14,20,31,3.6)),(255,(36,14,20,31,3.6))]
AMB=[(0,(108,98,170, 225,160,138, 140,122,120)),(34,(70,62,120, 186,114,92, 86,72,82)),(62,(42,36,82, 152,82,62, 48,38,50)),(90,(28,22,64, 136,62,48, 32,23,41)),(118,(22,18,58, 132,54,44, 24,18,40)),(146,(18,15,52, 112,44,46, 17,14,38)),(166,(13,13,46, 74,32,48, 12,12,36)),(192,(8,11,40, 30,21,50, 9,12,35)),(215,(6,10,38, 11,16,50, 9,12,36)),(255,(6,10,37, 10,15,48, 9,12,35))]
sky=[]
for t in range(0,256,2):
    y,cr,cg,cb,k=lerp(t,SUN if t<148 else MOON); c,k=emit((cr,cg,cb),k); sky+=[round(y),rgb15(c)&255,rgb15(c)>>8,k<<4]
air=[round(v) for t in range(0,257,16) for v in lerp(min(t,255),AMB)]
near=[min(255,round(256*(math.exp(-(HZ-y)/24) if y<HZ else .62*math.exp(-(y-HZ)/16)))) for y in range(2,144,4)] # how much of the horizon's light reaches each band of 4 lines
# ---- sprites
def b2(a): return np.stack([np.packbits((a&1).astype(np.uint8),axis=1),np.packbits((a>>1).astype(np.uint8),axis=1)],-1)
def cells(a): # 8x16 sprites, column by column
    p=b2(a); return b''.join(p[y:y+16,x].tobytes() for x in range(a.shape[1]//8) for y in range(0,a.shape[0],16))
r=np.random.default_rng(4)
def trunk(h=64):
    """16 wide, repeats every 64 lines: 1 dark wood, 2 lit bark"""
    a=np.zeros((h,16),int); yy=np.arange(h)*2*np.pi/h
    for y in range(h):
        l=2.6+.8*np.sin(yy[y]+1)+.5*np.sin(yy[y]*3); q=13.2+.7*np.sin(yy[y]*2)+.4*np.sin(yy[y]*5+1)
        a[y,int(round(l)):int(round(q))]=1
        for c,ph in ((6,0),(9,2),(11,4)):
            if np.sin(yy[y]*4+ph*1.7)+.6*np.sin(yy[y]*7+ph)>.55: a[y,c+int(round(.7*np.sin(yy[y]*2+ph)))]=2
    return a
def foot():
    a=np.zeros((16,32),int)
    for y in range(16):
        e=(y/15)**2.6*8; l=8+2.6+.6-e*1.0; q=8+13.2+e*.9; a[y,int(round(l)):int(round(q))+0]=1
    a[13:,:4]=np.where(r.random((3,4))<.0,1,a[13:,:4]); a[2:9,17]=2; a[5:12,14]=2; return a
def disc(R,size=32): return [sum(1<<7-i for i in range(8) if (c*8+i-size//2+.5)**2+(y-size//2+.5)**2<=R*R+R*.4) for c in range(size//8) for y in range(size)]
def dots(rows): a=np.zeros((16,8),int); [a.__setitem__((y,x),int(v)) for y,s in enumerate(rows) for x,v in enumerate(s) if v!='.']; return a
SP=[('TRUNK',trunk()),('FOOT',foot()),('FLY',np.hstack([dots(['1']),dots(['11','11'])])),('LEAF',np.hstack([dots(['.11','111','1']),dots(['11','.111'])])),('SOLID',np.ones((16,8),int))]
spr=b''; defs=''
for n,a in SP: defs+=f'#define T_{n} {len(spr)//16}\n'; spr+=cells(a)
defs+=f'#define T_SUN {len(spr)//16}\n#define SPRITE_BYTES {len(spr)}\n'
assert len(spr)//16+32<=128
# ---- background
T=order; raw=b''.join(b(t) for t in T); nt=len(T); n0=min(256,nt)
mp=bytearray(); at=bytearray()
for rr in range(18):
    for c in range(32):
        i=tm[rr,c]; mp.append((i&255)^0x80); at.append(att[rr,c]|(8 if i>255 else 0)|fl[rr,c])
plain_=[i for i,t in enumerate(T) if not t.any()][0]; assert plain_<256; defs+=f'#define T_PLAIN {plain_}\n'
def squeeze(name,d):
    open('x.bin','wb').write(d); subprocess.check_call([os.environ['GBDK']+'/bin/gbcompress','x.bin','y.bin'],stdout=subprocess.DEVNULL); z=open('y.bin','rb').read(); print(name,len(d),'->',len(z)); return z
def arr(name,v,ty='uint8_t'): return f"const {ty} {name}[] = {{{','.join(map(str,v))}}};\n"
info=dict(sky=(0,0),leaf1_f=(0,0),leaf2_f=(0,0),haze=(0,4),leaf1_n=(0,1),leaf2_n=(0,0),wood_n=(0,14),grass0=(0,0),grass1=(0,0),grass2=(0,0),path0=(0,0),path1=(0,0),blue=(0,0)); nm_={v:k for k,v in N.items()}
marks=[info[nm_[i]][0]<<4|info[nm_[i]][1] for p in P for i in p]
bgcol=[rgb15(L.mats[i][0]) for p in P for i in p]
tables=bytes(sky)+bytes(air)+bytes(near)+bytes(disc(12))+bytes(disc(6))
TOP='// SPDX-License-Identifier: GPL-3.0-only\n// Copyright (C) 2026 locke-explorations\n// written by build.py\n'
src='#pragma bank 1\n#include <stdint.h>\n'+arr('z_tiles0',squeeze('tiles, first half',raw[:n0*16]))+arr('z_tiles1',squeeze('tiles, second half',raw[n0*16:]))+arr('z_map',squeeze('map',bytes(mp)))+arr('z_att',squeeze('attributes',bytes(at)))+arr('z_sprites',squeeze('sprites',spr))+arr('z_tables',squeeze('tables',tables))+arr('bg_marks',marks)+arr('bg_colors',bgcol,'uint16_t')
open('data.c','w').write(TOP+src)
open('data.h','w').write(TOP+defs+f'''#define TABLES {len(tables)}
extern const uint8_t z_tiles0[], z_tiles1[], z_map[], z_att[], z_sprites[], z_tables[], bg_marks[];
extern const uint16_t bg_colors[];
''')
sh=np.zeros((64,130),int); xo=0
for n,a in SP: sh[:a.shape[0],xo:xo+a.shape[1]]=a; xo+=a.shape[1]+2
Image.fromarray(np.array([(200,190,210),(40,30,40),(110,80,60),(20,14,20)],np.uint8)[sh]).resize((130*6,64*6),0).save('spr.png')
