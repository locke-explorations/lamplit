# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# every line's CRC and the frame of the file, checked with the same formula on the vendor file and on ours
import sys; sys.path.insert(0,'APYCULA')
from apycula import bslib
for f in sys.argv[1:]:
    calc=bslib.make_crc16_arc(); L=[bytes(int(l[i:i+8],2) for i in range(0,len(l),8)) for l in (x.strip() for x in open(f)) if l and l[0] in '01' and len(l)%8==0]
    k=next(i for i,b in enumerate(L) if b[:2]==b'\xa5\xc3'); h=next(i for i,b in enumerate(L) if b[0]&0x7f==0x3b)
    crc=bytearray()
    for b in L[k+1:h+1]:
        if b[0]!=0xd2: crc.extend(b)
    n=int.from_bytes(L[h][2:4],'big'); bad=0
    for b in L[h+1:h+1+n]:
        crc.extend(b[:-8]); c=calc(crc); bad+= b[-8:-6]!=bytes((c&255,c>>8)) or b[-6:]!=b'\xff'*6; crc=bytearray(b'\xff'*6)
    slots=[b for b in L[h+1+n:] if b[0]==0x6a]
    print(f.split('/')[-1],'data lines',n,'bytes each',{len(b) for b in L[h+1:h+1+n]},'wrong CRC',bad,'| lines after',len(L)-h-1-n,[ (b[:4].hex(),len(b)) for b in L[h+1+n:h+9+n]])
