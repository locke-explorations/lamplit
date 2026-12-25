# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
import re
def cst(p):
    t='\n'.join(l for l in open(p).read().splitlines() if not l.strip().startswith('//')); port=dict(re.findall(r'IO_PORT "([^"]+)" ([^;]+);',t)); d={}
    for n,l in re.findall(r'IO_LOC "([^"]+)" ([^;]+);',t):
        for q in l.split(','): d[q.strip()]=(n,port.get(n,'-'))
    return d
N=cst('MODRETRO_CHROMATIC_FPGA/esp32t/src/board/evt1_x2/evt1_x2.cst'); O=cst('CHROMATIC_FPGA_SGB_OC/esp32t/src/board/evt1_x2/evt1_x2.cst'); U=cst('../layout/chromatic.cst')
print(len(N),len(O),len(U))
for p in sorted(set(N)|set(O)|set(U)):
    n,o,u=N.get(p),O.get(p),U.get(p)
    f=lambda z: re.sub(r'\W','',z[0]).lower() if z else None
    if n!=o or not u or not n: print(p,'| v18.14',n,'| older',o,'| ours',u)
