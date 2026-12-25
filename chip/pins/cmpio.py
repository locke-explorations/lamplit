# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# pin by pin: configuration bits of our file against the public Gowin-built file for the same board
import sys; sys.path.insert(0,'.')
from io_ import *
R='CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs'; RC='CHROMATIC_FPGA_SGB_OC/esp32t/src/board/evt1_x2/evt1_x2.cst'
def cst(p):
    t=open(p).read(); port=dict(re.findall(r'IO_PORT "([^"]+)" ([^;]+);',t)); d={}
    for n,l in re.findall(r'IO_LOC "([^"]+)" ([^;]+);',t):
        for q in l.split(','): d[q.strip()]=(n,port.get(n,'-'))
    return d
A=cst(RC); B=cst(sys.argv[2]); ta,sa,ha,fa=load(R); tb,sb,hb,fb=load(sys.argv[1])
same=diff=0
for p in sorted(set(A)|set(B)):
    a,da,w=pin(ta,pins[p][0]); b,db_,_=pin(tb,pins[p][0])
    if a==b: same+=1; continue
    diff+=1; print(p,pins[p][0],'ref',A.get(p),'| ours',B.get(p)); 
    x={k:v for k,v in (da or {}).items() if (db_ or {}).get(k)!=v}; y={k:v for k,v in (db_ or {}).items() if (da or {}).get(k)!=v}
    print('    only ref',sorted((a or set())-(b or set())),x); print('    only ours',sorted((b or set())-(a or set())),y)
print('pins same',same,'different',diff)
ba,bb=banks(ta),banks(tb)
for k in sorted(ba):
    print('bank',k,'SAME' if ba[k][0]==bb[k][0] else ('ref only',sorted(ba[k][0]-bb[k][0]),'ours only',sorted(bb[k][0]-ba[k][0])))
print('header'); 
for i,(x,y) in enumerate(zip(ha,hb)): print(i,bytes(x).hex(),bytes(y).hex(),'' if x==y else '<<<')
print('footer',len(fa),len(fb)); 
for i,(x,y) in enumerate(zip(fa,fb)):
    if x!=y: print(i,bytes(x).hex()[:80],bytes(y).hex()[:80],'<<<')
print('slots',{k:len(v) for k,v in sa.items()},{k:len(v) for k,v in sb.items()})
