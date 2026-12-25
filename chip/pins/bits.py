# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# bit by bit: every routing bit in the file must come from a wire in the netlist, and every wire must have its bits
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
import json,collections
tb=load(sys.argv[1])[0]; M=max(json.load(open(sys.argv[2]))['modules'].values(),key=lambda m:len(m.get('cells',{})))
want=[]
for n,v in M['netnames'].items():
    for p in v['attributes'].get('ROUTING','').split(';')[1::3]:
        if p:
            t,d,s=p.split('/'); x,y=map(int,re.match(r'X(\d+)Y(\d+)',t).groups()); want.append((y,x,d,s,n))
def fuses(T,d,s): return [q for q in ((T.pips.get(d) or {}).get(s),(T.clock_pips.get(d) or {}).get(s)) if q is not None]
need=collections.defaultdict(set); nopip=collections.Counter(); off=[]; spines=set(); switched=always=0; links=collections.Counter()
for y,x,d,s,n in want:
    if d.startswith('SPINE'): spines.add((d,s,n))
    f=fuses(db[y,x],d,s)
    if not f:
        nopip[re.sub(r'\d+','#',d)+'<-'+re.sub(r'\d+','#',s)]+=1
        if d[:2]=='XD' and s=='F'+d[2:]: links[y,x,int(d[2:])]+=1
    elif any(f): switched+=1
    else: always+=1
    for q in f:
        for b in q:
            need[y,x].add(b)
            if not tb[y,x][b[0]][b[1]]: off.append((y,x,d,s,n))
cent=[(r,c) for r in range(db.rows) for c in range(db.cols) if any(k.startswith('SPINE') for k in db[r,c].clock_pips)]
for d,s,n in spines:
    for yx in cent:
        for q in fuses(db[yx],d,s):
            for b in q:
                need[yx].add(b)
                if not tb[yx][b[0]][b[1]]: off.append(yx+(d,s,n))
extra=collections.defaultdict(list); area={}
for yx,t in tb.items():
    T=db[yx]
    if T.ttyp not in area: area[T.ttyp]={b for tab in (T.pips,T.clock_pips) for m in tab.values() for q in m.values() for b in q}
    for b in area[T.ttyp]:
        if t[b[0]][b[1]] and b not in need[yx]: extra[yx].append(b)
print('wires',len(want),'| wires with a bit missing in the file',len(set(off)),sorted(set(off))[:4])
print('with switches in the file',switched,'| listed, but without a switch, so the file cannot show them',always,'| not in the database',sum(nopip.values()))
ff=collections.Counter()
for c in M['cells'].values():
    if c['type'].startswith('DFF'): ff[tuple(map(int,re.match(r'X(\d+)Y(\d+)/DFF(\d)',c['attributes']['NEXTPNR_BEL']).group(2,1,3)))]+=1
print('no pip in the database for',dict(nopip.most_common(8)),'| of these the fixed links from a lookup table to the flip-flop beside it',sum(links.values()),'| one for each flip-flop',links==ff)
print('spines',sorted((d,s,n) for d,s,n in spines if 1)[:40])
print('routing bits nobody asked for:',sum(map(len,extra.values())),'in tiles',[(k,v[:4]) for k,v in sorted(extra.items())[:12]])
