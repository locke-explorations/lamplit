// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// light.c against the pictures that came out of the simulated chip itself (ChromatiX with the light block, format 1).
// Each record: 69120 bytes chip output (6-bit RGB), 46080 colors as drawn, 23040 labels, 132 table, 4 clocks since the last picture
#include "light.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
int main(int c,char**v){ if(c<2) return 2; int fault=c>2?atoi(v[2]):0; FILE*f=fopen(v[1],"rb"); if(!f) return 2; std::vector<uint8_t> r(138376); light_t*l=light_new(); long n=0,lit=0,bad=0,wrong=0,first=-1,last=-1;
  while(fread(r.data(),1,r.size(),f)==r.size()){ const uint8_t*out=&r[0]; const uint16_t*px=(const uint16_t*)&r[69120]; const uint8_t*tag=&r[115200],*tab=&r[138240]; uint32_t clk; memcpy(&clk,&r[138372],4);
    light_load_table(l,tab,132); /* written in vertical blank, so it is in place when the light starts */ if(fault==2&&n==40) light_write(l,0xC0,tab[128]+1); light_next(l,fault==3?clk/2:clk);
    for(int i=0;i<23040;i++) light_pixel(l,i,px[i],tag[i]^(fault==1&&i==11600));
    light_vblank(l); long d=0; const uint8_t*got=light_picture(l); for(int i=0;i<69120;i++) d+=got[i]!=out[i];
    if(tab[131]&1) lit++;
    if(d){ bad++; wrong+=d; if(first<0) first=n; last=n; } n++; }
  printf("%s fault %d: %ld pictures, %ld with the light on, %ld with any wrong pixel (%ld values, records %ld to %ld)\n",v[1],fault,n,lit,bad,wrong,first,last); fclose(f); light_free(l); return (!n || (fault ? !bad : bad != 0)); }
