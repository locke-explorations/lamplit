# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# decode the pin serializer (IOLOGIC) settings at every pin, vendor file against ours
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
from io_ import *
a=load('CHROMATIC_FPGA_SGB_OC/release/evt1_x2.fs')[0]; b=load(sys.argv[1])[0]
inv={}
for k,v in attrids.iologic_attrvals.items(): inv.setdefault(v,k)
def dec(tb,loc):
    r,c,i=rc(loc); o={}; f=getattr(db[r,c].bels.get('IOB'+i),'fuse_cell_offset',None)
    if f: r+=f[0]; c+=f[1]
    for r2,c2 in {(r,c)}:
        t=db[r2,c2].ttyp; tab=db.shortval.get(t,{}).get('IOLOGIC'+i)
        if tab is None: return None
        try: d=U.parse_attrvals(tb[r2,c2],db.rev_logicinfo('IOLOGIC'),tab,attrids.iologic_attrids,'IOLOGIC')
        except Exception as e: return 'ERR '+str(e)[:80]
        o.update({k:inv.get(v,v) for k,v in d.items()})
    return o
nm=dict((p,n) for n,p in re.findall(r'IO_LOC\s+"([^"]+)"\s+([A-Z]+\d+)',CST))
for p,(loc,_) in sorted(pins.items(),key=lambda q:q[0]):
    if not loc.startswith('IO') : continue
    x,y=dec(a,loc),dec(b,loc)
    if (x or y) and re.match(sys.argv[2],nm.get(p,'-')): print(p,loc,nm.get(p,'-'),'\n   vendor',x,'\n   ours  ',y)
