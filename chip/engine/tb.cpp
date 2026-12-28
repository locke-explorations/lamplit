// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Runs the chip part on real frames from the test cartridge and compares everything with uc.h
#include "Vchromatic_light.h"
#include "verilated.h"
#include "uc.h"
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <deque>
static uint8_t mem[1<<23]; static Vchromatic_light*t; static uint64_t cyc=0,used=0,stock=0; static int RDL=16,WRL=9,GAP=3,REWRITE=32;
struct Job{ bool light; bool rd; uint32_t a; int len; }; static std::deque<Job> q; static Job cur; static bool act=false; static int ph=0; static uint64_t nreq=0;
static uint32_t line_next=0;
static void step(){ // memory: one 16-bit word a clock after a start-up delay; ModRetro's own traffic shares it
  t->clk=0; t->eval(); bool wn=false,dn=false,dv=false; uint16_t dout=0;
  if(t->m_req){ q.push_back({true,(bool)t->m_rnw,t->m_addr,t->m_len}); nreq++; }
  if(cyc%7296==0) for(int i=0;i<3;i++) q.push_back({false,i>0,0,320});
  if(!act&&!q.empty()){ // stock traffic first
    size_t k=0; for(size_t i=0;i<q.size();i++) if(!q[i].light){k=i;break;} cur=q[k]; q.erase(q.begin()+k); act=true; ph=-(cur.rd?RDL:WRL); }
  if(act){ (cur.light?used:stock)++; if(ph>=0&&ph<cur.len/2){ if(cur.light){ if(cur.rd){ dv=true; dout=mem[cur.a+2*ph]|mem[cur.a+2*ph+1]<<8; } else { wn=true; mem[cur.a+2*ph]=t->m_din; mem[cur.a+2*ph+1]=t->m_din>>8; } if(ph==cur.len/2-1) dn=true; } }
    ph++; if(ph==cur.len/2+GAP) act=false; }
  t->m_wnext=wn; t->m_done=dn; t->m_dvalid=dv; t->m_dout=dout; t->eval(); t->clk=1; t->eval(); cyc++; t->fstart=0; t->px_valid=0; t->reg_we=0; }
