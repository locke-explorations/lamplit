# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Same layout, new settings: transplant.py old-netlist.json new-netlist.json layout.json out.json
# Stops unless the two netlists are the same but for cell parameters, then writes those parameters into the finished layout.
import sys,json
O,N,L=[json.load(open(p)) for p in sys.argv[1:4]]
big=lambda j:max(j['modules'].values(),key=lambda m:len(m.get('cells',{})))
o,n,l=big(O),big(N),big(L)
assert o['ports']==n['ports'] and set(o['cells'])==set(n['cells']), 'other ports or cells'
ch={}
for k,c in n['cells'].items():
    d=o['cells'][k]; assert (c['type'],c['connections'],c['port_directions'])==(d['type'],d['connections'],d['port_directions']),('wired differently',k)
    if c['parameters']!=d['parameters']: ch[k]={p:v for p,v in c['parameters'].items() if d['parameters'].get(p)!=v}; assert set(d['parameters'])<=set(c['parameters']),k
for k,p in ch.items():
    c=l['cells'][k]
    for q,v in p.items():
        if q in c['parameters']: assert c['parameters'][q]==o['cells'][k]['parameters'][q],('layout holds another value',k,q)
        c['parameters'][q]=v
json.dump(L,open(sys.argv[4],'w'))
from collections import Counter
print('cells',len(n['cells']),'with new settings',len(ch),Counter((n['cells'][k]['type'],tuple(sorted({q.split('_RAM_')[0] for q in p}))) for k,p in ch.items()))
