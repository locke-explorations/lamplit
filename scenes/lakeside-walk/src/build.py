# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the picture, the sprites and the evening's light into tables for a 16 KB game."""
import math
from fit import *
def rgb15(c): return int(c[0])|int(c[1])<<5|int(c[2])<<10
def lerp(t,keys):
    ts=[k[0] for k in keys]; return [float(np.interp(t,ts,[k[1][j] for k in keys])) for j in range(len(keys[0][1]))]
def emit(c,g):
    """color and glow for a light of color c with strength 2^(g/2), g not whole"""
    k=math.ceil(g-1e-9); s=2**((g-k)/4.4); return [max(0,min(31,round(v*s))) for v in c],k
# ---- the hours: golden as in the first lakeside, pink between hours 85 and 127, when the clouds catch the light, then a clearly blue dusk and night.
# The music's sunset drop is at hour 85 on the way down, its sunrise drop at hour 127 on the way up.
GOLD=(26,22,27); BLUE=(20,23,31)
SKYCOL=[(0,GOLD),(80,GOLD),(92,(25,22,29)),(116,(24,22,30)),(132,BLUE),(255,BLUE)]
# height, color and glow of the sun, and of its small heart, which draws the sharp rays
SUN=[(0,(46,31,25,13,5.6, 31,25,13,5.6)),(40,(54,31,20,8,7, 31,20,8,7)),(84,(63,31,14,5,8.8, 31,14,5,8.8)),(88,(64,31,14,9,9.4, 31,17,11,10.8)),(114,(70,31,12,8,9.8, 31,15,10,11.4)),(127,(76,31,11,6,10, 31,12,7,11)),(133,(80,31,10,4,10, 31,10,4,10)),(148,(93,31,8,4,10, 31,8,4,10)),(255,(93,31,8,4,10, 31,8,4,10))]
MOON=[(152,(92,17,18,31,2)),(168,(76,17,19,31,3)),(214,(44,14,20,31,3.6)),(255,(36,14,20,31,3.6))]
BASE=[(0,(108,98,170, 225,160,138, 140,122,120)),(34,(70,62,120, 186,114,92, 86,72,82)),(62,(42,36,82, 152,82,62, 48,38,50)),(84,(30,24,66, 138,64,50, 34,25,43)),(124,(9,46,140, 132,54,44, 24,18,40)),(148,(7,36,114, 112,44,46, 17,14,38)),(168,(6,23,76, 74,32,48, 12,12,36)),(192,(5,17,56, 30,21,50, 9,12,35)),(215,(4,15,48, 11,16,50, 9,12,36)),(255,(4,14,46, 10,15,48, 9,12,35))]
LINES=[10,24,44,62,80]; SHARE=[.43,.12,.223,.472,1] # the light of the air at five heights and at your feet. The leaves overhead keep some of the horizon's warm light
def base(t): v=lerp(t,BASE); return [v[i]+(v[3+i]-v[i])*k for k in SHARE for i in range(3)]+v[6:]
def mix(a,b_,f): return [x+(y-x)*f for x,y in zip(a,b_)]
PINK=(92,50,110, 104,62,158, 152,72,138, 186,88,104, 178,78,74, 92,46,76)
PINK2=(80,42,100, 86,50,148, 138,60,126, 172,74,90, 166,68,62, 76,36,66)
AIR=[(t,base(t)) for t in (0,34,62,84)]+[(90,mix(base(90),PINK,.75)),(98,PINK),(120,PINK2),(126,mix(base(126),PINK2,.75)),(132,base(132))]+[(t,base(t)) for t in (148,168,192,215,255)]
# away from the pink moment the three cloud colors are the color of the sky and let all light through
SHOW=[(0,(0,)),(70,(0,)),(84,(.7,)),(89,(1,)),(121,(1,)),(133,(0,)),(255,(0,))]
CLOUDS=[(0,(31,27,22, 30,23,20, 24,18,22)),(82,(31,27,22, 30,23,20, 24,18,22)),(89,(31,24,26, 30,18,24, 24,14,25)),(121,(31,23,26, 30,17,25, 23,13,25)),(133,(26,23,29, 24,20,29, 20,18,28)),(255,(20,23,31)*3)]
def cloud(t): k=lerp(t,SHOW)[0]; return mix(lerp(t,SKYCOL)*3,lerp(t,CLOUDS),k)+[11*k*k]
keys_=[k for k,_ in AIR]; hours=[]; key_at=[keys_.index(max(k for k in keys_ if k<=min(t,254))) for t in range(256)]
for t in range(256): # one row of 16 bytes for every hour
    if t<150: v=lerp(t,SUN); y=v[0]; c,k=emit(v[1:4],v[4]); c2,k2=emit(v[5:8],v[8])
    else: v=lerp(t,MOON); y=v[0]; c,k=emit(v[1:4],v[4]); c2,k2=c,k
    i=key_at[t]; f=min(255,round(256*(t-keys_[i])/(keys_[i+1]-keys_[i]))); row=[round(y)]
    for v in (rgb15(c),): row+=[v&255,v>>8]
    row+=[k<<4]; v=rgb15(c2); row+=[v&255,v>>8,k2<<4,i,f]; q=[round(x) for x in cloud(t)]
    for j in range(3): v=rgb15(q[j*3:j*3+3]); row+=[v&255,v>>8]
    v=rgb15([round(x) for x in lerp(t,SKYCOL)]); hours.append(row+[q[9],v&255,v>>8])
