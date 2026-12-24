# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Puts the code and 460 pictures into one 4 MB cartridge file. build.py fitted.bin out.gbc places.meta"""
import numpy as np,sys,subprocess,os,re,hashlib,shutil
here=os.path.dirname(os.path.abspath(__file__)); fn,out,places=map(os.path.abspath,sys.argv[1:4]); os.chdir(here)
NV,NB=460,73; rec=23040+360+NB*32+69120; FIRST_VIEW=26; FIRST_ATTR=8; START=48; TITLE=1; RISE=4; RISE_STEPS=12 # bank 1: the title's tiles, 2 and 3: its colors, 4 and 5: the first pictures in 12 steps out of the dark
P=eval(re.search(r'P\[\]\[2\]=(\{\{.*?\}\});',open('year.h').read()).group(1).replace('{','(').replace('}',')').replace('f',''))
def season(i): return float(np.interp(i,[p[0] for p in P],[p[1] for p in P]))%1
parts=NV//4; S=[season(i*4+2) for i in range(parts)]
def curve(s,keys): k=[(a-1,b) for a,b in keys]+list(keys)+[(a+1,b) for a,b in keys]; return np.array([np.interp(s,[a for a,_ in k],[b[j] for _,b in k]) for j in range(3)])
LIGHT=[(.0,(1,.86,.84)),(.1,(1,1,1)),(.42,(1,.97,.9)),(.50,(1,.80,.74)),(.58,(.95,.62,.68)),(.64,(.62,.50,.72)),(.70,(.60,.64,.90)),(.90,(.60,.66,.92)),(.95,(.72,.62,.80))]
def kind(s): return 1 if s<.17 or s>.99 else 2 if .46<s<.69 else 3 if .74<s<.90 else 0
FALL={1:((31,17,23),(31,23,28),(31,29,31)),2:((22,8,3),(30,14,4),(31,22,7)),3:((20,24,30),(26,29,31),(31,31,31)),0:((24,26,30),)*3}
w=lambda c:[(v:=int(c[0])|int(c[1])<<5|int(c[2])<<10)&255,v>>8]; q=lambda c,l:[max(0,min(31,round(x*y))) for x,y in zip(c,l)]
sc=[]; last=2
for s in S:
    k=kind(s) or last; last=k; l=curve(s,LIGHT)
    for c in FALL[k]: sc+=w(q(c,l))
    for c in FALL[k]: sc+=w(q(c,l*.78))
    for c in ((13,13,17),(18,18,22),(23,23,26)): sc+=w(q(c,l))
    for c in ((13,20,5),(24,29,8),(31,31,20)): sc+=w(c)
    for c in ((6,5,9),(12,9,13),(20,16,18)): sc+=w(q(c,(1,1,1)))
def tile(t):
    b=[]
    for r in t.split('/'): r=(r+'........')[:8]; v=[0 if c in '. ' else int(c) for c in r]; b+=[sum((x&1)<<(7-i) for i,x in enumerate(v)),sum((x>>1)<<(7-i) for i,x in enumerate(v))]
    return b
T=['......../......../..32..../..2321../...221../....1.../......../........','......../......../......../..1232../...2321./....11../......../........', # petals
 '....1.../...31.../..3221../.32221../..221.../..1...../.1....../........','......../.11...../.1321.../..23221./...2221./.....11./.......1/........', # leaves
 '......../......../..232.../.23332../..333.../...2..../......../........','......../......../...23.../..3333../..2332../......../......../........', # snow
 '......../......../......../...32.../...21.../......../......../........','........',
 '......../......../...11.../..1221../..1221../...11.../......../........','......../...11.../..1221../.122221./.122321./..1221../...11.../........','..1.11../.122221./.1.2211./122.2.21/.12122../..1.212./...11.../........','.1..1.../...1..1./.1.2.1../..1..21./.1..1.../...1..1./....1.../........', # smoke
 '......../......../...1..../..131.../...1..../......../......../........','......../......../..121.../..232.../..121.../......../......../........', # fireflies
 '......../......../1......./.11.111./...111.1/......../......../........','......../......../.1....../1.11.1../..1.1111/......../......../........','......../......../......../....1.../.11111../1...1111/......../........','......../......../......../......1./...1111./.1111.11/......../........'] # geese
def deep(t): # leave room for rows that are too short
    r=t.split('/'); return '/'.join((r+['']*8)[:8])
