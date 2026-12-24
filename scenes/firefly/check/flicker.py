# SPDX-License-Identifier: GPL-3.0-only
"""python3 flicker.py baked/ [groups]: how far apart in brightness the two pictures of each moment are, for people whose screen doesn't mix them.
Brightness is relative luminance, 0 to 1, as in the web's accessibility rules (WCAG 2.3.1 counts a change of 0.1 or more as a flash)"""
import sys,numpy as np
from scipy.ndimage import uniform_filter as box
from multiprocessing import Pool
d=sys.argv[1]; gs=sys.argv[2:] or range(32); Y=np.array([.2126,.7152,.0722],np.float32); T=np.array([(v/255/12.92 if v/255<=.04045 else ((v/255+.055)/1.055)**2.4) for v in range(256)],np.float32)
def one(g):
    a,b=[np.memmap(f'{d}/{g}.{k}.rgb',np.uint8,'r').reshape(-1,144,160,3) for k in 'ab']; o=[]
    for p,q in zip(a,b):
        x=T[p]@Y-T[q]@Y; m=(T[p]@Y+T[q]@Y)/2; r=[(abs(x)>=.1).mean()]
        for s in (4,8,16,32): r.append(abs(box(x,s)).max())
        for s in (8,16,32): r.append((abs(box(x,s))/(2*box(m,s)+.02)).max())
        r.append(abs(x.mean())/(2*m.mean())); o.append(r)
    return g,np.array(o)
if __name__=='__main__':
    with Pool(4) as p: R=p.map(one,gs)
    print('group | dots that change by 0.1 or more, share | largest change of an area of 4, 8, 16, 32 dots square | the same as a share of its brightness, 8, 16, 32 | whole picture')
    for g,o in R: print(g,np.round(o.max(0),4))
    print('all',np.round(np.concatenate([o for _,o in R]).max(0),4))