air=[v for _,a in AIR for v in a]
stop=[]
for y in range(2,144,4): # which two places a band of 4 lines lies between, and how far. The lake has the light of the sky above it
    if y<112: yy=max(LINES[0],y if y<80 else 159-y); i=max(j for j in range(4) if LINES[j]<=yy); stop+=[i*3,min(255,round(256*(yy-LINES[i])/(LINES[i+1]-LINES[i])))]
    else: stop+=[12,min(255,round(256*(1-.62*math.exp(-(y-80)/16))))]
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
def geese(up): # five of them in a V, wings up or down, not all at the same time
    a=np.zeros((16,16),int)
    for n,(x,y) in enumerate([(0,7),(4,4),(5,11),(9,1),(11,14)]):
        w=(n%2==0)==up; a[y+(not w),x]=a[y+(not w),x+2]=1; a[y+w,x+1]=1
    return a
SP=[('TRUNK',trunk()),('FOOT',foot()),('FLY',np.hstack([dots(['1']),dots(['11','11'])])),('LEAF',np.hstack([dots(['.11','111','1']),dots(['11','.111'])])),('GEESE',np.hstack([geese(True),geese(False)]))]
spr=b''; defs=''
for n,a in SP: defs+=f'#define T_{n} {len(spr)//16}\n'; spr+=cells(a)
defs+=f'#define T_SUN {len(spr)//16}\n#define SPRITE_BYTES {len(spr)}\n'
assert len(spr)//16+32<=128
def pair(a_,b_): return [v for q in zip(a_,b_) for v in q]
D_=dict(l.split()[1:] for l in defs.strip().split('\n')); tile=lambda n:int(D_['T_'+n])
def entry(x,y,t,a_): return [(y+16)&255,(x+8)&255,t,a_]
def trunk_shape(turned): # sprite lists for stamp(): y, x, tile, attributes
    f=0x20 if turned else 0; o=[]
    for y in range(8): t=tile('TRUNK')+(y%4)*2; o+=entry(0,y*16,t+(8 if turned else 0),1|f)+entry(8,y*16,t+(0 if turned else 8),1|f)
    for i in range(4): o+=entry(i*8-8,128,tile('FOOT')+(6-2*i if turned else 2*i),1|f)
    return o+[0xFF]
geese_shape=[v for w in (0,4) for v in entry(0,0,tile('GEESE')+w,1)+entry(8,0,tile('GEESE')+w+2,1)+[0xFF]]
sun_shape=[v for m_,a_ in ((0,0x80),(0,0x88|6)) for i in range(4) for v in entry(i*8,0,tile('SUN')+i*4,a_)+entry(i*8,16,tile('SUN')+i*4+2,a_)]
sun_shape=sun_shape[:32]+[0xFF]+sun_shape[32:]+[0xFF]
# ---- background
T=order; raw=b''.join(b(t) for t in T); nt=len(T); n0=min(256,nt)
mp=bytearray(); at=bytearray()
for rr in range(18):
    for c in range(32): i=tm[rr,c]; mp.append((i&255)^0x80); at.append(att[rr,c]|(8 if i>255 else 0)|fl[rr,c])
