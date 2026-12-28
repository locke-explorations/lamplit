# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Mark the flip-flops that provably hold their value whenever the Game Boy core's two clock enables are both 0.
# The enables come from speedcontrol: they are never 1 in two clocks in a row, and they fall on the same falling edge
# on which such a falling-edge flip-flop changes. So a value from a marked falling-edge flip-flop has one and a half
# clocks until a marked rising-edge one can take it. Proof here is constant propagation through the LUTs.
import json,sys,collections
with open(sys.argv[1]) as f: j=json.load(f)
M=[v for v in j['modules'].values() if '1' in str(v['attributes'].get('top',''))][0]; C=M['cells']; N=M['netnames']
val={'0':0,'1':1,'x':None}
for c in C.values():
    if c['type']=='GND': val[c['connections']['G'][0]]=0
    if c['type']=='VCC': val[c['connections']['V'][0]]=1
# The core's own reset is taken as off. It changes together with the enables (gbreset), everything that reads these
# values is in reset with them, and when it ends the values are already there.
for n in ('emu_system_top.VCART_CE','emu_system_top.VCART_CE_2X')+tuple(sys.argv[3:]):
    print(n,N[n]['bits']); assert len(N[n]['bits'])==1; val[N[n]['bits'][0]]=0
use=collections.defaultdict(list); luts={}
for n,c in C.items():
    if c['type'] in('LUT1','LUT2','LUT3','LUT4'):
        k=int(c['type'][3]); ins=[c['connections']['I%d'%i][0] for i in range(k)]; ini=int(c['parameters']['INIT'],2)
        luts[n]=(ins,ini,c['connections']['F'][0])
        for b in ins: use[b].append(n)
def ev(n):
    ins,ini,o=luts[n]; v=[val.get(b) for b in ins]; r=set()
    for a in range(1<<len(ins)):
        if all(x is None or (a>>i&1)==x for i,x in enumerate(v)): r.add(ini>>a&1)
    return r.pop() if len(r)==1 else None
q=list(luts)
while q:
    n=q.pop(); o=luts[n][2]
    if o in val: continue
    r=ev(n)
    if r is not None: val[o]=r; q+=use[o]
cnt=collections.Counter(); names=collections.Counter()
for n,c in C.items():
    if not c['type'].startswith('DFF'): continue
    k=c['connections']; ce=val.get(k['CE'][0]) if 'CE' in k else 1
    rs=[val.get(k[p][0]) for p in('RESET','SET','CLEAR','PRESET') if p in k]
    hold=ce==0 and all(r==0 for r in rs)
    cnt[c['type'],hold, 'reset only' if ce==0 and not hold else '']+=1
    if hold:
        c['attributes']['SLOW_EN']='00000000000000000000000000000001'
    if c['type'].startswith('DFFN'): names[n.split('_DFF')[0][-40:],hold,ce,tuple(rs)]+=1
print(cnt); print([k for k in names.items() if 'qspi' not in k[0][0] and 'multireg' not in k[0][0]])
rn=collections.Counter(k[p][0] for n,c in C.items() if c['type'].startswith('DFF') for k in [c['connections']] if val.get(k.get('CE',[None])[0])==0 for p in('RESET','SET','CLEAR','PRESET') if p in k and val.get(k[p][0]) is None)
for b,m in rn.most_common(8): print(m,'flip-flops held but for reset',[q for q,v in N.items() if v['bits']==[b]][:3])
with open(sys.argv[2],'w') as f: json.dump(j,f)
