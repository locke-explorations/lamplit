# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# read the memory contents back out of a file: bram.py file.fs -> {(column,row): 2304 bytes data, parity}
import sys; sys.path.insert(0,'APYCULA')
from apycula import chipdb
import numpy as np
db=chipdb.load_chipdb('APYCULA/apycula/GW5A-25A.msgpack.xz'); R=len(db.simplio_rows)
rl=db.rev_logicinfo('BSRAM_INIT'); W=72*R
A=np.arange(0x4000); word=A>>4; k=A&15; bn=np.where(k<8,k,k+1)  # data bit -> position in the 18-bit word
ll=np.array([[rl[b*4+h][0]-1 for h in range(4)] for b in range(18)])
bit=ll[bn,A>>12]; quad=np.array([0,0x80,0x40,0xc0])[(A>>4)&3]; row=quad+((A>>6)&0x3f)
def blocks(fn):
    L=[l.strip() for l in open(fn)]; L=[l for l in L if l and l[0] in '01']; o={}; col=0; i=0; ncol=0
    while i<len(L):
        if L[i].startswith('0111000000000000') and i+1<len(L) and L[i+1].startswith('0100111010000000'):
            start=int(L[i][24:32],2)-1; cnt=int(L[i+1][16:24],2)|int(L[i+1][24:32],2)<<8
            d=np.array([[c=='1' for c in l[:W]] for l in L[i+2:i+2+256*cnt]],bool)
            for c in range(cnt):
                m=d[256*c:256*c+256,::-1]                # line bit j is y=W-1-j
                for r in range(R):
                    loc=m[:,72*r:72*r+72][:,::-1]        # [map row][bit]
                    b=loc[row,bit]; o[start+c,r]=np.packbits(b.reshape(-1,8),axis=1,bitorder='little').ravel().tobytes()
            i+=2+256*cnt
        else: i+=1
    return o
if __name__=='__main__':
    import glob
    for fn in sys.argv[1:]:
        o=blocks(fn); print(fn[-16:],'blocks',len(o),'not empty',sum(any(v) for v in o.values()),{k:sum(1 for q in v if q) for k,v in sorted(o.items()) if any(v)})
        for name in ('CHROMATIC_FPGA_SGB_OC/esp32t/src/rtl/EMU/CORE/BootROMs/cgb_boot.mif.vmem','CHROMATIC_FPGA_SGB_OC/esp32t/src/rtl/EMU/CORE/BootROMs/cgb_boot.mif.vmem.og'):
            v=[int(x,16) for x in open(name).read().split() if not x.startswith(('@','/'))]
            for lab,seq in (('16-bit words' if max(v)>255 else 'bytes', b''.join(x.to_bytes(2,'little') for x in v) if max(v)>255 else bytes(v)),):
                for off in (0,0x40,0x100,0x200,0x300):
                    key=seq[off:off+24]
                    if len(set(key))<8: continue
                    for kk,b in o.items():
                        p=b.find(key)
                        if p>=0:
                            n=0
                            while p-off>=0 and n<min(2048,len(seq)) and p-off+n<2048 and b[p-off+n]==seq[n]: n+=1
                            print('   ',name[-20:],lab,'found in block',kk,'at',p,'same bytes in a row',n); break
