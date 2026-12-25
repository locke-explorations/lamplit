# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# settings a block leaves out: Gowin's own default against the one the packer falls back to. defaults.py layout.json
import sys,json,re
S='YOSYS_SHARE/yosys/gowin/cells_xtra_gw5a.v'
src=open(S).read()+open(S.replace('cells_xtra_gw5a','cells_sim')).read()
gow={}
for m in re.finditer(r'\nmodule (\w+)\b(.*?)\nendmodule',src,re.S):
    gow.setdefault(m[1],{}).update({k:v.strip().strip('"') for k,v in re.findall(r'parameter\s+(?:\[[^\]]*\]\s*)?(\w+)\s*=\s*([^;,\n]+)',m[2])})
sys.path.insert(0,'APYCULA')
pk=open('APYCULA/apycula/gowin_pack.py').read()
tab={}
for n in('multalu27x18_defaults','multaddalu12x12_defaults'):
    b=pk[pk.index('self.%s = ['%n):]; b=b[:b.index(']')]
    tab[n]=dict((k,v.strip("'")) for k,v in re.findall(r"\('(\w+)', ('?\w+'?)\)",b))
def norm(v):
    m=re.match(r"\d+'([bh])([0-9a-fA-F_]+)$",v)
    return str(int(m[2].replace('_',''),2 if m[1]=='b' else 16)) if m else v
g=gow['MULTALU27X18']
print('MULTALU27X18: packer and Gowin defaults that differ:',[(k,'packer '+v,'Gowin '+norm(g[k])) for k,v in tab['multalu27x18_defaults'].items() if k in g and norm(g[k])!=v])
print('in the packer only:',[k for k in tab['multalu27x18_defaults'] if k not in g],' in Gowin only:',[(k,g[k]) for k in g if k not in tab['multalu27x18_defaults']])
M=json.load(open(sys.argv[1]))['modules']; M=max(M.values(),key=lambda m:len(m.get('cells',{})))
from collections import defaultdict
o=defaultdict(int)
for n,c in M['cells'].items():
    t=c['type']; p=c['parameters']; d=gow.get(t) or gow.get({'DPX9':'DPX9B'}.get(t,t))
    if t.startswith(('LUT','DFF','$','ALU','IBUF','OBUF','IOBUF','GND','VCC','GOWIN')) or not d: continue
    miss=tuple((k,norm(v)) for k,v in d.items() if k not in p and not k.startswith('INIT_RAM'))
    o[t,miss]+=1
for (t,m),n in o.items():
    if t.startswith('MULT'): m=[q for q in m if q[1] not in('BYPASS','CE0','RESET0','FALSE','0')]
    print(t,n,'left out:',str(m)[:900])
