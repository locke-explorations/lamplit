// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Runs the chip part on real frames from the test cartridge and compares everything with uc.h
#include "Vchromatic_light.h"
#include "verilated.h"
#include "uc.h"
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <vector>
#ifndef LIGHT_BASE
#define LIGHT_BASE 0x400000u
#endif
static constexpr uint32_t LIGHT_SPAN = 0x180000u; // pg 0..11, 128 KB each (1.5 MB)
static constexpr uint32_t VCART_LO   = 0x400000u;
static constexpr uint32_t VCART_HI   = 0x800000u;
static_assert(LIGHT_BASE + LIGHT_SPAN <= (1u << 23), "LIGHT_BASE + LIGHT_SPAN exceeds 8 MB PSRAM");
enum Src { SRC_LIGHT = 0, SRC_STOCK = 1, SRC_VCART = 2 };
static uint8_t mem[1<<23]; static Vchromatic_light*t;
static uint64_t cyc=0,used=0,stock=0,vcart_used=0;
static int RDL=16,WRL=9,GAP=3,REWRITE=32;
static int vcart_every=0,vcart_len=128,vcart_prio=1,vcart_cd=0;
static bool vcart_pending=false;
static uint64_t nreq=0,vcart_reqs=0,oob_req=0;
static uint32_t min_addr=0xffffffffu,max_end=0;
struct Job{ Src src; bool rd; uint32_t a; int len; };
static std::deque<Job> q; static Job cur; static bool act=false; static int ph=0;
static void step(){ // memory: one 16-bit word a clock after a start-up delay; screen & optional virtual cartridge share it
  t->clk=0; t->eval(); bool wn=false,dn=false,dv=false; uint16_t dout=0;
  if(t->m_req){
    uint32_t a=t->m_addr, len=t->m_len; uint64_t end=(uint64_t)a+len;
    if(a<min_addr) min_addr=a;
    if(end>max_end) max_end=(uint32_t)std::min<uint64_t>(end,0xffffffffu);
    if(a<LIGHT_BASE || end>(uint64_t)LIGHT_BASE+LIGHT_SPAN || end>sizeof(mem) ||
       (LIGHT_BASE==0x200000u && end>VCART_LO && a<VCART_HI)){
      if(oob_req<8) fprintf(stderr,"OOB m_req: addr=0x%06x len=%u (allowed [0x%06x, 0x%06x))\n",a,len,LIGHT_BASE,LIGHT_BASE+LIGHT_SPAN);
      oob_req++;
    }
    q.push_back({SRC_LIGHT,(bool)t->m_rnw,a,(int)len}); nreq++;
  }
  if(cyc%7296==0) for(int i=0;i<3;i++) q.push_back({SRC_STOCK,i>0,0,320});
  if(vcart_every>0 && !vcart_pending){
    if(vcart_cd<=0){ q.push_back({SRC_VCART,true,VCART_LO,vcart_len}); vcart_pending=true; vcart_reqs++; }
    else vcart_cd--;
  }
  if(!act&&!q.empty()){ // MultiPortRAMCtrl priority: vcart (>port 5) beats light when VCART_PRIO=1; stock traffic goes ahead of light
    size_t k=0; bool found=false;
    if(vcart_prio) for(size_t i=0;i<q.size();i++) if(q[i].src==SRC_VCART){ k=i; found=true; break; }
    if(!found) for(size_t i=0;i<q.size();i++) if(q[i].src==SRC_STOCK){ k=i; found=true; break; }
    cur=q[k]; q.erase(q.begin()+k); act=true; ph=-(cur.rd?RDL:WRL);
  }
  if(act){
    if(cur.src==SRC_LIGHT) used++; else if(cur.src==SRC_STOCK) stock++; else vcart_used++;
    if(ph>=0&&ph<cur.len/2){
      if(cur.src==SRC_LIGHT){
        bool inb=(uint64_t)cur.a+2*ph+1<sizeof(mem);
        if(cur.rd){ dv=true; dout=inb?(mem[cur.a+2*ph]|mem[cur.a+2*ph+1]<<8):0; }
        else { wn=true; if(inb){ mem[cur.a+2*ph]=t->m_din; mem[cur.a+2*ph+1]=t->m_din>>8; } }
        if(ph==cur.len/2-1) dn=true;
      }
    }
    ph++;
    if(ph==cur.len/2+GAP){
      act=false;
      if(cur.src==SRC_VCART){ vcart_pending=false; vcart_cd=vcart_every; }
    }
  }
  t->m_wnext=wn; t->m_done=dn; t->m_dvalid=dv; t->m_dout=dout; t->eval(); t->clk=1; t->eval(); cyc++; t->fstart=0; t->px_valid=0; t->reg_we=0; }
