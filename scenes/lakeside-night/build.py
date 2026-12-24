# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the picture, the sprites and the evening's light into tables for a 16 KB game."""
import math,re
from fit import *
def rgb15(c): return int(c[0])|int(c[1])<<5|int(c[2])<<10
def lerp(t,keys):
    ts=[k[0] for k in keys]; return [float(np.interp(t,ts,[k[1][j] for k in keys])) for j in range(len(keys[0][1]))]
def emit(c,g):
    """color and glow for a light of color c with strength 2^(g/2), g not whole"""
    k=math.ceil(g-1e-9); s=2**((g-k)/4.4); return [max(0,min(31,round(v*s))) for v in c],k
# ---- the night: 256 hours, 16 for every bar of the music, 7 pictures each. The moon comes up, on the music's first drop (hour 64) the sun, after a short golden day it is dusk,
# and on the second drop (hour 192) the meteor hits the lake.
GOLD=(26,22,27); BLUE=(20,23,31)
SKYCOL=[(0,BLUE),(62,BLUE),(64,(24,22,30)),(92,(25,22,29)),(106,GOLD),(126,GOLD),(144,BLUE),(255,BLUE)]
# height, color and glow of the sun, and of its small heart, which draws the sharp rays
SUN=[(62,(82,31,11,6,10, 31,12,7,11)),(64,(70,31,11,6,10, 31,12,7,11)),(70,(66,31,12,7,10, 31,13,8,11.2)),(78,(62,31,12,8,10.2, 31,15,10,11.4)),(92,(57,31,14,9,10, 31,17,11,11)),(100,(53,31,15,7,8.8, 31,15,6,8.8)),(108,(49,31,18,8,7.2, 31,18,8,7.2)),(114,(47,31,22,11,5.6, 31,22,11,5.6)),(122,(50,31,20,9,6.6, 31,20,9,6.6)),(128,(55,31,17,7,7.6, 31,17,7,7.6)),(136,(65,31,13,5,9, 31,13,5,9)),(142,(76,31,11,4,10, 31,11,4,10)),(149,(97,31,8,4,10, 31,8,4,10)),(150,(97,31,8,4,10, 31,8,4,10))]
MOON=[(0,(92,18,18,31,2)),(4,(80,18,18,31,2.4)),(10,(64,17,19,31,3)),(18,(48,16,20,31,3.4)),(28,(34,14,20,31,3.6)),(40,(26,14,20,31,3.6)),(46,(24,14,20,31,3.4)),(52,(23,16,21,31,1.6)),(56,(22,*BLUE,0)),(61,(22,*BLUE,0))]
BASE=[(34,(70,62,120, 186,114,92, 86,72,82)),(62,(42,36,82, 152,82,62, 48,38,50)),(84,(30,24,66, 138,64,50, 34,25,43)),(124,(9,46,140, 132,54,44, 24,18,40)),(148,(7,36,114, 112,44,46, 17,14,38)),(168,(6,23,76, 74,32,48, 12,12,36)),(192,(5,17,56, 30,21,50, 9,12,35)),(215,(4,15,48, 11,16,50, 9,12,36)),(255,(4,14,46, 10,15,48, 9,12,35))] # from day to night
LINES=[10,24,44,62,80]; SHARE=[.43,.12,.223,.472,1] # the light of the air at five heights and at your feet. The leaves overhead keep some of the horizon's warm light
def base(t): v=lerp(t,BASE); return [v[i]+(v[3+i]-v[i])*k for k in SHARE for i in range(3)]+v[6:]
def mix(a,b_,f): return [x+(y-x)*f for x,y in zip(a,b_)]
PINK=(92,50,110, 104,62,158, 152,72,138, 186,88,104, 178,78,74, 92,46,76)
PINK2=(80,42,100, 86,50,148, 138,60,126, 172,74,90, 166,68,62, 76,36,66)
DAWN=(3,9,32, 5,9,34, 44,16,36, 112,40,34, 34,14,20, 9,9,22) # it is still dark, but the horizon begins to glow
AIR=[(0,base(255)),(46,base(230)),(62,DAWN),(63,DAWN),(64,PINK2),(72,PINK),(90,PINK),(98,mix(base(84),PINK,.45)),(106,base(66)),(114,base(50)),(124,base(66)),(134,base(84)),(142,base(124)),(148,base(148)),(164,base(200)),(172,base(230)),(255,base(255))]
# away from the pink moment the three cloud colors are the color of the sky and let all light through
SHOW=[(0,(0,)),(63,(0,)),(64,(.45,)),(68,(1,)),(92,(1,)),(106,(0,)),(255,(0,))]
CLOUDS=[(0,(20,23,31)*3),(63,(31,23,26, 30,17,25, 23,13,25)),(76,(31,23,26, 30,17,25, 23,13,25)),(92,(31,24,26, 30,18,24, 24,14,25)),(100,(31,27,22, 30,23,20, 24,18,22)),(255,(31,27,22, 30,23,20, 24,18,22))]
def cloud(t): k=lerp(t,SHOW)[0]; return mix(lerp(t,SKYCOL)*3,lerp(t,CLOUDS),k)+[11*k*k]
keys_=[k for k,_ in AIR]; hours=[]; key_at=[keys_.index(max(k for k in keys_ if k<=min(t,254))) for t in range(256)]
for t in range(256): # one row of 16 bytes for every hour
    if t>150: y=97; c,k,c2,k2=(0,0,0),0,(0,0,0),0
    elif t>61: v=lerp(t,SUN); y=v[0]; c,k=emit(v[1:4],v[4]); c2,k2=emit(v[5:8],v[8])
    else: v=lerp(t,MOON); y=v[0]; c,k=emit(v[1:4],v[4]) if v[4]>.5 else (v[1:4],0); c2,k2=c,k
    i=key_at[t]; f=min(255,round(256*(t-keys_[i])/(keys_[i+1]-keys_[i]))); row=[round(y)]
    for v in (rgb15(c),): row+=[v&255,v>>8]
    row+=[k<<4]; v=rgb15(c2); row+=[v&255,v>>8,k2<<4,i,f]; q=[round(x) for x in cloud(t)]
    for j in range(3): v=rgb15(q[j*3:j*3+3]); row+=[v&255,v>>8]
    v=rgb15([round(x) for x in lerp(t,SKYCOL)]); hours.append(row+[q[9],v&255,v>>8])
