# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# read a packed file back and compare its wiring and lookup tables with the netlist it was made from
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
import json,collections,io,contextlib
tb=load(sys.argv[1])[0]; M=max(json.load(open(sys.argv[2]))['modules'].values(),key=lambda m:len(m.get('cells',{})))
want=set()
for n,v in M['netnames'].items():
    r=v['attributes'].get('ROUTING','').split(';')
    for p in r[1::3]:
        if p:
            t,d,s=p.split('/'); x,y=map(int,re.match(r'X(\d+)Y(\d+)',t).groups()); want.add((y,x,d,s))
got=set(); free=set(); err=collections.Counter(); bels={}
for (r,c),t in tb.items():
    if not any(any(q) for q in t): continue
    try:
        with contextlib.redirect_stdout(io.StringIO()): b,p,k=U.parse_tile_(db,r,c,t,tb,noiostd=False)
    except Exception as e: err[type(e).__name__+str(e)[:60]]+=1; continue
    bels[r,c]=b
    for d,s in p.items():
        if db[r,c].pips.get(d,{}).get(s): got.add((r,c,d,s))
        else: free.add((r,c,d,s))
    for d,s in k.items(): got.add((r,c,d,s))
print('wires wanted',len(want),'read back',len(got),'both',len(want&got)); print('decode errors',dict(err.most_common(5)))
miss={q for q in want-got-free if not (q[2].startswith('XD') and q[3].startswith('F'))}; extra=got-want
# the decoder has one name for a set of switches, and the layout sometimes uses another one for the same set. So look at the switches themselves
def fuses(T,d,s): return [q for q in ((T.pips.get(d) or {}).get(s),(T.clock_pips.get(d) or {}).get(s)) if q is not None]
def bits(q): return set().union(*fuses(db[q[0],q[1]],q[2],q[3]))
need=collections.defaultdict(set); cent=[(r,c) for r in range(db.rows) for c in range(db.cols) if any(k.startswith('SPINE') for k in db[r,c].clock_pips)]
for y,x,d,s in want:
    for yx in [(y,x)]+(cent if d.startswith('SPINE') else []): need[yx]|=set().union(*fuses(db[yx],d,s))
names=set(); constant=set(); lost=set()
for q in miss:
    b=bits(q)
    if not b: (constant if fuses(db[q[0],q[1]],q[2],q[3]) and q[3]=='VCC' else lost).add(q)
    elif all(tb[q[0],q[1]][i][j] for i,j in b): names.add(q)
    else: lost.add(q)
strange={q for q in extra if not bits(q) or not bits(q)<=need[q[0],q[1]]}
def kinds(z): return collections.Counter((re.sub(r'\d+','#',d),re.sub(r'\d+','#',s)) for _,_,d,s in z).most_common(12)
print('wanted, not read back under this name',len(miss),kinds(miss)); print('   of these: switches set, the decoder has another name',len(names),'| a constant without a switch',len(constant),'| unexplained',len(lost),sorted(lost)[:4])
print('read back, not wanted under this name',len(extra),kinds(extra)); print('   of these: switches that a wanted wire needs',len(extra)-len(strange),'| unexplained',len(strange),sorted(strange)[:4])
# lookup tables
bad=n=0
for name,c in M['cells'].items():
    if not re.match(r'LUT\d$',c['type']): continue
    m=re.match(r'X(\d+)Y(\d+)/LUT(\d)',c['attributes']['NEXTPNR_BEL']); x,y,z=map(int,m.groups()); k=int(c['type'][3]); ini=int(c['parameters']['INIT'],2); k=max(k,1)
    size=max(1<<k,1); full=sum(((ini>>(i%size))&1)<<i for i in range(16))
    q=bels.get((y,x),{}).get('LUT%d'%z); n+=1
    f=0xffff
    if q: f=0xffff&~sum(1<<b for b in q)
    if f!=full:
        bad+=1
        if bad<4: print(name[-40:],c['type'],hex(full),hex(f),q)
print('lookup tables',n,'different',bad)

# flip-flop kinds
bad=n=0; ex=collections.Counter()
for name,c in M['cells'].items():
    if not c['type'].startswith('DFF'): continue
    m=re.match(r'X(\d+)Y(\d+)/DFF(\d)',c['attributes']['NEXTPNR_BEL']); x,y,z=map(int,m.groups()); n+=1
    q=bels.get((y,x),{}).get('DFF%d'%z) or set(); t=c['type'][:-1] if c['type'].endswith('E') else c['type']
    if t not in q and c['type'] not in q: bad+=1; ex[c['type'],str(sorted(map(str,q)))[:40]]+=1
print('flip-flops',n,'different kind',bad,ex.most_common(6))
if len(sys.argv)>3:
    print('MISS',[q for q in sorted(miss) if 'VCC' not in q[3]][:int(sys.argv[3])]); print('EXTRA',sorted(extra)[:int(sys.argv[3])])