// SLOW=n makes the memory answer n clocks later. REWRITE=n writes a mark again, with the value it has, every n clocks while the picture is
// drawn (32 when left out, twice as often as the fastest program can, 0 for never). POISON=n fills PSRAM with non-zero bytes before reset
// and checks every frame, including the first frames before a light picture is ready.
// VCART_EVERY=n injects one virtual-cartridge cache-miss read burst after every n idle xclk cycles (0 = off, single outstanding miss like
// ChromatiX's VCART_WAIT). VCART_LEN=b sets burst size in bytes (default 128). VCART_PRIO=1 gives vcart higher priority than light (default 1).
static int knob(const char*n,int d){ const char*e=getenv(n); return e?atoi(e):d; }
int main(int c,char**v){ Verilated::commandArgs(c,v);
  RDL+=knob("SLOW",0); WRL+=knob("SLOW",0); REWRITE=knob("REWRITE",REWRITE); int poison=knob("POISON",0);
  vcart_every=knob("VCART_EVERY",0); vcart_len=knob("VCART_LEN",128); vcart_prio=knob("VCART_PRIO",1);
  if(vcart_every<0){ fprintf(stderr,"VCART_EVERY must be >= 0\n"); return 2; }
  if(vcart_len<2 || vcart_len>1024 || (vcart_len&1)){ fprintf(stderr,"VCART_LEN must be an even integer in [2, 1024]\n"); return 2; }
  vcart_cd=vcart_every;
  if(poison) for(size_t i=0;i<sizeof mem;i++) mem[i]=(uint8_t)(((i*37+poison)&0xff)|1);
  FILE*f=fopen(v[1],"rb"); if(!f){ fprintf(stderr,"cannot open %s\n",v[1]); return 2; }
  int skip=c>2?atoi(v[2]):0,nf=c>3?atoi(v[3]):6; t=new Vchromatic_light;
  static uint16_t px[23040]; static uint8_t tag[23040]; uint8_t rg[132]; static uc::Mem M; static uint32_t Fd[72][80],Fn[72][80]; static uint8_t ref[69120]; bool nr=false; uc::init();
  FILE*og=c>4?fopen(v[4],"wb"):0; t->rst=1; for(int i=0;i<8;i++){ if(i==6){ t->reg_a=0xc3; t->reg_d=0x03; t->reg_we=1; } if(i==7){ t->reg_a=0x80; t->reg_d=0x55; t->reg_we=1; } step(); } t->rst=0;
  int rot=0; uint64_t badpx=0,badF=0,badraw=0,checked=0,t0=0; double peak_ms=0.0; bool run=false; srand(5);
  for(int k=0;k<skip;k++){ fseek(f,23040*3+132,SEEK_CUR); }
  uc::Regs u; for(int k=0;k<nf;k++){ if(fread(px,2,23040,f)!=23040||!fread(tag,1,23040,f)||fread(rg,1,132,f)!=132) break; memcpy(&u,rg,132);
    if(!(u.ctl&1)) continue; // the light is off: nothing to compare, and which buffer holds the last light can't be told from here
    for(int i=0;i<132;i++){ t->reg_a=0x40+i; t->reg_d=rg[i]; t->reg_we=1; step(); }
    if(k==0) for(int i=0;i<2000;i++) step();
    // the picture: 144 lines, 456 dots each, 16 clocks a dot, with little hiccups like sprites cause
    uc::compose(px,tag,u,Fd,ref); int o=0,x=0; static uint8_t got[69120];
    auto tick=[&](){ if(REWRITE&&cyc%REWRITE==0){ int i=rand()%128; t->reg_a=0x40+i; t->reg_d=rg[i]; t->reg_we=1; } step(); if(t->out_valid){ got[3*o]=t->out_rgb>>12; got[3*o+1]=(t->out_rgb>>6)&63; got[3*o+2]=t->out_rgb&63; o++; }
      if(run&&!t->busy){ run=false; double all=cyc-t0; double ms=all/67108.864; if(ms>peak_ms) peak_ms=ms; long b=0,nz=0;
        for(int y=0;y<72;y++)for(int xx=0;xx<80;xx++){ if(Fn[y][xx]>>12) nz++; uint32_t w2; memcpy(&w2,&mem[LIGHT_BASE+((8+2+(rot&1?0:1))<<17)+(y<<9)+xx*4],4); if(w2!=Fn[y][xx]) b++; checked++; }
        badF+=b;
        printf("  light picture done after %.2f ms, %llu requests, memory busy: light %.1f%%, screen %.1f%%, vcart %.1f%%; %ld of 5760 cells lit\n",
               ms,(unsigned long long)nreq,100*used/all,100*stock/all,100*vcart_used/all,nz);
        if(b) printf("  light words wrong: %ld\n",b); } };
    for(int y=0;y<144;y++){ for(int i=0;i<80*16;i++) tick(); for(x=0;x<160;x++){ if(rand()%40==0){ int s=1+rand()%9; for(int i=0;i<s*4;i++) tick(); } int i=y*160+x; t->px_c=px[i]; t->px_tag=tag[i]; t->px_valid=1; tick(); for(int j=0;j<15;j++) tick(); } for(int i=0;i<200*16;i++) tick(); }
    // vertical blank
    uc::capture(px,tag,u,M.raw); { long b=0; for(int y=0;y<72;y++)for(int xx=0;xx<80;xx++){ uint32_t w2; memcpy(&w2,&mem[LIGHT_BASE+(8<<17)+(y<<9)+xx*4],4); if(w2!=M.raw[y][xx]){ if(!b) printf("  raw %d,%d got %08x want %08x\n",xx,y,w2,M.raw[y][xx]); b++; } } badraw+=b; }
    long b=0; for(int i=0;i<69120;i++) if(got[i]!=ref[i]) b++; if(rot>0||poison){ badpx+=b; } printf("frame %d: %d pixels, wrong channels %ld%s, wrong cells so far %llu\n",k,o,b,rot>0?"":" (no light yet)",(unsigned long long)badraw);
    if(og) fwrite(got,1,69120,og);
    bool idle=!t->busy; t->fstart=1; if(idle){ if(nr){ memcpy(Fd,Fn,sizeof Fd); rot++; } uc::light(M); memcpy(Fn,M.F,sizeof Fn); nr=true; run=true; t0=cyc; nreq=0; used=stock=vcart_used=0; vcart_reqs=0; }
    step(); run=run&&t->busy; for(int i=0;i<10*7296;i++) tick(); }
  if(run){ double all=cyc-t0; double ms=all/67108.864; if(ms>peak_ms) peak_ms=ms; printf("  light picture STILL BUSY after %.2f ms, memory busy: light %.1f%%, screen %.1f%%, vcart %.1f%%\n",ms,100*used/all,100*stock/all,100*vcart_used/all); }
  printf("TOTAL wrong: cells %llu, light words %llu of %llu, picture channels %llu, oob %llu; peak %.2f ms, addr [0x%06x, 0x%06x)\n",
         (unsigned long long)badraw,(unsigned long long)badF,(unsigned long long)checked,(unsigned long long)badpx,(unsigned long long)oob_req,peak_ms,min_addr,max_end);
  t->final(); return badraw||badF||badpx||oob_req||!checked; }
