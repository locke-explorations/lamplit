# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""sky_light.py : row2_light.npy, the light in lines 16 to 23 for every hour and place, for sky_row.py.
A file of its own, because on a Mac every process of the Pool runs the whole file once more."""
from scene import *; from multiprocessing import Pool
H6=(82,83,84,128,129,130)
def one(q): h,mark=q; return np.stack([light(h,4*j+2,mark=mark)[16:24] for j in range(64)])     # 64 x 8 x 160 x 3
if __name__=='__main__':
    with Pool(4) as p: a=p.map(one,[(h,None) for h in range(256)]+[(h,0x40) for h in H6],4)
    a=np.pad(np.array(a),((0,0),(0,0),(0,0),(8,8),(0,0)),'edge').reshape(262,64,2,4,22,8,3).mean((3,5)); np.save('row2_light.npy',a.astype(np.float32)) # hour, place, half, column, rgb
