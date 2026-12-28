# SPDX-License-Identifier: GPL-3.0-only
"""python3 flicker.py baked/ [groups]: how far apart in brightness the two pictures of each moment are, for people whose screen doesn't mix them.
Brightness is relative luminance, 0 to 1, as in the web's accessibility rules (WCAG 2.3.1 counts a change of 0.1 or more as a flash)"""
import json,pathlib,sys
from multiprocessing import Pool

GROUPS_FILE=pathlib.Path(__file__).resolve().parent.parent/'groups.json'
_TABLES=None

def default_groups(groups_file=GROUPS_FILE):
    with open(groups_file) as f:
        return range(len(json.load(f)))

def _tables():
    global _TABLES
    if _TABLES is None:
        import numpy as np
        Y=np.array([.2126,.7152,.0722],np.float32)
        T=np.array([(v/255/12.92 if v/255<=.04045 else ((v/255+.055)/1.055)**2.4) for v in range(256)],np.float32)
        _TABLES=(Y,T)
    return _TABLES

def one(args):
    import numpy as np
    from scipy.ndimage import uniform_filter as box
    d,g=args; Y,T=_tables()
    a,b=[np.memmap(f'{d}/{g}.{k}.rgb',np.uint8,'r').reshape(-1,144,160,3) for k in 'ab']; o=[]
    for p,q in zip(a,b):
        x=T[p]@Y-T[q]@Y; m=(T[p]@Y+T[q]@Y)/2; r=[(abs(x)>=.1).mean()]
        for s in (4,8,16,32): r.append(abs(box(x,s)).max())
        for s in (8,16,32): r.append((abs(box(x,s))/(2*box(m,s)+.02)).max())
        mm=m.mean(); r.append(0.0 if mm==0 else abs(x.mean())/(2*mm)); o.append(r)
    return g,np.array(o)

if __name__=='__main__':
    import numpy as np
    if len(sys.argv)<2:
        sys.exit('usage: flicker.py baked/ [groups]')
    d=sys.argv[1]; gs=sys.argv[2:] or default_groups()
    with Pool(4) as p: R=p.map(one,[(d,g) for g in gs])
    print('group | dots that change by 0.1 or more, share | largest change of an area of 4, 8, 16, 32 dots square | the same as a share of its brightness, 8, 16, 32 | whole picture')
    for g,o in R: print(g,np.round(o.max(0),4))
    print('all',np.round(np.concatenate([o for _,o in R]).max(0),4))
