# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Everything that is not the far shore: crowns (lines 0 to 23), ground (112 to 143), their light in 8 steps for every hour, trunk and sun colors."""
from scene import *
from multiprocessing import Pool
W_=np.array([1,1.35,.85])
OPEN=np.load('../data/opened.npz')['opened']/255. # how much of the sun's light gets past the far trees, for the leaves and for the grass
def open_light(h,q,mark=None): # the light at the places where the sun is freest
    o=OPEN[h,q]; j=np.argsort(-o)[:6]; w=o[j]**4+1e-6; return sum(light(h,4*int(a)+2,mark=mark)*b for a,b in zip(j,w))/w.sum()
mn=m
IG_FIX=135
CROWN=[[N['sky']],[N['leaf1_n']],[N['leaf2_n']],[N['wood_n']]]
g0,g1,g2,p0,p1=[N[x] for x in ('grass0','grass1','grass2','path0','path1')]
TOPQ=[[g0],[g1],[g2],[N['sky']]]; MID=[[g0],[g1],[g2,p1],[p0]]; LOW=[[g0],[g1,p0],[g2,p1],[N['blue']]]
QUAD=[TOPQ,TOPQ,MID,MID,MID,MID,LOW,LOW]
def index(v,q):
    o=np.zeros(v.shape,np.uint8); A=np.array([x[0] for x in L.mats],float); c=[A[x].mean(0) for x in q]
    for i in np.unique(v): k=[n for n,x in enumerate(q) if i in x]; o[v==i]=k[0] if k else int(np.argmin([((A[i]-z)**2).sum() for z in c]))
    return o
IC=index(mn[:24],CROWN); IC[23][IC[23]>1]=1 # colors 2 and 3 of palette 3 come one line early at line 23, so nothing there may use them
IG=np.vstack([index(mn[112+4*b:116+4*b],QUAD[b]) for b in range(8)])
IG[IG_FIX-112][IG[IG_FIX-112]==3]=2 # the colors of the strip below come one line early, and its number 3 is a blue flower
def albedo(q,h,lines): # color of the four numbers at this hour, weighted by how much of each stands in these lines
    c=colors(h)[0]; o=[]
    for x in q: n=np.array([(mn[lines[0]:lines[1]]==i).sum()+1e-3 for i in x]); o.append((c[x]*n[:,None]).sum(0)/n.sum())
    return np.array(o)
AT=[k/6 for k in range(7)]; AT2=[0,0,0,.22,.667,.44,1] # row 2 has only palettes 0 to 3, 6 and 7, so its steps lie elsewhere
def levels(M,a,h,y0,y1,flies,at=AT): # 8 lights from the darkest (0, the trunk's shadow) to the brightest
    air_=a[y0:y1].mean(0); x=M[y0:y1].mean(0); p=((x-air_)*W_).sum(1); p=np.maximum(p,0); o=np.argsort(p); xs=np.array([np.convolve(np.pad(x[o][:,q],4,'edge'),np.ones(9)/9,'valid') for q in range(3)]).T; ps=p[o]
    f=lambda t:np.array([np.interp(t,ps,xs[:,q]) for q in range(3)]) if ps[-1]>1e-4 else air_
    if not flies: return [air_]+[f(ps[0]+(ps[-1]-ps[0])*at[k-1]) for k in range(1,8)]
    top=min(ps[-1],np.percentile(ps,97)); g=2**((flies-6)/2); fly=np.array([.5,.58,.045])*g; base=(f(top)-air_)*.4
    return [air_]+[f(ps[0]+(top-ps[0])*(k-1)/2) for k in range(1,4)]+[air_+base+fly*z for z in (.15,.26,.42,.78)] # as measured around a fly in the live light
w16=lambda c:int(np.clip(round(c[0]),0,31))|int(np.clip(round(c[1]),0,31))<<5|int(np.clip(round(c[2]),0,31))<<10
def records(h,MC,MG,a,fl): # colors of the 8 steps for all bursts
    rec=np.zeros((37,16),np.uint16)
    # which lines every burst serves: index in rec -> first line, last line
    span={0:(0,4),1:(0,8),2:(4,12),3:(8,16),4:(12,20),5:(16,24),6:(16,24)}; pals={}
    for i,(y0,y1) in span.items():
        L8=levels(MC,a,h,y0,y1,0,AT2 if i>4 else AT); A=albedo(CROWN,h,(0,24)); s=1 if i==0 else (i-1)&1
        for p in range(4): pals[i,p]=A*L8[p*2+s]; rec[i,p*4:p*4+4]=[w16(c) for c in pals[i,p]]
    for b in range(28,36):
        y0=4*b; y1=min(144,y0+8); L8=levels(MG,a,h,y0,y1,fl); q=QUAD[min(7,b-28+1)] if b in(29,) else QUAD[b-28]; A=albedo(q,h,(y0,y1)); s=b&1
        for p in range(4): pals[b+1,p]=A*L8[p*2+s]; rec[b+1,p*4:p*4+4]=[w16(c) for c in pals[b+1,p]]
    return rec,pals
