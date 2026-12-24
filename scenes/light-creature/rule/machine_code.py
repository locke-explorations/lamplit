# SPDX-License-Identifier: GPL-3.0-only
# Writes the creature's machine code: one step of the rule, worked out live on the Game Boy. Three pieces, each for its own bank of work
# memory at D000, because the program's 16 KB in the cartridge are switched away all the time by the picture's interrupt.
#   rows, cols: how much light is in the three squares around every second cell (running sums and tables, no multiplying)
#   between:    the same for the cells in between, by halving     grow: every cell grows or fades by a table, and is drawn as dots
#   follow:     where the creature's middle is                    walls, place: the soft walls, the 16 sprites
# Work memory: C200 sums U, C300 the rows between, C400 and C500 row sums by weight, C600 the lake, C620 middle and place, C700 dots of 16 tiles,
# C800 the 32 x 32 cells (6 bits of light, and 2 bits that say with which color it is drawn), CC80 one row's sum, CD00 which blocks of cells
# are awake, CD80 and CE00 which columns and rows show anything
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from asm import Asm
from rule import tables
U,VO,K1,K3,TB,AP,PB,FL=0xC2,0xC3,0xC4,0xC5,0xC7,0xC8,0xCC,0xCD   # pages
P0=0x80 # row sums at CC80
H=dict(y=0xC0,vb=0xC1,vp=0xC2,fl=0xC3,tl=0xC4,al=0xC5,ah=0xC6,rv=0xC7,m=0xC8,tick=0xCC,cnt=0xCD)
T1,T3,GP,CP=0xDE,0xDF,0xDE,0xDF
VIS=0xCE # 32 bytes: does this row show anything
def poll(a):
    a.ldhr(H['tick']); a.alu('or','a'); a.call('service','nz')
def head(a,entry='go'):
    a.jp(entry); a.L('service'); a.jp(0)  # address filled in at the start by the program
def rows(a):
    a.ldi('a',0); 
    a.L('row'); a.ldhw(H['y']); a.swap('a'); a.ld('e','a')      # y = 0..15, e = y*16
    a.rrca(); a.ld('l','a')                                      # flags of dot row 2y: 8 bytes a row
    a.ldi('h',FL); a.lda('hl+'); a.alu('or','m'); a.inc('l'); a.alu('or','m'); a.inc('l'); a.alu('or','m'); a.jr('full','nz')
    a.ldi('d',K1); a.ld('c','e'); a.ldi('a',0); a.ldi('l',0)     # nothing here
    a.ld('l','e'); a.ldi('h',K1)
    for _ in range(16): a.sta('hl+')
    a.ld('l','c'); a.ldi('h',K3)
    for _ in range(16): a.sta('hl+')
    a.jp('next')
    a.L('full'); a.push('de')
    a.ldhr(H['y']); a.ld('l','a'); a.ldi('h',0)
    # dot row 2y is at C800 + 64y
    a.rrca(); a.rrca(); a.ld('l','a'); a.alui('and',0x3F); a.alui('add',AP); a.ld('h','a'); a.ld('a','l'); a.alui('and',0xC0); a.ld('l','a')
    a.ldw('de',PB<<8|P0); a.alu('xor','a'); a.sta('de'); a.ld('b','a'); a.inc('e')
    for i in range(16):
        a.lda('hl+'); a.inc('l'); a.alui('and',63); a.alu('add','b'); a.ld('b','a'); a.sta('de')
        a.inc('e')
    a.ldw('hl',PB<<8|P0+1)
    for i in range(6): a.lda('hl+'); a.alu('add','b'); a.sta('de'); a.inc('e')
    a.pop('de'); a.ldi('b',T1); a.ldi('d',K1); a.ldi('h',PB)
    def one(x,w):
        a.ldi('l',P0+x+w+1); a.ld('a','m'); a.ldi('l',P0+x-w); a.alu('sub','m'); a.ld('c','a'); a.lda('bc'); a.sta('de')
    for x in range(16):
        q=x if x>=3 else x+16
        if x&1: one(q,3); a.dec('b'); a.dec('d'); one(q,1)
        else: one(q,1); a.inc('b'); a.inc('d'); one(q,3)
        a.inc('e')
    a.L('next'); poll(a); a.ldhr(H['y']); a.inc('a'); a.alui('cp',16); a.jp('row','c')
