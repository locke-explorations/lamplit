# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""A small packer for tiles, maps and tables. The unpacker is unpack.s, about 90 bytes.
Bits, highest first: 0 = the next whole byte as it is. 1 = copy from what is already unpacked: how many, then 0 = from the same distance as last time,
or 1 = a new distance: its high part + 1 as a number, its low 8 bits as the next whole byte. Numbers are Elias gamma codes. A count of 1 never happens in a copy: it ends the data."""
import numpy as np
def bits(n): return 2*n.bit_length()-1
def matches(d):
    """for every place: the nearest distance for every length that has been there before"""
    n=len(d); a=np.frombuffer(bytes(d),np.uint8); best=[[] for _ in range(n)]; have=np.ones(n,int); runs={}
    for o in range(1,n):
        e=a[o:]==a[:-o]; stop=np.flatnonzero(~e); nxt=np.full(n-o,n-o); 
        if len(stop): k=np.searchsorted(stop,np.arange(n-o)); m=k<len(stop); nxt[m]=stop[k[m]]
        r=np.minimum(nxt-np.arange(n-o),1023); runs[o]=r
        for i in np.flatnonzero(r>have[o:]): best[i+o].append((int(r[i]),o)); have[i+o]=r[i]
    return best,runs
def pack(d):
    n=len(d); best,runs=matches(d); INF=1<<30; cost=[INF]*(n+1); cost[0]=0; come=[None]*(n+1); last=[0]*(n+1)
    for i in range(n):
        c=cost[i]
        if c+9<cost[i+1]: cost[i+1]=c+9; come[i+1]=(i,0,1); last[i+1]=last[i]
        o=last[i]
        if o:
            for l in range(2,int(runs[o][i-o])+1):
                x=c+2+bits(l)
                if x<cost[i+l]: cost[i+l]=x; come[i+l]=(i,o,l); last[i+l]=o
        s=2
        for r,o in best[i]:
            q=c+2+bits((o>>8)+1)+8
            for l in range(s,r+1):
                x=q+bits(l)
                if x<cost[i+l]: cost[i+l]=x; come[i+l]=(i,o,l); last[i+l]=o
            s=r+1
    way=[]; i=n
    while i: way.append(come[i]); i=come[i][0]
    out=bytearray(); at=[None,8]
    def bit(b):
        if at[1]==8: at[0]=len(out); out.append(0); at[1]=0
        out[at[0]]|=b<<7-at[1]; at[1]+=1
    def number(v): # gamma: a 1 before every following bit, a 0 at the end
        for k in range(v.bit_length()-2,-1,-1): bit(1); bit(v>>k&1)
        bit(0)
    o0=0
    for i,o,l in reversed(way):
        if not o: bit(0); out.append(d[i])
        else:
            bit(1); number(l)
            if o==o0: bit(0)
            else: bit(1); number((o>>8)+1); out.append(o&255); o0=o
    bit(1); number(1); assert unpack(out)==bytes(d); return bytes(out)
def unpack(z):
    o=bytearray(); p=0; b=[0,0]; off=0
    def byte():
        nonlocal p; p+=1; return z[p-1]
    def bit():
        if not b[1]: b[0]=byte(); b[1]=8
        b[1]-=1; return b[0]>>b[1]&1
    def number():
        v=1
        while bit(): v=v*2+bit()
        return v
    while 1:
        if not bit(): o.append(byte()); continue
        l=number()
        if l==1: return bytes(o)
        if bit(): h=number()-1; off=h<<8|byte()
        for _ in range(l): o.append(o[-off])

# ---- pixels: tiles pack better dot by dot. Every dot is guessed from the one to its left and the one above it, and the better the guess, the less room it takes
def around(tiles):
    """tiles: n x 8 x 8 dots. For every dot 20 * left + 4 * above, outside of the tile 4"""
    t=np.full((len(tiles),9,9),4,int); t[:,1:,1:]=tiles; return t[:,1:,:8]*20+t[:,:8,1:]*4
def model(tiles):
    """100 bytes: for each of the 25 neighborhoods where the shares of the 4 colors begin, in 256ths"""
    o=[]; a=around(tiles)//4; row=[0,64,128,192]
    for k in range(25):
        n=np.bincount(tiles[a==k],minlength=4).astype(float)
        if n.sum(): # shares as fair as possible, but at least 1 for everybody
            f=np.maximum(1,np.floor(n/n.sum()*256)).astype(int)
            while f.sum()!=256: # give to or take from the one where it costs the least
                s=1 if f.sum()<256 else -1; gain=[n[i]*np.log2((f[i]+s)/f[i]) if f[i]+s>0 else -1e9 for i in range(4)]; f[int(np.argmax(gain))]+=s
            row=[0]+[int(v) for v in np.cumsum(f)[:3]]
        o+=row
    return o
def pack_pixels(parts):
    """parts: (tiles, model) one after the other. Range coding with a state of 16 bits (rANS), worked out from the back"""
    x=0x8000; out=[]
    for tiles,m in reversed(parts):
        a=around(tiles).ravel(); m=np.array(list(m)+[0]); v=np.asarray(tiles).ravel()
        for i in range(len(v)-1,-1,-1):
            p=a[i]+v[i]; c=int(m[p]); f=(int(m[p+1])-c)%256 if v[i]<3 else 256-c
            while x>=f<<8: out.append(x&1); x>>=1
            x=(x//f<<8)+x%f+c
    b=out[::-1]; b+=[0]*(-len(b)%8); return bytes([x&255,x>>8])+np.packbits(np.array(b,np.uint8)).tobytes()
def unpack_pixels(z,parts):
    x=z[0]|z[1]<<8; b=iter(np.unpackbits(np.frombuffer(z[2:]+bytes(4),np.uint8)).tolist()); o=[]
    for n,m in parts:
        t=np.zeros((n,8,8),int)
        for i in range(n):
            up=[16]*8
            for y in range(8):
                left=80
                for k in range(8):
                    p=left+up[k]; s=0
                    while s<3 and m[p+s+1]<=x&255: s+=1
                    c=m[p+s]; f=(m[p+s+1] if s<3 else 256)-c; x=f*(x>>8)+(x&255)-c
                    while x<0x8000: x=x<<1|next(b)
                    t[i,y,k]=s; up[k]=s*4; left=s*20
        o.append(t)
    return o
def dots_of(raw):
    r=np.frombuffer(bytes(raw),np.uint8).reshape(-1,8,2); x=np.arange(7,-1,-1); return ((r[:,:,0,None]>>x)&1)|((r[:,:,1,None]>>x)&1)<<1
