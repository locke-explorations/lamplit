# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# set the PLL of a placed and routed design to ModRetro's settings: same five output clocks, VCO at 805.3 MHz
import json,sys
j=json.load(open(sys.argv[1])); n=0
for m in j['modules'].values():
    for c in m.get('cells',{}).values():
        if c['type'].startswith('PLLA') or 'A_MDIV_SEL' in c['parameters'] or 'MDIV_SEL' in c['parameters']:
            P=c['parameters']; n+=1
            for k,v in dict(MDIV_SEL=24,ODIV0_SEL=6,ODIV1_SEL=24,ODIV2_SEL=48,ODIV3_SEL=96,ODIV4_SEL=12).items():
                for q in (k,'A_'+k):
                    if q in P: P[q]=format(v,'0%db'%max(8,len(P[q])))
            print({k:v for k,v in P.items() if 'DIV' in k})
print('PLLs changed',n); json.dump(j,open(sys.argv[2],'w'))