def cols(a,xs,off):
    for x in xs:
        if x%2==0: poll(a)
        a.ldi('d',U); a.ldi('h',K1); a.ldi('a',off)
        for y in(15,0,1): a.ldi('l',(y&15)*16+x); a.alu('add','m')
        a.inc('h')
        for y in range(-3,4): a.ldi('l',(y&15)*16+x); a.alu('add','m')
        a.ldi('e',x); a.sta('de'); at=3
        for y in range(1,16):
            for k in((3,1) if at==3 else (1,3)):
                if k!=at: a.inc('h') if k==3 else a.dec('h'); at=k
                w=k; a.ldi('l',((y+w)&15)*16+x); a.alu('add','m'); a.ldi('l',((y-w-1)&15)*16+x); a.alu('sub','m')
            a.ldi('e',y*16+x); a.sta('de')
def between(a):
    a.ldw('hl',U<<8); a.ldw('bc',U<<8|16); a.ldw('de',VO<<8)
    a.L('vo')
    for x in range(16):
        a.lda('bc'); a.inc('c'); a.alu('add','m'); a.inc('l'); a.rra(); a.sta('de'); a.inc('e')
    a.ld('a','l'); a.alui('and',0x30); a.jr('vo','nz'); a.push('de'); poll(a); a.pop('de')
    a.L('vo2'); a.ldi('h',U); a.ld('a','e'); a.ld('l','a'); a.alui('add',16); a.ld('c','a'); a.ldi('b',U); a.ldi('d',VO); a.alu('xor','a'); a.alu('or','e'); a.jp('vo','nz')
