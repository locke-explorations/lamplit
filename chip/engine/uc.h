// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The light engine as a chip runs it: one weighted-sum unit, small memories, and a fixed list of passes.
// The Verilog in this folder must match this file bit for bit.
#pragma once
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <algorithm>
namespace uc {
enum { W=160,H=144,CW=80,CH=72,N=6 };
struct Regs { uint8_t alt[64]; uint8_t mat[64]; uint8_t amb[3]; uint8_t ctl; }; // same order as addresses 40-C3
// A mark is glow<<4|cover. PLAIN: the pixel shows its own color, gives no light, blocks none and receives none.
// tag: attribute bit 4 <<6 | sprite<<5 | palette<<2 | color. With control bit 1 set, tag bit 6 picks the second set.
enum { PLAIN=0x0f };
static inline uint8_t mark(const Regs&r,uint8_t tag){ return (tag&64)&&(r.ctl&2)?r.alt[tag&63]:r.mat[tag&63]; }
static inline void poke(Regs&r,uint8_t addr,uint8_t v){ if(addr>=0x40&&addr<=0xc3) ((uint8_t*)&r)[addr-0x40]=v; }
// Word: r[31:25] g[24:18] b[17:12] low[11:5] x[4] 0 e[2:0].  value of a channel = m9 << e, 1.0 = 1024
//   T word (a piece of a ray): r,g,b = {7 bits, 00} with b's 7th bit in x; low = let-through s, t = s + s/64 (0..128)
//   R word (light only):       9 bits each, low = {r1:0, g1:0, b2:0}, x = 0
// The on-chip light store keeps 28 bits: R loses the last bit of red and blue, T the last bit of red, green and blue
static uint8_t LIN[32],TCELL[16],WT[4][8]; static uint16_t GAM[512]; static bool ready=false;
static void init(){ if(ready) return; ready=true;
  for(int i=0;i<32;i++) LIN[i]=(uint8_t)lround(255*pow(i/31.0,2.2));
  for(int c=0;c<16;c++) TCELL[c]=(uint8_t)lround(128*pow((16-c)/16.0,2.4));
  for(int i=0;i<512;i++){ int e=i>>5,m=i&31; double v= e==0? m : e==1? 32+m : (32.5+m)*pow(2,e-1)-0.5; GAM[i]=(uint16_t)std::min(1023.0,round(256*pow(v/1024.0,1/2.2))); }
  for(int n=0;n<4;n++) for(int i=0;i<8;i++){ if(i>=(1<<n)){ WT[n][i]=64; continue; } auto a=[&](double k){ return atan2(2*k-(1<<(n+1)),(double)(1<<(n+1))); };
    WT[n][i]=(uint8_t)lround(128*(a(2*i+1)-a(2*i))/(a(2*i+2)-a(2*i))); } }
static inline int topbit(uint32_t v){ return v?32-__builtin_clz(v):0; }
struct U{ uint32_t m[3]; int e; uint32_t t; };
static const U BLANK={{0,0,0},0,128};
static inline U unpack(uint32_t w,int isR){ U u; uint32_t lo=(w>>5)&127; u.m[0]=(w>>25)<<2|(isR?lo>>5:0); u.m[1]=((w>>18)&127)<<2|(isR?(lo>>3)&3:0); u.m[2]=((w>>12)&63)<<3|(isR?lo&7:((w>>4)&1)<<2); u.e=w&7; u.t=isR?128:lo+(lo>>6); return u; }
static inline uint32_t packw(const uint32_t c[3],uint32_t t,int isR){ int top=topbit(c[0]|c[1]|c[2]); int e=top>9?top-9:0; uint32_t m[3]; for(int q=0;q<3;q++){ m[q]=(c[q]*(128u>>e)+(isR?64:256))>>7; if(m[q]>511) m[q]=511; }
  uint32_t lo=isR? (m[0]&3)<<5|(m[1]&3)<<3|(m[2]&7) : (t>64?t-1:t); return (m[0]>>2)<<25|(m[1]>>2)<<18|(m[2]>>3)<<12|lo<<5|(isR?0:((m[2]>>2)&1)<<4)|(uint32_t)e; }
// out = X*wa + Y*wb. wb<0 means "through X" (X's let-through). keepT: let-through of X, else X*Y
static inline uint32_t op(const U&x,const U&y,int wa,int wb,int keepT,int isR){ uint32_t w2=wb<0?x.t:(uint32_t)wb,c[3]; for(int q=0;q<3;q++){ uint32_t s=(x.m[q]*((uint32_t)wa<<x.e)+y.m[q]*(w2<<y.e)+64)>>7; c[q]=s>65535?65535:s; }
  return packw(c,keepT?x.t:(x.t*y.t+64)>>7,isR); }
static const uint32_t RSM=~(1u<<10|1u<<5);
struct Stat{ uint64_t passes=0,elems=0,rdv=0,wrv=0,words=0; };
struct Mem{ uint32_t T0[2][80][80]; uint32_t T[N][256][80]; uint32_t RS[96][80]; uint32_t raw[72][80]; uint32_t S[72][80]; uint32_t F[72][80]; Stat st; };
static inline int loc(int n,int x,int i){ int s=5-n,hi=x>>s,lo=0; for(int b=0;b<s;b++) lo|=((x>>b)&1)<<(s-1-b); return hi<<5|i<<s|lo; }
// rows -> 3x3 tent blur. light: also divide by 4
static void blur(Mem&M,uint32_t(*in)[80],int isR,uint32_t(*out)[80]){ uint32_t V[2][80],a[80],b[80]; int w=isR?32:64;
  for(int s=0;s<=CH;s++){ uint32_t*cur=in[std::min(s,CH-1)],*prev=in[s?s-1:0]; M.st.rdv++; M.st.words+=CW;
    for(int x=0;x<CW;x++) V[s&1][x]=op(unpack(prev[x],isR),unpack(cur[x],isR),w,w,1,isR);
    if(s){ for(int x=0;x<CW;x++) a[x]=op(unpack(V[s&1][x],isR),unpack(V[~s&1][x],isR),w,w,1,isR);
      for(int x=0;x<CW;x++) b[x]=op(unpack(a[x],isR),unpack(a[std::min(x+1,CW-1)],isR),64,64,1,isR);
      for(int x=0;x<CW;x++) out[s-1][x]=op(unpack(b[x],isR),unpack(b[std::max(x-1,0)],isR),64,64,1,isR); M.st.wrv++; M.st.words+=CW; }
    M.st.passes+=4; M.st.elems+=4*CW; } }
static void quarter(Mem&M,int q){ int P=(q&1)?CH:CW,R=(q&1)?CW:CH; auto cols=[&](int n){ return (P+(1<<n)-1)>>n; };
  auto Tv=[&](int n,int x,int k)->uint32_t*{ if(x>=cols(n)) return 0; if(n==0) return M.T0[q&1][(q&2)?P-1-x:x]; return M.T[n][x<<(n+1)|k]; };
  auto y_=[&](uint32_t*v,int y,int isR)->U{ return (!v||y<0||y>=R)?BLANK:unpack(v[y],isR); };
  auto rd=[&](int k){ M.st.rdv+=k; M.st.words+=k*R; }; auto wr=[&](int k){ M.st.wrv+=k; M.st.words+=k*R; }; auto ps=[&](int k){ M.st.passes+=k; M.st.elems+=k*R; };
  for(int n=1;n<N;n++){ int m=n-1,Hm=1<<m; for(int x=0;x<cols(n);x++) for(int h=0;h<=Hm;h++){ rd(2*x+1<cols(m)?2:1); int V=2*h-Hm;
      uint32_t*nc=Tv(m,2*x,h),*fc=Tv(m,2*x+1,h);
      if(h){ uint32_t*np=Tv(m,2*x,h-1),*fp=Tv(m,2*x+1,h-1),*o=Tv(n,x,2*h-1); for(int y=0;y<R;y++) o[y]=((x+y)&1)? op(unpack(nc[y],0),y_(fp,y+V,0),128,-1,0,0):op(unpack(np[y],0),y_(fc,y+V-2,0),128,-1,0,0); wr(1); ps(1); }
      uint32_t*o=Tv(n,x,2*h); for(int y=0;y<R;y++) o[y]=op(unpack(nc[y],0),y_(fc,y+V,0),128,-1,0,0); wr(1); ps(1); } }
  for(int n=N-1;n>=0;n--){ int I=1<<n; for(int x=0;x<cols(n);x+=2){ int two=x+1<cols(n); rd(two?2:1);
      for(int i=0;i<I;i++){ uint32_t t[80],b[80],Fe[2][80],Fo[2][80]; rd(two?2:1); int w=n<4?WT[n][i]:64;
        for(int j=0;j<2;j++){ int e=i+j,v=2*e-I,wa=(n&&(e==0||e==I))?64:128; uint32_t*A=Tv(n,x,e),*B=Tv(n,x+1,e);
          uint32_t*RN=n==N-1?0:M.RS[loc(n+1,x>>1,2*i+j)],*RF=(n==N-1||(x>>1)+1>=cols(n+1))?0:M.RS[loc(n+1,(x>>1)+1,2*i+j)];
          for(int y=0;y<R;y++) t[y]=op(unpack(A[y],0),y_(B,y+v,0),128,-1,0,0);
          for(int y=0;y<R;y++) b[y]=op(unpack(t[y],0),y_(RF,y+2*v,1),wa,-1,0,1);
          for(int y=0;y<R;y++) Fe[j][y]=op(unpack(b[y],1),y_(RN,y,1),64,64,0,1);
          for(int y=0;y<R;y++) Fo[j][y]=op(y_(B,y,0),y_(RF,y+v,1),wa,-1,0,1); }
        uint32_t*oe=M.RS[loc(n,x,i)],*oo=two?M.RS[loc(n,x+1,i)]:0;
        for(int y=0;y<R;y++) oe[y]=RSM&op(unpack(Fe[0][y],1),unpack(Fe[1][y],1),w,128-w,0,1);
        if(two) for(int y=0;y<R;y++) oo[y]=RSM&op(unpack(Fo[0][y],1),unpack(Fo[1][y],1),w,128-w,0,1); ps(10); } } }
  // add this quarter to the sum, row by row
  for(int y=0;y<CH;y++){ if(q) {rd(1);} for(int x=0;x<CW;x++){ int px=(q&1)?y:x,py=(q&1)?x:y; if(q&2) px=P-1-px; M.S[y][x]=op(q?unpack(M.S[y][x],1):BLANK,unpack(M.RS[loc(0,px,0)][py],1),128,128,0,1); } wr(1); ps(1); } }
static void light(Mem&M){ init(); memset(&M.st,0,sizeof M.st); blur(M,M.raw,0,M.T0[1]); for(int x=0;x<CW;x++){ for(int y=0;y<CH;y++) M.T0[0][x][y]=op(BLANK,unpack(M.T0[1][y][x]&~(1u<<25|1u<<18|1u<<4),0),128,-1,0,0); M.st.passes++; M.st.elems+=CH; M.st.wrv++; M.st.words+=CH; }
  for(int q=0;q<4;q++) quarter(M,q); blur(M,M.S,1,M.F); }
// ---- picture -> cells
static void capture(const uint16_t*px,const uint8_t*tag,const Regs&rg,uint32_t raw[72][80]){ init();
  for(int y=0;y<CH;y++)for(int x=0;x<CW;x++){ uint32_t a[3]={0,0,0},t=0; for(int k=0;k<4;k++){ int i=(2*y+(k>>1))*W+2*x+(k&1); uint8_t m=mark(rg,tag[i]); int g=m>>4; t+=m==PLAIN?128:TCELL[m&15];
      if(g) for(int q=0;q<3;q++) a[q]+=(LIN[(px[i]>>(5*q))&31]*(((g&1)?181u:128u)<<(g>>1))+128)>>8; }
    for(int q=0;q<3;q++) a[q]=std::min(a[q],65535u); raw[y][x]=packw(a,(t+2)>>2,0); } }
// ---- light on the picture, 6 bits a channel
static void compose(const uint16_t*px,const uint8_t*tag,const Regs&rg,const uint32_t F[72][80],uint8_t*out){ init(); static const uint8_t DI[4]={0,2,3,1};
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){ int cx=x>>1,cy=y>>1,ox=std::min(std::max(cx+((x&1)?1:-1),0),CW-1),oy=std::min(std::max(cy+((y&1)?1:-1),0),CH-1);
    U a=unpack(F[cy][cx],1),b=unpack(F[cy][ox],1),c=unpack(F[oy][cx],1),d=unpack(F[oy][ox],1); int i=y*W+x; uint8_t m=mark(rg,tag[i]); int dth=DI[((y&1)<<1)|(x&1)];
    for(int q=0;q<3;q++){ uint32_t v=(a.m[q]*(9u<<a.e)+b.m[q]*(3u<<b.e)+c.m[q]*(3u<<c.e)+d.m[q]*(1u<<d.e))>>4; v+=rg.amb[q]*4+((m>>4)?1024:0); if(v>65535) v=65535; if(m==PLAIN) v=1024;
      int t=topbit(v),e=t>5?t-5:0; uint32_t g=GAM[e?(e<<5)|((v>>(e-1))&31):v];
      uint32_t o=(((px[i]>>(5*q))&31)*g*65+(dth*2+1)*1024)>>13; out[3*i+q]=(uint8_t)std::min(o,63u); } } }
}
