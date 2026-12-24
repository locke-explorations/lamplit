# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
import numpy as np
r=np.random.default_rng(3); f=open('frames.bin','wb')
for k in range(14):
    pal=r.integers(0,32768,64).astype(np.uint16)
    tag=np.zeros((144,160),np.uint8)
    if k%3==2: tag=r.integers(0,128,(144,160)).astype(np.uint8)
    else:
        for y in range(18):
            for x in range(20):
                t=r.integers(0,4,(8,8)); tag[y*8:y*8+8,x*8:x*8+8]=t|(r.integers(0,8)<<2)|(r.integers(0,2)<<6)
        for i in range(30):
            y,x=r.integers(0,136),r.integers(0,152); tag[y:y+8,x:x+8]=32|r.integers(0,4)|(r.integers(0,8)<<2)|(r.integers(0,2)<<6)
    m=np.where(r.random(128)<.25,0x0f,np.where(r.random(128)<.4,r.integers(0,256,128),r.integers(0,6,128))).astype(np.uint8)
    amb=r.integers(0,[256,60,20][k%3],3); ctl=[3,1,3,3][k%4]
    if k==5: m[:]=0; amb[:]=255
    f.write(pal[tag&63].tobytes()+tag.tobytes()+m.tobytes()+bytes(list(amb)+[ctl]))
f.close()
