# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""../data/opened.npz : how much of the sun's or moon's light gets past the trees of the far shore, for every hour (256) and every place of the shore (64),
0 to 255 = the most at that hour: first for the leaves overhead (lines 0 to 23), then for the grass (112 to 143)"""
from scene import *; from multiprocessing import Pool
def one(h):
    air=air_only(h); o=np.zeros((2,64),np.float32)
    for j in range(64):
        M=light(h,4*j+2)-air[:,None]
        for q,(a,b) in enumerate(((0,24),(112,144))): o[q,j]=M[a:b].max(-1).mean()
    return o
if __name__=='__main__':
    with Pool() as p: o=np.array(p.map(one,range(256),chunksize=8))
    np.savez_compressed('../data/opened.npz',opened=np.round(o/np.maximum(o.max(2,keepdims=True),1e-3)*255).astype(np.uint8))
