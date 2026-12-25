// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// light.c against the exact model the chip was checked with (uc.h): random and made-up pictures, bit for bit
#include "uc.h"
#include "light.h"
#include <cstdio>
#include <cstdlib>
#include <chrono>
#include <vector>
static uint16_t px[23040]; static uint8_t tag[23040], out[69120], ref[69120]; static uc::Mem M; static uc::Regs R;
static uint32_t rnd(){ static uint64_t s=88172645463325252ull; s^=s<<13; s^=s>>7; s^=s<<17; return (uint32_t)(s>>16); }
static void scene(int k){ uint8_t*r=(uint8_t*)&R; for(int i=0;i<64;i++) r[i]=rnd()%3?rnd()&0xf0:rnd(); r+=64; int kind=k%8; for(int i=0;i<64;i++) switch(kind){ case 0: r[i]=rnd(); break; case 1: r[i]=rnd()%8?rnd()&15:rnd(); break; case 2: r[i]=0xf0; break; case 3: r[i]=rnd()%3?0:rnd()&0xf0; break; case 4: r[i]=(rnd()%4)?0:0x10|(rnd()&1); break; case 5: r[i]=rnd()%2?0xff:0x0f; break; case 6: r[i]=rnd()&0x11; break; default: r[i]=rnd()%16?0:rnd(); }
  for(int i=64;i<67;i++) r[i]=kind==2?255:rnd()%3?rnd()&63:rnd();
  r[67]=1|(rnd()&2); for(int i=0;i<64;i++) if(rnd()%16==0) r[i]=0x0f;
  if(k%3==0) for(int i=0;i<23040;i++){ px[i]=rnd()&0x7fff; tag[i]=rnd()&127; }
  else if(k%3==1){ int bw=1+rnd()%40,bh=1+rnd()%40; uint32_t s=rnd(); for(int i=0;i<23040;i++){ uint32_t h=((i%160)/bw*7919u+(i/160)/bh*104729u+s)*2654435761u; tag[i]=(h>>20)&127; px[i]=(h>>5)&0x7fff; } }
  else { for(int i=0;i<23040;i++){ tag[i]=0; px[i]=0x7fff; } for(int n=0;n<1+(int)(rnd()%60);n++){ int i=rnd()%23040; tag[i]=rnd()&127; px[i]=rnd()&0x7fff; } if(rnd()%2) r[0]=rnd()&15; } }
int main(int c,char**v){ int n=c>1?atoi(v[1]):300; uc::init(); light_t*l=light_new(); long bad=0; double a=0,b=0;
  for(int k=0;k<n;k++){ scene(k); for(int i=0;i<132;i++) light_write(l,0x40+i,((uint8_t*)&R)[i]); for(int i=0;i<23040;i++) light_pixel(l,i,px[i],tag[i]);
    auto t0=std::chrono::steady_clock::now(); light_settle(l,out); auto t1=std::chrono::steady_clock::now(); uc::capture(px,tag,R,M.raw); uc::light(M); uc::compose(px,tag,R,M.F,ref); auto t2=std::chrono::steady_clock::now();
    a+=std::chrono::duration<double,std::milli>(t1-t0).count(); b+=std::chrono::duration<double,std::milli>(t2-t1).count();
    long d=0; for(int i=0;i<69120;i++) d+=out[i]!=ref[i]; if(d){ bad++; if(bad<8) printf("scene %d (kind %d, %d): %ld wrong channels\n",k,k%8,k%3,d); } }
  printf("%d scenes, %ld with any wrong pixel. light.c %.2f ms a picture, uc.h %.2f ms\n",n,bad,a/n,b/n); light_free(l); return bad!=0; }