tiles=[x for t in T for x in tile(deep(t))]; tiles+=[0]*(384-len(tiles))
NOTE={n:i for i,n in enumerate(['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'])}
def nn(s): return NOTE[s[:-1]]+12*(int(s[-1])-2)+1 # C2 is 1
pitch=[0]+[max(0,round(2048-131072/(65.406*2**(i/12)))) for i in range(72)]
MEL='F#5 3 E5 1 D5 4 E5 3 D5 1 A4 4 B4 2 D5 2 F#5 3 A5 1 G5 4 F#5 2 E5 2 F#5 3 E5 1 D5 2 A5 2 A5 3 F#5 1 C#5 4 B4 2 D5 2 G5 2 F#5 2 E5 6 - 2 B5 3 C#6 1 D6 4 C#6 3 B5 1 A5 4 B5 3 A5 1 G5 2 F#5 2 F#5 2 A5 2 D5 4 G5 3 F#5 1 E5 2 G5 2 F#5 3 E5 1 D5 4 B4 2 D5 2 E5 2 G5 2 E5 4 C#5 2 - 2'.split()
mel=[]
for a,b in zip(MEL[::2],MEL[1::2]): mel+=[0 if a=='-' else nn(a),int(b)]
assert sum(mel[1::2])==128; mel+=[255,0]
CH={'D':'D3 F#3 A3 D4 F#4','A':'A2 C#3 E3 A3 C#4','Bm':'B2 D3 F#3 B3 D4','G':'G2 B2 D3 G3 B3','F#m':'F#2 A2 C#3 F#3 A3','Em':'E3 G3 B3 E4 G4','D/':'F#2 A2 D3 F#3 A3'}
chords=[nn(x) for c in 'D A Bm G D F#m G A Bm F#m G D Em D/ G A'.split() for x in CH[c].split()]
meta=np.fromfile(places,np.uint8)
arr=lambda t,n,a:f'const {t} {n}[{len(a)}]={{{",".join(str(int(x)) for x in a)}}};\n'
D=[('uint8_t','meta',meta),('uint8_t','sprite_colors',sc),('uint8_t','kind_of',[kind(s) for s in S]),('uint8_t','smoke_of',[s>.55 or s<.03 for s in S]),('uint8_t','fly_of',[.59<s<.685 for s in S]),('uint8_t','geese_of',[.50<s<.515 for s in S]),('uint8_t','sprite_tiles',tiles),('uint16_t','pitch',pitch),('uint8_t','melody',mel),('uint8_t','chords',chords)]
open('cart/data.c','w').write('#include <stdint.h>\n'+''.join(arr(*d) for d in D)); open('cart/data.h','w').write(f'#include <stdint.h>\n#define VIEWS {NV}\n#define FIRST_BANK {FIRST_VIEW}\n#define FIRST_ATTR {FIRST_ATTR}\n#define START {START}\n#define RISE_BANK {RISE}\n#define RISE_IN_BANK 6\n#define RISE_END {RISE_STEPS}\n'+''.join(f'extern const {t} {n}[];\n' for t,n,_ in D))
G=os.environ['GBDK']+'/bin/lcc'
for n in ('title.c','title.h','title.s'): shutil.copy('../title/'+n,'cart')
open('cart/title_at.h','w').write(subprocess.run([sys.executable,'../title/title.py','at','island',str(TITLE),'0x4000',str(TITLE+1),'0x4000',str(TITLE+2),'0x4000'],stdout=subprocess.PIPE,text=True,check=True).stdout)
subprocess.run([G,'-Wm-yC','-Wm-yt0x1B','-Wm-yn"TURNING ISLE"','-Wl-j','-Wl-m','-Wf--max-allocs-per-node20000','-o','code.gbc','main.c','title.c','title.s','sound.c','data.c'],cwd='cart',check=True)
code=open('cart/code.gbc','rb').read(); print('code and tables',len(code[:0x4000].rstrip(b'\xff').rstrip(b'\0')),'of 16384; in bank 1 and up',sum(b not in(0,255) for b in code[0x4000:]))
rom=np.zeros(0x400000,np.uint8); rom[:0x4000]=np.frombuffer(code[:0x4000],np.uint8); d=np.memmap(fn,np.uint8,'r').reshape(-1,rec); assert len(d)==NV
for v in range(NV):
    r=np.array(d[v,:23400+NB*32]); I=r[:23040].reshape(18,8,20,8).transpose(0,2,1,3).reshape(360,8,8); lo=np.packbits(I&1,axis=2)[...,0]; hi=np.packbits(I>>1,axis=2)[...,0]
    b=(FIRST_VIEW+v//2)*0x4000+(v&1)*0x2000; rom[b:b+5760]=np.stack([lo,hi],2).reshape(-1); rom[b+0x1680:b+0x1680+NB*32]=r[23400:]
    A=r[23040:23400].reshape(18,20); n=np.arange(360).reshape(18,20); half=v&1; bk=np.where(n<128,0,np.where(n<256,1,half)); a=np.zeros((18,32),np.uint8); a[:,:20]=A|bk<<3; a[:,20]=a[:,19]|0x20
    b=(FIRST_ATTR+v//28)*0x4000+v%28*576; rom[b:b+576]=a.reshape(-1)
# the title, and the light that comes up after it: 12 pictures, 4 refreshes each, red first and blue last, with the colors of their sprites behind them
rom[TITLE*0x4000:TITLE*0x4000+6120]=np.fromfile('../title/baked/island.tiles',np.uint8); looks=np.fromfile('../title/baked/island.looks',np.uint8); rom[(TITLE+1)*0x4000:(TITLE+1)*0x4000+7*2336]=looks[:7*2336]; rom[(TITLE+2)*0x4000:(TITLE+2)*0x4000+4*2336]=looks[7*2336:]
for i in range(RISE_STEPS):
    v=START+i; c=np.frombuffer(np.concatenate([np.array(d[v,23400:23400+NB*32]),np.array(sc[(v>>2)*30:(v>>2)*30+30],np.uint8)]).tobytes(),'<u2').astype(int)
    c=(np.stack([c&31,c>>5&31,c>>10&31],-1)*((i+1)/(RISE_STEPS+1))**np.array([.8,1,1.25])).round().astype(int); b=(RISE+i//6)*0x4000+i%6*0xA00+0x80
    rom[b:b+2366]=np.frombuffer((c[:,0]|c[:,1]<<5|c[:,2]<<10).astype('<u2').tobytes(),np.uint8)
rom[0x148]=7; rom[0x14D]=0; c=0
for i in range(0x134,0x14D): c=(c-int(rom[i])-1)&255
rom[0x14D]=c; rom[0x14E:0x150]=0; g=int(rom.sum(dtype=np.uint64))&0xFFFF; rom[0x14E]=g>>8; rom[0x14F]=g&255; rom.tofile(out); print(os.path.basename(out),hashlib.sha256(rom.tobytes()).hexdigest()[:8])
