# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# yosys turns falling-edge flip-flops with enable into rising-edge ones behind an inverter in the logic.
# The chip has real falling-edge flip-flops, so put them back and drop the inverter from the clock.
import json,sys
j=json.load(open(sys.argv[1])); M=[v for v in j['modules'].values() if '1' in str(v['attributes'].get('top',''))][0]; C=M['cells']
inv={c['connections']['F'][0]:c['connections']['I0'][0] for c in C.values() if c['type']=='LUT1' and int(c['parameters']['INIT'],2)==1}
n=0
for c in C.values():
    if c['type'] in ('DFFRE','DFFSE','DFFCE','DFFPE','DFFR','DFFS','DFF','DFFE') and c['connections']['CLK'][0] in inv:
        c['type']='DFFN'+c['type'][3:]; c['connections']['CLK']=[inv[c['connections']['CLK'][0]]]; n+=1
print('falling-edge flip-flops restored',n)
used={b for c in C.values() for p,bs in c['connections'].items() if c['port_directions'][p]=='input' for b in bs}
for k in [k for k,c in C.items() if c['type']=='LUT1' and c['connections']['F'][0] not in used]: print('dropped',k); del C[k]
json.dump(j,open(sys.argv[2],'w'))