def grow(a):
    a.alu('xor','a')
    for i in range(4): a.ldhw(H['m']+i)
    a.ldhw(H['y'])
    a.L('row'); 
    a.ld('b','a'); a.rrca(); a.ld('c','a'); a.alui('and',0x0F); a.swap('a'); a.ldhw(H['vb'])           # (y>>1)*16
    a.ld('a','b'); a.alui('and',1); a.alui('add',U); a.ldhw(H['vp'])
    a.ld('a','b'); a.rlca(); a.rlca(); a.ldhw(H['fl'])
    a.alui('and',0x60); a.ld('c','a'); a.rlca(); a.alui('and',0xC0); a.ld('d','a'); a.ld('a','b'); a.alui('and',7); a.rlca(); a.alu('or','d'); a.ldhw(H['tl'])  # (y>>3)*64+(y&7)*2
    a.ld('a','b'); a.swap('a'); a.rlca(); a.ld('c','a'); a.alui('and',0xE0); a.ldhw(H['al']); a.ld('a','c'); a.alui('and',3); a.alui('add',AP); a.ldhw(H['ah'])
    a.alu('xor','a'); a.ldhw(H['rv'])
    for s in range(4):
        n=str(s)
        a.ldhr(H['vp']); a.ld('h','a'); a.ldhr(H['vb'])
        if s: a.alui('add',4*s)
        a.ld('l','a'); a.ldhr(H['fl'])
        if s: a.alui('add',s)
        a.ld('e','a'); a.ldi('d',FL); a.lda('de'); a.alu('or','a'); a.jr('act'+n,'nz')
        a.lda('hl+'); a.alu('or','m'); a.inc('l'); a.alu('or','m'); a.inc('l'); a.alu('or','m')
        if s<3: a.inc('l'); a.alu('or','m')
        else: a.ld('b','a'); a.ld('a','l'); a.alui('sub',15); a.ld('l','a'); a.ld('a','b'); a.alu('or','m'); 
        a.alu('add','a'); a.jp('skip'+n,'nc')
        a.ldhr(H['vb'])
        if s: a.alui('add',4*s)
        a.ld('l','a')
        a.L('act'+n); a.ld('e','l'); a.ld('d','h'); a.ldhr(H['ah']); a.ld('h','a'); a.ldhr(H['al'])
        if s: a.alui('add',8*s)
        a.ld('l','a'); a.ldi('b',GP)
        for q in range(4):
            a.lda('de'); a.ld('c','a')
            a.lda('bc'); a.alu('add','m'); a.ld('c','a'); a.inc('b'); a.lda('bc'); a.sta('hl+')
            a.lda('de'); a.ld('c','a')
            if s==3 and q==3: a.ld('a','e'); a.alui('sub',15); a.ld('e','a')
            else: a.inc('e')
            a.lda('de'); a.alu('add','c'); a.rra(); a.ld('c','a'); a.dec('b'); a.lda('bc'); a.alu('add','m'); a.ld('c','a'); a.inc('b'); a.lda('bc')
            if q<3: a.sta('hl+'); a.dec('b')
            else: a.ld('m','a')
        a.ld('a','l'); a.alui('sub',7); a.ld('l','a')
        for q in range(8):
            a.lda('hl+') if q<7 else a.ld('a','m'); a.alu('add','a'); a.rl('c'); a.alu('add','a'); a.rl('b')
        a.ldhr(H['tl'])
        if s: a.alui('add',16*s)
        a.ld('e','a'); a.ldi('d',TB); a.ld('a','b'); a.sta('de'); a.inc('e'); a.ld('a','c'); a.sta('de'); a.alu('or','b'); a.jr('some'+n,'nz')
        a.ld('a','m')
        for q in range(7): a.dec('l'); a.alu('or','m')
        a.jr('flag'+n)
        a.L('some'+n); a.ld('b','a'); a.ldhr(H['m']+s); a.alu('or','b'); a.ldhw(H['m']+s); a.ldhw(H['rv'])
        a.L('flag'+n); a.ld('b','a'); a.ldhr(H['fl'])
        if s: a.alui('add',s)
        a.ld('l','a'); a.ldi('h',FL); a.ld('m','b')
        a.L('skip'+n)
    a.ldhr(H['y']); a.ld('l','a'); a.ldi('h',VIS); a.ldhr(H['rv']); a.ld('m','a')
    poll(a)
    a.ldhr(H['y']); a.inc('a'); a.ldhw(H['y']); a.alui('cp',32); a.jp('row','c')
