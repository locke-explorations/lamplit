# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# ports.py netlist.json top.v : what drives each pin, and does every two-way pin really let go?
# The direction comes from the source, because yosys silently turns a two-way port into an output when it loses the "let go".
import json,sys,re
want={m[1]:m[0] for m in re.findall(r'^\s*(input|output|inout)\s+(?:wire|reg)?\s*(?:\[[^]]*\])?\s*(\w+)\s*,?\s*$',open(sys.argv[2]).read().split(');')[0],re.M)}
d=json.load(open(sys.argv[1])); m=max(d['modules'].values(),key=lambda m:len(m.get('cells',{})))
drv={}; use={}
for n,c in m['cells'].items():
    for p,bs in c['connections'].items():
        for b in bs:
            if c['port_directions'].get(p)=='output': drv[b]=(c['type'],p,n)
            use.setdefault(b,[]).append((c['type'],p,n,c))
const={'GND','VCC'}; bad=0; rows={}
for port,v in m['ports'].items():
    w=want[port]
    if w!=v['direction']: print('direction changed',port,w,'->',v['direction'])
    for i,b in enumerate(v['bits']):
        if b in('0','1','x','z'): rows.setdefault((w,'constant '+b),[]).append(f'{port}[{i}]'); continue
        bufs=[u for u in use.get(b,[]) if u[0].endswith(('BUF','BUF_ADC')) or 'BUF' in u[0]]
        kind='+'.join(sorted({u[0] for u in bufs})) or 'nothing'
        for u in bufs:
            if 'OEN' in u[3]['connections']:
                o=u[3]['connections']['OEN'][0]; k=drv.get(o,(o,))[0]
                kind+=' release: '+('CONSTANT '+str(k) if k in const or o in('0','1','x') else 'by logic')
        if w=='inout' and ('OBUF' in kind.split('+') or 'CONSTANT' in kind): bad+=1; kind+='  <-- TWO-WAY PIN THAT ALWAYS DRIVES'
        rows.setdefault((w,kind),[]).append(f'{port}[{i}]' if len(v['bits'])>1 else port)
for k,v in sorted(rows.items()): print(k,len(v),' '.join(v)[:420])
print('two-way pins that always drive:',bad)
sys.exit(bad>0)