// SLOW=n makes the memory answer n clocks later. REWRITE=n writes a mark again, with the value it has, every n clocks while the picture is
// drawn (32 when left out, twice as often as the fastest program can, 0 for never). POISON=n fills PSRAM with non-zero bytes before reset
// and checks every frame, including the first frames before a light picture is ready.
static int knob(const char*n,int d){ const char*e=getenv(n); return e?atoi(e):d; }
int main(int c,char**v){ Verilated::commandArgs(c,v); RDL+=knob("SLOW",0); WRL+=knob("SLOW",0); REWRITE=knob("REWRITE",REWRITE); int poison=knob("POISON",0);
  if(poison) for(size_t i=0;i<sizeof mem;i++) mem[i]=(uint8_t)(((i*37+poison)&0xff)|1);
  FILE*f=fopen(v[1],"rb"); int skip=c>2?atoi(v[2]):0,nf=c>3?atoi(v[3]):6; t=new Vchromatic_light;
  static uint16_t px[23040]; static uint8_t tag[23040]; uint8_t rg[132]; static uc::Mem M; static uint32_t Fd[72][80],Fn[72][80]; static uint8_t ref[69120]; bool nr=false; uc::init();
  FILE*og=c>4?fopen(v[4],"wb"):0; t->rst=1; for(int i=0;i<8;i++){ if(i==6){ t->reg_a=0xc3; t->reg_d=0x03; t->reg_we=1; } if(i==7){ t->reg_a=0x80; t->reg_d=0x55; t->reg_we=1; } step(); } t->rst=0;
  int rot=0; uint64_t badpx=0,badF=0,badraw=0,checked=0,t0=0; bool run=false; srand(5);
  for(int k=0;k<skip;k++){ fseek(f,23040*3+132,SEEK_CUR); }
  uc::Regs u; for(int k=0;k<nf;k++){ if(fread(px,2,23040,f)!=23040||!fread(tag,1,23040,f)||fread(rg,1,132,f)!=132) break; memcpy(&u,rg,132);
    if(!(u.ctl&1)) continue; // the light is off: nothing to compare, and which buffer holds the last light can't be told from here
    for(int i=0;i<132;i++){ t->reg_a=0x40+i; t->reg_d=rg[i]; t->reg_we=1; step(); }
    if(k==0) for(int i=0;i<2000;i++) step();
    // the picture: 144 lines, 456 dots each, 16 clocks a dot, with little hiccups like sprites cause
    uc::compose(px,tag,u,Fd,ref); int o=0,x=0; bool cmp=nr||rot; static uint8_t got[69120];
    auto tick=[&](){ if(REWRITE&&cyc%REWRITE==0){ int i=rand()%128; t->reg_a=0x40+i; t->reg_d=rg[i]; t->reg_we=1; } step(); if(t->out_valid){ got[3*o]=t->out_rgb>>12; got[3*o+1]=(t->out_rgb>>6)&63; got[3*o+2]=t->out_rgb&63; o++; }
      if(run&&!t->busy){ run=false; double all=cyc-t0; int pg=0; long b=0,nz=0; for(int y=0;y<72;y++)for(int xx=0;xx<80;xx++){ if(Fn[y][xx]>>12) nz++; uint32_t w2; memcpy(&w2,&mem[0x400000+((8+2+(rot&1?0:1))<<17)+(y<<9)+xx*4],4); if(w2!=Fn[y][xx]) b++; checked++; } badF+=b; printf("  light picture done after %.2f ms, %llu requests, memory busy: light %.0f%%, screen %.0f%%; %ld of 5760 cells lit\n",all/67108.864,(unsigned long long)nreq,100*used/all,100*stock/all,nz); if(b) printf("  light words wrong: %ld\n",b); } };
    for(int y=0;y<144;y++){ int d=0; for(int i=0;i<80*16;i++) tick(); int n=80; for(x=0;x<160;x++){ if(rand()%40==0){ int s=1+rand()%9; for(int i=0;i<s*4;i++) tick(); } int i=y*160+x; t->px_c=px[i]; t->px_tag=tag[i]; t->px_valid=1; tick(); for(int j=0;j<15;j++) tick(); } for(int i=0;i<200*16;i++) tick(); }
    // vertical blank
    uc::capture(px,tag,u,M.raw); { long b=0; for(int y=0;y<72;y++)for(int xx=0;xx<80;xx++){ uint32_t w2; memcpy(&w2,&mem[0x400000+(8<<17)+(y<<9)+xx*4],4); if(w2!=M.raw[y][xx]){ if(!b) printf("  raw %d,%d got %08x want %08x\n",xx,y,w2,M.raw[y][xx]); b++; } } badraw+=b; }
    long b=0; for(int i=0;i<69120;i++) if(got[i]!=ref[i]) b++; if(rot>0||poison){ badpx+=b; } printf("frame %d: %d pixels, wrong channels %ld%s, wrong cells so far %llu\n",k,o,b,rot>0?"":" (no light yet)",(unsigned long long)badraw);
    if(og) fwrite(got,1,69120,og);
    bool idle=!t->busy; t->fstart=1; if(idle){ if(nr){ memcpy(Fd,Fn,sizeof Fd); rot++; } uc::light(M); memcpy(Fn,M.F,sizeof Fn); nr=true; run=true; t0=cyc; nreq=0; used=stock=0; }
    step(); run=t->busy; for(int i=0;i<10*7296;i++) tick(); }
  printf("TOTAL wrong: cells %llu, light words %llu of %llu, picture channels %llu\n",(unsigned long long)badraw,(unsigned long long)badF,(unsigned long long)checked,(unsigned long long)badpx); t->final(); return badraw||badF||badpx||!checked; }
