// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// A cartridge on the console's Game Boy core, light part switched off: writes the colors the core sends to the screen, 160x144x3, 5 bits each, plus 288 empty bytes
#include "Vsim_top.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <cstdint>
int main(int c,char**v){ Verilated::commandArgs(c,v); static uint8_t rom[1<<23]; FILE*f=fopen(v[1],"rb"); fread(rom,1,sizeof rom,f); fclose(f); int nf=atoi(v[2]); FILE*o=fopen(v[3],"wb"); const char*keys=c>4?v[4]:""; auto held=[&](int fr){ int k=0; for(const char*p=keys;*p;){ int x,y,b,m=0; if(sscanf(p,"%d:%d:%d%n",&x,&y,&b,&m)<3) break; if(fr>=x&&fr<y) k|=1<<b; p+=m; if(*p==',') p++; } return k; };
  Vsim_top*t=new Vsim_top; static uint8_t out[69120+288]; uint64_t cyc=0; int fr=0,n=0; bool vs=false; int bk=1; t->reset_n=0; uint32_t last=0;
  while(fr<nf){ if(cyc==400) t->reset_n=1; t->clk=0; if((cyc&3)==2) t->hclk=0; if(cyc&1) t->pclk=0; t->eval();
    if(t->rom_wr&&(t->rom_a>>12)==2) bk=(bk&256)|t->rom_w; if(t->rom_wr&&(t->rom_a>>12)==3) bk=(bk&255)|(t->rom_w&1)<<8; t->rom_d=(t->rom_a<0x4000)?rom[t->rom_a]:(t->rom_a<0x8000)?rom[(bk<<14|(t->rom_a&0x3fff))&0x3fffff]:0xff; t->eval();
    if((cyc&3)==0&&t->px_v&&n<23040){ int p=t->px_c; out[n*3]=p&31; out[n*3+1]=p>>5&31; out[n*3+2]=p>>10&31; if(++n==18000) t->btn=held(fr+1); }
    t->clk=1; if((cyc&3)==0) t->hclk=1; if(!(cyc&1)) t->pclk=1; t->eval(); cyc++;
    if(t->vsync&&!vs){ if(n==23040){ fwrite(out,1,sizeof out,o); fflush(o); } fr++; n=0; } vs=t->vsync; }
  return 0; }
