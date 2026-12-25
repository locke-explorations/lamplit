# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
import sys; sys.path.insert(0,'APYCULA')
from apycula import chipdb, attrids, gowin_unpack as U
from apycula.bslib import read_bitstream
import re,pickle
db=chipdb.load_chipdb('APYCULA/apycula/GW5A-25A.msgpack.xz')
U._device='GW5A-25A'
CST=open('../layout/chromatic.cst').read()
pins=db.pinout['GW5A-25A']['UBGA256C']
vals={}
for k,v in attrids.iob_attrvals.items(): vals.setdefault(v,k)
banktab={}
for t in db.longval:
    if 'BANK' in db.longval[t]:
        for k,v in db.longval[t]['BANK'].items(): banktab.setdefault(t,{}).setdefault(k[0],{})[k[1:]]=v
def rc(loc):
    m=re.match(r'IO([TBLR])(\d+)([AB])',loc); s,n,i=m[1],int(m[2]),m[3]
    return {'T':(0,n-1),'B':(db.rows-1,n-1),'L':(n-1,0),'R':(n-1,db.cols-1)}[s]+(i,)
def load(fs):
    bm,hdr,ftr,slots=read_bitstream(fs); return chipdb.tile_bitmap(db,bm,empty=True),slots,hdr,ftr
def pin(tb,loc):
    r,c,i=rc(loc); T=db[r,c]; bel=T.bels.get('IOB'+i)
    fr,fc=r,c
    if bel is not None and bel.fuse_cell_offset: fr+=bel.fuse_cell_offset[0]; fc+=bel.fuse_cell_offset[1]
    t=db[fr,fc].ttyp; tab=db.longval[t].get('IOB'+i)
    if tab is None: return None,None,(fr,fc,t)
    tile=tb[fr,fc]; m=set().union(*tab.values()); bits=frozenset(b for b in m if tile[b[0]][b[1]])
    a=U.parse_attrvals(tile,db.rev_logicinfo('IOB'),tab,attrids.iob_attrids,'IOB')
    return bits,{k:vals.get(v,v) for k,v in a.items()},(fr,fc,t)
def banks(tb):
    o={}
    for r in range(db.rows):
        for c in range(db.cols):
            t=db[r,c].ttyp
            for b,tab in banktab.get(t,{}).items():
                if ('BANK%d'%b) not in db[r,c].bels: continue
                tile=tb[r,c]; m=set().union(*tab.values()); bits=frozenset(x for x in m if tile[x[0]][x[1]])
                a=U.parse_attrvals(tile,db.rev_logicinfo('IOB'),tab,attrids.iob_attrids,'IOB')
                o[b,r,c]=(bits,{k:vals.get(v,v) for k,v in a.items()})
    return o
