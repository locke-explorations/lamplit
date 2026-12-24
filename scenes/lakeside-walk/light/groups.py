# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""groups.py : fits the far shore for all 13 groups of hours, one after the other, from the hardest one (the pink sky) outward. Every group is made to look like its
neighbor at the hour they share, so that few dots move when the player changes from one set of tiles to the next. Needs what far.py leaves in work/, and fit.
Writes ../data/far-0.npz to far-12.npz: dots (66 pictures x 88 lines x 168, numbers 0 to 3), palettes (66 x 11 x 21 tiles, 0 to 7), colors (hour x 23 changes x 4 x 4 x 3)."""
import glob,os,subprocess,numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'work'))
BORDERS=[0,24,48,64,80,92,116,127,134,170,196,212,232,255]; MID=5; N=66*88*168; WEAK=(82,83,84,128,129,130)   # found by trying 109 groups and taking the best 13 in a row
#        iterations tries passes nu shadow even border rounds soft wood calm hard halo : what they do is told in fit.cpp
DAY   ='120 16 6 .6 1 2 .3 4 .2 3 .4 .3'.split()
DUSK  ='120 14 6 .6 1 3 .4 4 .1 3 .3 1'.split()
LATE  ='120 14 6 .6 1 3 .4 4 .15 3 .3 .3 2'.split()
NIGHT ='120 14 6 .6 1 3 .4 4 .08 2 .18 .3 2'.split()
def fit(first,last,before,out):
    how=NIGHT if min(first,last)>=196 else LATE if first==170 else DUSK if first==127 else DAY
    print(subprocess.run(['../fit',str(first),str(last),out,before]+how,capture_output=True,text=True,check=True).stdout.strip(),flush=True)
def burst(s): q=6+np.arange(88)[None,:,None]//4; return np.where((q&1)==s,q,q-1)-5
def turned(src,dst):
    """the same group with its hours the other way round, and dst.last: how it looks at the hour that is now its last"""
    d=np.fromfile(src,np.uint8); C=d[N+66*231:].reshape(-1,23,4,4,3)[::-1]; np.concatenate([d[:N+66*231],C.ravel()]).tofile(dst)
    a=d[N:N+66*231].reshape(66,11,21).repeat(8,1).repeat(8,2); C[-1][burst(a>>2),a&3,d[:N].reshape(66,88,168)].tofile(dst+'.last')
b=BORDERS; n=len(b)-1; fit(b[MID],b[MID+1],'-',f'g{MID}')
for i in range(MID+1,n): fit(b[i],b[i+1],f'g{i-1}.last',f'g{i}')
turned(f'g{MID}','down')
for i in range(MID-1,-1,-1): fit(b[i+1],b[i],'down.last' if i==MID-1 else f'r{i+1}.last',f'r{i}'); turned(f'r{i}',f'g{i}')
WHERE='../../data/'
for i in range(n):
    d=np.fromfile(f'g{i}',np.uint8)
    np.savez_compressed(f'{WHERE}far-{i}.npz',hours=np.array([b[i],b[i+1]]),dots=d[:N].reshape(66,88,168),palettes=d[N:N+66*231].reshape(66,11,21),colors=d[N+66*231:].reshape(-1,23,4,4,3))
np.savez_compressed(WHERE+'far-hidden.npz',hours=np.array(WEAK),colors=np.array([np.fromfile(glob.glob(f'[gr]*.hidden{h}')[0],np.uint8).reshape(23,4,4,3) for h in WEAK]))
