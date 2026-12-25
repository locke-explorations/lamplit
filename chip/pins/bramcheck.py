# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# every memory block: start values asked for in the layout against the ones read back from the file. bramcheck.py file.fs layout.json
import sys,json,re; sys.path.insert(0,'.')
from bram import *
o=blocks(sys.argv[1]); M=max(json.load(open(sys.argv[2]))['modules'].values(),key=lambda m:len(m.get('cells',{})))
cols=sorted({c for r in range(db.rows) for c in range(db.cols) if 'BSRAM' in db[r,c].bels}); rows=sorted({r for r in range(db.rows) for c in range(db.cols) if 'BSRAM' in db[r,c].bels})
def bits(p,x9):
    out=[]
    for i in range(64):
        v=p.get('INIT_RAM_%02X'%i); n=288 if x9 else 256
        b=[ch=='1' for ch in reversed((v or '').rjust(n,'0'))]; b+= [False]*(n-len(b))
        out.append(np.array(b[:n],bool).reshape(16,-1))          # sixteen words
    return np.concatenate(out)
ok=bad=0; used=set(); empty=0; names=[]
for n,c in M['cells'].items():
    p=c['parameters']
    if not any(k.startswith('INIT_RAM') for k in p): continue
    x=9 if 'X9' in str(c['attributes'].get('BSRAM_SUBTYPE','')) or len(p.get('INIT_RAM_00',''))==288 else 8; w=bits(p,x==9); a=c['attributes']['NEXTPNR_BEL']; m=re.match(r'X(\d+)Y(\d+)/',a); key=(int(m[1])//3,rows.index(int(m[2]))); used.add(key)
    data=w[:,[i for i in range(w.shape[1]) if x==8 or i%9!=8]]; data=np.packbits(data.reshape(-1),bitorder='little').tobytes()
    got=o.get(key) or (b'\0'*2048 if not any(data) else None)
    if got is None: bad+=1; names.append((n,a,'no such block')); continue
    if got[:2048]==data: ok+=1; empty+=not any(data)
    else: bad+=1; names.append((n,a,sum(x!=y for x,y in zip(got,data))))
print('memory blocks',ok+bad,'same',ok,'of these empty',empty,'different',bad,names[:6]); print('blocks with values that nobody asked for',[k for k,v in o.items() if any(v) and k not in used])