XV=0xCD80 # 32 bytes: does this column show anything
ST=dict(cx=0xC620,cy=0xC621,wx=0xC622,wy=0xC623,room=0xC624)   # room: how near the four soft walls are is worked out by the program: C624..C627 left, right, top, bottom distance (255: far)
def follow(a):
    a.ldw('hl',XV)
    for i in range(4):
        a.ldhr(H['m']+i); a.ld('b','a')
        for k in range(8): a.b(0xCB,0x20|0); a.b(0x9F); a.sta('hl+')      # sla b / sbc a,a / ld (hl+),a
    for ax,(page,base) in enumerate(((0xCD,0x80),(0xCE,0x00))):
        n=str(ax); a.ldaa(ST['cx']+ax); a.alui('or',base); a.ld('l','a'); a.ldi('h',page); a.ld('e','a'); a.ldi('d',0)
        for sg in(1,-1):
            a.ld('l','e'); a.ldi('b',13); a.L('f%s%d'%(n,sg))
            if sg>0: a.inc('l'); a.b(0xCB,0x80|5<<3|5)                       # res 5,l
            else: a.ld('a','l'); a.alui('add',31); a.alui('and',0xDF); a.ld('l','a')
            a.ld('a','m'); a.alui('sub',1); a.ld('a','d')
            if sg>0: a.alui('sbc',0xFF)
            else: a.b(0x3F); a.alui('sbc',0)                                # ccf: nothing there -> no change
            a.ld('d','a'); a.dec('b'); a.jr('f%s%d'%(n,sg),'nz')
        a.ld('a','d'); a.alui('add',126); a.ld('b','a')                       # d+126: >=128 means 2 or more to the right
        a.alui('cp',128); a.jr('m'+n,'c'); a.ld('a','d'); a.alui('add',128); a.alui('cp',128); a.jr('m'+n,'c')
        a.ldaa(ST['cx']+ax); a.inc('a'); a.alui('and',31); a.staa(ST['cx']+ax); a.ldaa(ST['wx']+ax); a.inc('a'); a.staa(ST['wx']+ax); a.jr('e'+n)
        a.L('m'+n); a.ld('a','d'); a.alu('add','a'); a.jr('e'+n,'nc'); a.ld('a','d'); a.alui('cp',255); a.jr('e'+n,'z')
        a.ldaa(ST['cx']+ax); a.dec('a'); a.alui('and',31); a.staa(ST['cx']+ax); a.ldaa(ST['wx']+ax); a.dec('a'); a.staa(ST['wx']+ax)
        a.L('e'+n)
def groups(a):
    # HRAM D0..D3: does this group of 8 rows show anything; D4: how many rows do
    a.ldw('hl',VIS<<8); a.ldi('c',0xD0); a.ldi('e',0)
    a.L('g'); a.alu('xor','a'); a.ld('d','a')
    for i in range(8):
        a.lda('hl+'); a.alu('or','d'); a.ld('d','a')
    a.b(0xE2); a.inc('c'); a.ld('a','l'); a.alui('cp',32); a.jr('g','nz')      # ldh (c),a
    a.ldw('hl',VIS<<8); a.ldi('b',32); a.ldw('de',0)
    a.L('g2'); a.lda('hl+'); a.alui('cp',1); a.ld('a','e'); a.b(0x3F); a.alui('adc',0); a.ld('e','a'); a.dec('b'); a.jr('g2','nz')
    a.ld('a','e'); a.ldhw(0xD4)
def place(a):
    # 16 sprites at C000: a tile of cells each, where it lies next to the middle. Empty ones stay out of the line's four
    a.ldw('hl',0xC000)
    for tx in range(4):  # x of the four columns in C628..C62B, 0 when empty
        a.ldhr(H['m']+tx); a.alu('or','a'); a.jr('px%d'%tx,'z'); a.ldaa(ST['cx']); a.ld('b','a'); a.ldi('a',tx*8+19); a.alu('sub','b'); a.alui('and',31); a.ld('b','a'); a.ldaa(ST['wx']); a.alu('add','b'); a.alui('sub',11); a.L('px%d'%tx); a.staa(0xC628+tx)
    for ty in range(4):
        n='py%d'%ty; a.ldhr(0xD0+ty); a.alu('or','a'); a.jr(n,'z'); a.ldaa(ST['cy']); a.ld('b','a'); a.ldi('a',ty*8+19); a.alu('sub','b'); a.alui('and',31); a.ld('b','a'); a.ldaa(ST['wy']); a.alu('add','b'); a.alui('sub',3); a.L(n); a.ld('b','a')
        a.ldi('d',4 if ty<2 else 12)
        for tx in range(4):
            t=ty*4+tx; a.ldaa(0xC628+tx); a.ld('e','a'); a.alu('or','a'); a.jr(n+str(tx),'z'); a.ld('a','b'); a.L(n+str(tx)); a.sta('hl+'); a.ld('a','e'); a.sta('hl+'); a.ldi('a',120+(t&7)); a.sta('hl+'); a.ld('a','d'); a.sta('hl+')