def hour(h):
    MC,MG=open_light(h,0),open_light(h,1); a=air_only(h); g=0 if h<=140 else min(6,(h-140)>>2); fl=g if h>140 else 0; rec=np.zeros((37,16),np.uint16); lev=np.zeros((11,40),np.uint8)
    rec,pals=records(h,MC,MG,a,fl)
    def choose(y0,y1,q,recs,only_even,top=8,row2=False): # recs: which record holds set 0 and set 1 for these lines
        A=albedo(q,h,(y0,y1)); n=np.array([sum((mn[y0:y1]==i).sum() for i in x) for x in q],float); n/=n.sum(); out=[]
        for x4 in range(40):
            t=A*(MC if y1<=24 else MG)[y0:y1,x4*4:x4*4+4].mean((0,1)); e=[]
            for k in range(8):
                s,p=k&1,k>>1
                if (s and only_even) or (recs[s] is None) or (row2 and k in (1,3)) or k>=top or (fl and k>3 and y0>=112): e.append(1e9); continue
                e.append(((((np.minimum(31,pals[recs[s],p])-np.minimum(31,t))*W_)**2).sum(1)*n).sum()+(.02 if k==0 else 0))
            out.append(int(np.argmin(e)))
        return out
    lev[0]=choose(0,8,CROWN,(1,2),False); lev[1]=choose(8,16,CROWN,(3,4),False); lev[2]=choose(16,24,CROWN,(5,6),False,8,True)
    for i in range(8): b=28+i; lev[3+i]=choose(112+4*i,116+4*i,QUAD[i],(b+1,b) if not i&1 else (b,b+1),i==0,6 if i==0 else 8)
    # what a step of light becomes when a far tree covers part of the sun: for 16 shares of it, 8 palettes in, 8 out. for rows 0 and 1, strip 0, strips 1 to 7
    STR=[(3+i,(112+4*i,116+4*i),QUAD[i],((29+i,28+i) if not i&1 else (28+i,29+i))) for i in range(1,8)]
    maps=np.zeros((4,16,8),np.uint8) # strips of ground: odd and even ones round up and down at different shares, so that no straight edge stands there
    for z,(rows,lean) in enumerate((([(0,(0,8),CROWN,(1,2)),(1,(8,16),CROWN,(3,4))],1),([(3,(112,116),QUAD[0],(29,None))],1),(STR,1.2),(STR,.84))):
        for f in range(16):
            for k in range(8):
                p0=(k>>1)|(k&1)<<2
                if k==0 or (fl and k>3 and z): maps[z,f,p0]=p0; continue
                e=np.zeros(8)
                for _,(y0,y1),q,recs in rows:
                    if recs[k&1] is None: continue
                    dark=pals[recs[0],0]; t=dark+(pals[recs[k&1],k>>1]-dark)*min(1,(f+.5)/16*lean); n=np.array([sum((mn[y0:y1]==i).sum() for i in x) for x in q],float)
                    for c in range(8): e[c]+=1e6 if (recs[c&1] is None or (z==1 and c>4) or (fl and z and c>3)) else ((((np.minimum(31,pals[recs[c&1],c>>1])-np.minimum(31,t))*W_)**2).sum(1)*n).sum()
                c=int(np.argmin(e)); maps[z,f,p0]=(c>>1)|(c&1)<<2
    # the trunk in five pieces, at four distances from the sun
    tr=[]
    for c in (80,64,40,6):
        T=c-8; Mt=np.mean([light(h,s,T) for s in (20,120,200)],0); q=trunk_mask(T)>0
        for y0,y1 in ((0,32),(32,64),(64,96),(96,128),(128,144)): z=np.zeros_like(q); z[y0:y1]=q[y0:y1]; v=Mt[z].mean(0) if z.any() else a[y0:y1].mean(0); tr+=[w16(np.array([5,3,4])*v),w16(np.array([12,8,6])*v)]
    top,sc,sk,hc,hk=sun(h); WK=np.ones(3)*.8 if h not in (82,83,84,128,129,130) else open_light(h,0,0x40)[max(0,min(79,top)),76:84].mean(0); Md=MC[max(0,min(79,top)),72:88].mean(0); own=lambda c:np.minimum(31,c*np.maximum(1.0,Md+.35))
    leaf=[w16(np.array(c)*np.median((MC+MG)[30:120].reshape(-1,3),0)/2) for c in ((22,9,3),(31,17,4),(6,4,5))]
    shade=np.zeros(3) # what the leaves let through of the sun, on the side of the trunk that lies in its shadow
    if h<150: y0,y1=max(24,int(top)-12),min(79,int(top)+12); s=4*int(np.argmax(OPEN[h,0]))+2; shade=light(h,s,70)[y0:y1,64:70].mean((0,1)) if y1>y0 else a[60:79].mean(0)
    return rec,lev,np.array(tr,np.uint16),dict(sun=w16(own(sc)),heart=w16(own(hc)),leaf=leaf,top=int(top),g=g,sun_dim=w16(np.minimum(31,sc*WK)),heart_dim=w16(np.minimum(31,hc*WK)),maps=maps,sun_shade=w16(np.minimum(31,sc*shade)),heart_shade=w16(np.minimum(31,hc*shade)))
if __name__=='__main__':
    with Pool(4) as pool: R=pool.map(hour,range(256),4)
    hidden={} # the hours when the sun hides: it keeps a weak glow
    for h in (82,83,84,128,129,130):
        q,_=records(h,open_light(h,0,0x40),open_light(h,1,0x40),air_only(h),0)[:2]
        hidden[h]=q
    names=('sun','heart','leaf','sun_dim','heart_dim','sun_shade','heart_shade')
    np.savez_compressed('../data/near.npz',crowns=IC,ground=IG,sky=np.isin(m,see(200)),colors=np.stack([r[0] for r in R]),light=np.stack([r[1] for r in R]),trunk=np.stack([r[2] for r in R]),
        sprites=np.array([[v for n in names for v in np.atleast_1d(r[3][n])] for r in R],np.uint16),sun_top=np.array([r[3]['top'] for r in R],np.uint8),open_maps=np.stack([r[3]['maps'] for r in R]),
        hidden=np.stack([hidden[h] for h in sorted(hidden)]))
