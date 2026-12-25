# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""What the program needs to know: places, friends, stars, notes and the sprites. python3 pack.py writes program/places.h and program/sprites.bin. Called by all.sh"""
import os,sys,numpy as np
here=os.path.dirname(os.path.abspath(__file__)); os.chdir(here); sys.path.insert(0,here+'/light')
from light import *
FLIP=[0,0,0,0,0,1,0,0]                       # upside down: then no line of the screen has more than two friends
ROUTE=[4,0,1,5,7,6,3,2]                      # the order when it flies by itself
arr=lambda n,v,t='uint8_t':f'static const {t} {n}[{len(v)}] = {{{", ".join(str(int(i)) for i in v)}}};\n'
def cells(*pictures): # 8 x 16 dots each
    o=b''
    for p in pictures:
        for r in [r.ljust(8,'.') for r in p]+['........']*(16-len(p)): v=[0 if c=='.' else int(c) for c in r]; o+=bytes([sum(1<<7-i for i in range(8) if v[i]&1),sum(1<<7-i for i in range(8) if v[i]&2)])
    return o
sprites=cells(['...22','..2332','..2332','...22'],['','...33','...33'],['','...33','...1'],['','...2'],['','...1'],['.11','111','1'],['11','.111'],
  ['','','...22','..2332','..2332','...22'],['...22','','.2.33.2','.2.33.2','','','...22'],['...11','','','1..33..1','1..33..1','','','...11'],['','','','...33','...33'])
open('program/sprites.bin','wb').write(sprites.ljust(384,b'\0'))
# stars where the sky is open, so that friends and stars together are never more than two on a line
sky=Scene().sky; rng=np.random.default_rng(3); span=lambda y,f:(y-13,y+3) if f else (y-1,y+15); lines=np.zeros(200,int); best=None
for (x,y),f in zip(FRIENDS,FLIP): a,b=span(y,f); lines[a+20:b+20]+=1
assert lines.max()<=2; free=[(x,y) for y in range(12,60) for x in range(16,156) if sky[max(0,y-2):y+3,x-2:x+3].all()]
for turn in range(4000):
    row=lines.copy(); stars=[]; far=99
    for k in range(5):
        for t in range(40):
            x,y=free[rng.integers(len(free))]; f=int(rng.integers(2)); a,b=span(y,f); d=min(((x-p[0])**2+(y-p[1])**2)**.5 for p in stars+FRIENDS)
            if a<-15 or row[a+20:b+20].max()>1 or d<14: continue
            stars.append((x,y,f)); row[a+20:b+20]+=1; far=min(far,d); break
        else: break
    if best is None or (len(stars),far)>best[0]: best=((len(stars),far),stars)
stars=best[1]
# five notes an octave, from A2 on, and four bass notes: A, F, C, G
pitch=lambda half,k:int(round(2048-k/(440*2**(half/12)))); scale=[pitch(o+k,131072) for o in range(-24,37,12) for k in (0,3,5,7,10)]; bass=[pitch(k,65536) for k in (-24,-28,-21,-26)]
START=(24,120); dawn=NX*NY+56        # where the firefly is after the title. The light comes up there in seven steps, build.js makes them out of the finished colors
open('program/places.h','w').write(f'''// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// written by pack.py
#define LOOKS_BANK {1+len(GROUPS)}
#define LOOKS_BANKS {(dawn+7+6)//7}
#define TITLE_AT {1+len(GROUPS)+2*((dawn+7+6)//7)}
#define PLACES 25
#define PLACE_MOMENTS {NX*NY}
#define DAWN {dawn}
#define START_MOMENT {(START[0]+3-X0)//STEP+(START[1]+3-Y0)//STEP*NX}
#define START_X {START[0]}
#define START_Y {START[1]}
#define X0 {X0}
#define Y0 {Y0}
#define HOME_X {HOME[0]}
#define HOME_Y {HOME[1]}
#define STARS {len(stars)}
'''+arr('SIXTH',[v//STEP for v in range(160)])+arr('split_x',BX)+arr('split_y',BY)+arr('friends',[v for (x,y),k in zip(FRIENDS,FLIP) for v in (x,y|k<<7)])+arr('stars',[v for x,y,k in stars for v in (x,y|k<<7)])+arr('route',ROUTE)+arr('SCALE',scale,'uint16_t')+arr('BASSES',bass,'uint16_t'))
print(len(stars),'stars',stars)