def walls(a,rx,ry):
    # how far each wall is from the middle, or 255. Cells near it lose a little on every step
    for k in range(4):
        ax=k>>1; side=k&1; n=str(k); ramp=ry if ax else rx
        a.ldaa(ST['room']+k); a.alui('cp',17); a.jp('w'+n,'nc'); a.ld('b','a'); a.ldaa(ST['cx']+ax)
        a.alu('add' if side else 'sub','b'); a.alui('and',31); a.ld('e','a')
        for i,r in enumerate(ramp):
            if ax==0: a.ld('l','e'); a.ldi('h',AP); a.push('de'); a.ldw('de',32)
            else: a.ld('a','e'); a.rrca(); a.rrca(); a.rrca(); a.ld('l','a'); a.alui('and',3); a.alui('add',AP); a.ld('h','a'); a.ld('a','l'); a.alui('and',0xE0); a.ld('l','a')
            a.ldi('b',CP); a.ldi('d' if ax else 'c',32)
            if ax==0:
                # 32 rows: hl += 32
                a.ldi('a',32); q='x%s_%d'%(n,i); a.L(q); a.ldhw(H['cnt']); a.ld('a','m'); a.alu('or','a'); a.jr(q+'z','z'); a.alui('sub',r); a.ld('c','a'); a.lda('bc'); a.ld('m','a'); a.L(q+'z'); a.addhl('de'); a.ldhr(H['cnt']); a.dec('a'); a.jr(q,'nz'); a.pop('de')
            else:
                q='x%s_%d'%(n,i); a.L(q); a.ld('a','m'); a.alu('or','a'); a.jr(q+'z','z'); a.alui('sub',r); a.ld('c','a'); a.lda('bc'); a.ld('m','a'); a.L(q+'z'); a.inc('l'); a.dec('d'); a.jr(q,'nz')
            a.ld('a','e'); a.alui('add',1 if side else 31); a.alui('and',31); a.ld('e','a')
        a.L('w'+n)
def pieces(off,rx,ry):
    r=[]
    a=Asm(0xD000); head(a); a.L('go'); rows(a); cols(a,range(8),off); a.ret(); r.append(a)
    a=Asm(0xD000); head(a); a.L('go'); cols(a,range(8,16),off); between(a); a.ret(); r.append(a)
    a=Asm(0xD000); head(a); a.L('go'); grow(a); follow(a); groups(a); a.ret(); a.L('place'); place(a); a.ret(); a.L('walls'); walls(a,rx,ry); a.ret(); r.append(a)
    return r
CODE = [0, 3, 2, 1]  # color numbers for the four brightnesses
def level(v): return 0 if v < 6 else 1 if v < 22 else 2 if v < 42 else 3
def enc(v): return v | CODE[level(v)] << 6
def clamp():  # cell + growth -> the new cell. One table does it all: stop at 0 and 63, and find the new color
    t = np.zeros(256, np.uint8); seen = {}
    for v in range(64):
        for g in range(-11, 12):
            n = min(63, max(0, v + g)); k = (enc(v) + g) & 255; assert seen.get(k, n) == n; seen[k] = n; t[k] = enc(n)
    return t
def code(sp):
    """the three pieces of 4 KB with their tables, and where `walls` and `place` begin"""
    t, G, off = tables(sp); out = []; at = {}
    for i, a in enumerate(pieces(off, sp['walls'], (1,))):
        c = a.done(); assert len(c) <= 0xE00; b = bytearray(4096); b[:len(c)] = c; at.update({k: a.lab[k] for k in ('walls', 'place') if k in a.lab})
        if i == 0: b[0xE00:0xF00] = bytes(int(v) & 255 for v in t[0]); b[0xF00:] = bytes(int(v) & 255 for v in t[1])
        if i == 2: b[0xE00:0xF00] = bytes(int(v) & 255 for v in G); b[0xF00:] = bytes(clamp())
        out.append(bytes(b))
    return b''.join(out), at