plain_=[i for i,t in enumerate(T) if not t.any()][0]; assert plain_<256; defs+=f'#define T_PLAIN {plain_}\n'
from squeeze import pack
def squeeze(name,d): z=pack(d); print(name,len(d),'->',len(z)); return z
def arr(name,v,ty='uint8_t'): return f"const {ty} {name}[] = {{{','.join(map(str,v))}}};\n"
info=dict(sky=(0,0),leaf1_f=(0,0),leaf2_f=(0,0),haze=(0,4),leaf1_n=(0,1),leaf2_n=(0,0),wood_n=(0,14),grass0=(0,0),grass1=(0,0),grass2=(0,0),path0=(0,0),path1=(0,0),blue=(0,0),c1=(0,0),c2=(0,0),c3=(0,0)); nm_={v:k for k,v in N.items()}
CP=[p for p,x in enumerate(P) if N['c1'] in x]; assert len(CP)==1 and [nm_[i] for i in P[CP[0]][1:]]==['c1','c2','c3']; CP=CP[0]
marks=[info[nm_[i]][0]<<4|info[nm_[i]][1] for p in P for i in p]
assert all((x[0]==N['sky'])==(p<=5) for p,x in enumerate(P))
bgcol=[rgb15(GOLD if nm_[i]=='sky' else L.mats[i][0]) for p in P for i in p]
tables=[]; tdefs='#define TABLES 0xD100 // the tables, unpacked to work memory\n'
def table(name,v): global tables,tdefs; tdefs+=f'#define {name} ((const uint8_t *)0x{0xD100+len(tables):X})\n'; tables+=[int(x) for x in v]
for k,n in enumerate('height color_lo color_hi glow heart_lo heart_hi heart_glow key part c1_lo c1_hi c2_lo c2_hi c3_lo c3_hi thick sky_lo sky_hi'.split()): table('hour_'+n,[row[k] for row in hours[::2]]) # one byte for every second hour
table('air',air); table('stops',stop); table('discs',pair(disc(12),disc(5))+pair(disc(6),[0]*128)); table('shape_trunk',trunk_shape(0)); table('shape_trunk2',trunk_shape(1)); table('shape_geese',geese_shape); table('shape_sun',sun_shape); print('tables end at',hex(0xD100+len(tables)))
src='#pragma bank 1\n#include <stdint.h>\n'+arr('z_tiles0',squeeze('tiles, first half',raw[:n0*16]))+arr('z_tiles1',squeeze('tiles, second half',raw[n0*16:]))+arr('z_att',squeeze('attributes',bytes(at)))+arr('z_tables',squeeze('tables',bytes(tables)))
open('data.c','w').write(src); open('data0.c','w').write('#include <stdint.h>\n'+arr('z_map',squeeze('map',bytes(mp)))+arr('z_sprites',squeeze('sprites',spr))+arr('bg_marks',marks)+arr('bg_colors',bgcol,'uint16_t'))
open('data.h','w').write(defs+tdefs+f'''#define CLOUD_PALETTE {CP}
#define CLOUD_COLORS {CP*8+2} // where the three cloud colors are in palette memory
extern const uint8_t z_tiles0[], z_tiles1[], z_map[], z_att[], z_sprites[], z_tables[], bg_marks[];
extern const uint16_t bg_colors[];
#define CLOUDS_FROM {min(t for t in range(256) if lerp(t,SHOW)[0]>0)}
#define CLOUDS_TO {max(t for t in range(256) if lerp(t,SHOW)[0]>0)}
#define SKY_PALETTES {max(p for p,x in enumerate(P) if x[0]==N['sky'])+1}
''')
sh=np.zeros((64,130),int); xo=0
for n,a in SP: sh[:a.shape[0],xo:xo+a.shape[1]]=a; xo+=a.shape[1]+2
Image.fromarray(np.array([(200,190,210),(40,30,40),(110,80,60),(20,14,20)],np.uint8)[sh]).resize((130*6,64*6),0).save('spr.png')