air=[v for _,a in AIR for v in a]
WARM=len(air); air+=[120,64,96, 150,78,96, 230,120,84, 250,130,70, 190,96,56, 170,86,48] # and in the light of the meteor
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
rounds=[round(8*max(0,R*R+R*.1-(k+.5)**2)**.5) for R in (5,6,9,9.5,9.8,10.1,11,11.5,12,0) for k in range(13)] # half as wide as a disc, row by row from the middle, in eighths of a dot
right=[255 if v==0 or v>127 else 255>>v if v<8 else 0 for v in range(256)] # the dots right of an edge
def dots(rows): a=np.zeros((16,8),int); [a.__setitem__((y,x),int(v)) for y,s in enumerate(rows) for x,v in enumerate(s) if v!='.']; return a
import meteor
SP=[('TRUNK',trunk()),('FOOT',foot()),('FLY',np.hstack([dots(['1']),dots(['11','11'])])),('LEAF',np.hstack([dots(['.11','111','1']),dots(['11','.111'])])),('FIRE',np.hstack([np.vstack(c[k*2:k*2+2]) for c in meteor.tail() for k in range(len(c)//2)])),('SPARK',np.hstack([dots(['22','22']),dots(['3'])])),('FLAME',np.hstack([dots(['']*8+['..3','..33','.323','.3223','32123','32123','.323']),dots(['']*7+['...3','','..33','..323','.3223','.32123','.32123','..323'])])),
 ('SPLASH',np.hstack([dots(['']*8+['1..1...1','','.1..1.1','.1.11.1','..1111','..1111','.111111','.111111']),dots(['','...1','1.....1','','..1','.....1','1......1','','..1..1','','.1....1','...1','','..1.1','.1...1','1..1...1'])])),('DASH',np.hstack([dots(['22222222']),dots(['3333.333'])])),('FLARE',dots(['','...1','...1','...1','...1','..111','.21112','11111111','.21112','..111','...1','...1','...1','...1']))]
spr=b''; defs=''
for n,a in SP: defs+=f'#define T_{n} {len(spr)//16}\n'; spr+=cells(a)
defs+='#define T_SUN 112\n'; assert len(spr)//16<=112
def pair(a_,b_): return [v for q in zip(a_,b_) for v in q]
D_=dict(l.split()[1:] for l in defs.strip().split('\n')); tile=lambda n:int(D_['T_'+n])
def entry(x,y,t,a_): return [(y+16)&255,(x+8)&255,t,a_]
def trunk_shape(): # sprite lists for stamp(): y, x, tile, attributes
    o=[]
    for y in range(8): t=tile('TRUNK')+(y%4)*2; o+=entry(0,y*16,t,1)+entry(8,y*16,t+8,1)
    for i in range(4): o+=entry(i*8-8,128,tile('FOOT')+2*i,1)
    return o+[0xFF]
sun_shape=[v for m_,a_ in ((0,0x80),(0,0x88|6)) for i in (0,3,1,2) for v in entry(i*8,0,tile('SUN')+i*4,a_)+entry(i*8,16,tile('SUN')+i*4+2,a_)]
sun_shape=sun_shape[:32]+[0xFF]+sun_shape[32:]+[0xFF]
# ---- background
T=order; raw=b''.join(b(t) for t in T); nt=len(T); n0=min(256,nt); assert 128<nt-n0<=151
mp=bytearray(); at=bytearray()
for rr in range(18):
    for c in range(32): i=tm[rr,c]; mp.append(i^0x80 if i<256 else i&255); at.append((16 if 12<=c<=14 and (7<=rr<=9 or 10<=rr<=12) else 0)|att[rr,c]|(8 if i>255 else 0)|fl[rr,c])
plain_=[i for i,t in enumerate(T) if not t.any()][0]; assert plain_<256; defs+=f'#define T_PLAIN {plain_}\n'
from squeeze import pack,pack_pixels,model,dots_of
def squeeze(name,d): z=pack(d); print(name,len(d),'->',len(z)); return z
def arr(name,v,ty='uint8_t'): return f"const {ty} {name}[] = {{{','.join(map(str,v))}}};\n"
info=dict(sky=(0,0),leaf1_f=(0,0),leaf2_f=(0,0),haze=(0,4),leaf1_n=(0,1),leaf2_n=(0,0),wood_n=(0,14),grass0=(0,0),grass1=(0,0),grass2=(0,0),path0=(0,0),path1=(0,0),blue=(0,0),c1=(0,0),c2=(0,0),c3=(0,0)); nm_={v:k for k,v in N.items()}
CP=[p for p,x in enumerate(P) if N['c1'] in x]; assert len(CP)==1 and [nm_[i] for i in P[CP[0]][1:]]==['c1','c2','c3']; CP=CP[0]
marks=[info[nm_[i]][0]<<4|info[nm_[i]][1] for p in P for i in p]
assert all((x[0]==N['sky'])==(p<=5) for p,x in enumerate(P))
bgcol=[rgb15(GOLD if nm_[i]=='sky' else L.mats[i][0]) for p in P for i in p]
tables=[]; tdefs='#define TABLES 0xCF00 // the tables, unpacked to work memory\n'
def table(name,v): global tables,tdefs; tdefs+=f'#define {name} ((const uint8_t *)0x{0xD000+len(tables):X})\n'; tables+=[int(x) for x in v]
for k,n in enumerate('height color_lo color_hi glow heart_lo heart_hi heart_glow key part c1_lo c1_hi c2_lo c2_hi c3_lo c3_hi thick sky_lo sky_hi'.split()): table('hour_'+n,[row[k] for row in hours[::2]]) # one byte for every second hour. light_the_hour() counts on the clouds' order: three colors, then how much light they stop
table('shape_trunk',trunk_shape()); table('shape_trunk2',[0]*81); table('air',air); table('stops',stop); table('rounds',rounds); table('shape_sun',sun_shape)
first=marks+[0]*32
for (p,i),v in {(9,1):14,(9,2):14,(9,3):14,(12,1):15,(13,3):6,(15,2):4<<4,(15,3):4<<4}.items(): first[p*4+i]=v # sprites: the near trunk, the comet's white, falling leaves, the comet in the water
table('marks',marks+[0]*32+first+[0,0,0,3]) # what every color does with light, the way light_set() wants it
OBJ=[0,0,(19,10,6),0, 0,(5,3,4),(12,8,6),0, 0,(24,31,8),0,0, 0,(31,28,8),0,0, 0,(31,31,29),(31,24,8),(31,11,2), 0,(22,9,3),(31,17,4),(6,4,5), 0,0,(15,8,7),0, 0,(24,29,31),(30,20,9),(28,11,3)] # the 8 sprite palettes
table('colors',[v for c in bgcol+[rgb15(c) if c else 0 for c in OBJ] for v in (c&255,c>>8)]); 
# ---- all tiles, sprites first. In bank 1 there is room for more of them before and behind the rest of the background
s0=len(spr)//16; rest=nt-n0-128; rest+=rest&1; first=[]; behind=[]; rock=[]
for p in meteor.pictures(): # the meteor: as many pictures as fit before the sun's tiles, the others behind the background
    l,at0=(first,0) if len(first)+len(p)<=112 else (behind,128+rest); rock.append(at0+len(l)); l+=p
assert max(rock)<256 and 128+rest+len(behind)<=256
bg=dots_of(raw); none=np.zeros((1,8,8),int); pad=[none]*(rest-(nt-n0-128)); dots=np.concatenate([dots_of(spr),bg[:n0+0],np.array(first),bg[n0:]]+pad+[np.array(behind)]); share=model(dots)
places=[0,s0,0x80, 0,0,0x88, 1,len(first),0x80, 1,128,0x90, 1,rest+len(behind),0x88, 255]; pixels=pack_pixels([(dots,share)]); print('tiles',len(dots)*16,'->',len(pixels))
print("tables",hex(len(tables))); assert len(tables)<=0xD00; tables+=[0]*(0xD00-len(tables))+share+[0]; table('rock',rock+[meteor.shape(s)[0] for s in meteor.SIZES]); print('tables end at',hex(0xD000+len(tables)))
assert tdefs.count('shape_trunk ((const uint8_t *)0xD900)')==1 # finish_tables() in fast.s counts on these places
h0,h1=0,18*128; steps=right+tables[:h0+1]+[(tables[i]-tables[i-1])&255 for i in range(h0+1,h1)]+tables[h1:] # the hours as steps from one to the next, that packs better
src='#pragma bank 1\n#include <stdint.h>\n'+arr('z_pixels',pixels)+arr('places',places)+arr('z_att',squeeze('attributes',bytes(at)))+arr('z_tables',squeeze('tables, hours as steps',bytes(steps)))
# ---- the music's notes: music.s keeps them as plain bytes, here they are packed, and song.s is the rest of it
song=[]; notes=[]; name=None; blob=bytearray(); where={}
for l in open('music.s').read().split('\n'):
    m=re.match(r'(p\d+)::',l)
    if m: name=m[1]; notes.append([name,[]]); continue
    if name and re.match(r'\s+\.db\s',l): notes[-1][1]+=[int(v,0)&255 for v in l.split(';')[0].split('.db')[1].split(',')]; continue
    if l.strip(): name=None
    if l.startswith('_m_order::'): song.append('\t.area _CODE_1')
    if l.startswith('_m_inst::'): song.append('\t.area _CODE')
    song.append(l)
for n,v in notes:
    where[n]=0xC140+len(blob); blob+=bytes(v)
assert len(blob)<=0xC800-0xC140
open('song.s','w').write('\n'.join([f'{n} = 0x{a:X}' for n,a in where.items()]+song)+'\n')
src+=arr('z_notes',squeeze('notes',blob)); tdefs+='#define NOTES 0xC140\nextern const uint8_t z_notes[];\n'
open('data.c','w').write(src); open('data0.c','w').write('#include <stdint.h>\n'+arr('z_map',squeeze('map as steps',bytes([mp[0]]+[(b-a)&255 for a,b in zip(mp,mp[1:])]))))
open('data.h','w').write(defs+tdefs+f'''#define CLOUD_PALETTE {CP}
#define WARM {WARM} // and in the light of the meteor
#define WHITE ((const uint8_t *)0xCF80) // the air in the flash: this part of the edges' table is all 255
#define BLACK (marks + 32) // and before the console's light has come up: the sprites' first marks are all 0
#define CLOUD_COLORS {CP*8+2} // where the three cloud colors are in palette memory
extern const uint8_t z_pixels[], places[], z_map[], z_att[], z_tables[];
#define CLOUDS_FROM {min(t for t in range(256) if lerp(t,SHOW)[0]>0)}
#define CLOUDS_TO {max(t for t in range(256) if lerp(t,SHOW)[0]>0)}
#define SKY_PALETTES {max(p for p,x in enumerate(P) if x[0]==N['sky'])+1}
''')
sh=np.zeros((64,300),int); xo=0
for n,a in SP: sh[:a.shape[0],xo:xo+a.shape[1]]=a; xo+=a.shape[1]+2
Image.fromarray(np.array([(200,190,210),(40,30,40),(110,80,60),(20,14,20)],np.uint8)[sh]).resize((300*6,64*6),0).save('spr.png')
