# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""far.py : what the fit wants. The far shore (lines 24 to 111) in the live light, for every hour and 66 pictures of 88 x 168 dots each.

Pictures 0 to 63 are the places of the shore: the shore has moved by 4j to 4j + 3 dots, and the picture starts at a whole tile left of the screen.
64 and 65 are the whole shore in the trunk's shadow, from dot 0 and from dot 88 on: only the air's light, no sun.
Writes T.npy (hours x pictures x lines x dots x 3, 750 MB), Z.npy (the same without colors: 1 where the sun's or moon's disc can shine through and the dot
must have color number 0, 2 where the scenery covers it and the number must not be 0), weak.bin, the six hours in which the sun nearly hides, and M.bin, the material
of every dot. All of it goes into work/, 1.1 GB."""
import os,sys; os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)),'work'),exist_ok=True)
from scene import *; import scene; from glitter import glitter; from multiprocessing import Pool
os.chdir('work'); import fit; os.chdir('..'); scene.m=m=fit.f.astype(int)      # the drawing as the lakeside for the live light shows it: at most 4 materials in a tile
WEAK=(82,83,84,128,129,130); far=m[24:112]
def moonpath(t,h,s,w0,c,M):
    """the moon's path on the lake, added to one place of the shore. It fades in from hour 196 to 214, when the moon's mirror picture leaves the lake"""
    top=sun(h)[0]; v=view(h,s,None); y,x=np.mgrid[:144,:160]
    d=((x-79.5)**2+(y-top+.5)**2<=42)&(y<80); free=np.isin(v,see(h))[d].mean() if d.any() else 0      # how much of the moon the trees leave open
    p=np.minimum(255,c[v[80:112]]*M[56:]*255/31); g=glitter(p,top,3,.14*(.1+.9*free)*min(1,(h-196)/18),v[80:112]==N['wood_n']); on=np.abs(g-p).max(-1)>1
    X=np.arange(168)+w0-s; ok=(X>=0)&(X<160); a=t[56:88][:,ok]; b=on[:,X[ok]]; a[b]=np.round(g[:,X[ok]][b]); t[56:88][:,ok]=a
def hour(h,weak=False):
    T=np.zeros((66,88,168,3),np.uint8); Z=np.zeros((66,88,168),np.uint8); c=colors(h)[0]; top=sun(h)[0]
    dark=np.minimum(255,c[far]*air_only(h)[24:112][:,None]*255/31); T[64]=dark[:,:168]; T[65]=dark[:,88:]
    for j in range(64):
        s=4*j+2; w0=j*4//8*8; M=light(h,s,mark=0x40 if weak else None)[24:112]; v=far[:,(w0+np.arange(168))&255]
        T[j]=np.minimum(255,c[v]*M[:,np.clip(np.arange(168)+w0-s,0,159)]*255/31)
        if h>196: moonpath(T[j],h,s,w0,c,M)
        r=13 if h<150 else 7
        if top<80+14:                              # where the disc can be while this picture is on the screen
            y,x=np.mgrid[:88,:168]; y=y+24; dx=np.maximum(np.abs(x+w0-s-79.5)-2,0)
            for cy,lo,hi in ((top,24,80),(2*79+1-top,80,112)): z=(dx**2+(y-cy)**2<=r*r+r)&(y>=lo)&(y<hi); Z[j][z]=np.maximum(Z[j][z],np.where(np.isin(v,see(h))[z],1,2))
    return T,Z
def save(h):
    T,Z=hour(h); np.load('work/T.npy',mmap_mode='r+')[h]=T; np.load('work/Z.npy',mmap_mode='r+')[h]=Z
if __name__=='__main__':
    np.array([far[:,(j*4//8*8+np.arange(168))&255] for j in range(64)]+[far[:,:168],far[:,88:]]).astype(np.uint8).tofile('work/M.bin')
    for name,shape in (('work/T.npy',(256,66,88,168,3)),('work/Z.npy',(256,66,88,168))): np.lib.format.open_memmap(name,'w+',np.uint8,shape).flush()
    with Pool() as p: p.map(save,range(256),4); np.array([x[0] for x in p.starmap(hour,[(h,True) for h in WEAK],1)]).tofile('work/weak.bin')
