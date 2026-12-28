// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The cartridge in SameBoy with the light built in, against uc.h (the chip's exact model) and the chip's timing written out again here
#include "uc.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <string>
extern "C" { struct machine_t; machine_t*lc_new(bool,unsigned); void lc_free(machine_t*); void lc_load(machine_t*,const uint8_t*,size_t); void lc_keys(machine_t*,unsigned); unsigned lc_frame(machine_t*); uint32_t*lc_screen(machine_t*); bool lc_is_lit(machine_t*); const uint16_t*lc_pixels(machine_t*); const uint8_t*lc_labels(machine_t*); const uint8_t*lc_table(machine_t*); const uint8_t*lc_picture(machine_t*); bool lc_set_table(machine_t*,const uint8_t*,size_t); size_t lc_state_size(machine_t*); void lc_save_state(machine_t*,uint8_t*); int lc_load_state(machine_t*,const uint8_t*,size_t); }
static std::vector<uint8_t> file(const char*n){ FILE*f=fopen(n,"rb"); std::vector<uint8_t> v; if(!f) return v; int c; while((c=fgetc(f))!=EOF) v.push_back(c); fclose(f); return v; }
// The chip starts its light at line 0 if it is idle and the switch is on, with the picture just shown. A light picture takes 29.76 ms, so finished light is taken up two pictures later.
// When the LCD has been off, the chip may start on either of two pictures. Both are followed here, and one of them has to fit from then on (which one is checked against the chip itself, in test_direct.py)
struct Chip { uint32_t shown[72][80],next[72][80]; int wait; bool have,fits;
  void start(const uint16_t*px,const uint8_t*tag,const uc::Regs&r,bool on){ static uc::Mem M; if(wait) wait--; if(wait) return; if(have){ memcpy(shown,next,sizeof shown); have=false; } if(on){ uc::capture(px,tag,r,M.raw); uc::light(M); memcpy(next,M.F,sizeof next); have=true; wait=2; } } };
int main(int c,char**v){ if(c<3){ fprintf(stderr,"usage: %s rom.gbc frames [table] [keys] [dump]\n",v[0]); return 2; }
  auto rom=file(v[1]); if(rom.empty()){ fprintf(stderr,"cannot read %s\n",v[1]); return 2; }
  int n=atoi(v[2]); if(n<=0){ fprintf(stderr,"frames must be positive\n"); return 2; }
  auto table=c>3&&*v[3]?file(v[3]):std::vector<uint8_t>(); if(c>3&&*v[3]&&table.empty()){ fprintf(stderr,"cannot read %s\n",v[3]); return 2; }
  const char*keys=c>4?v[4]:""; const char*dump=c>5&&*v[5]?v[5]:0; FILE*df=dump?fopen(dump,"wb"):0; if(dump&&!df){ fprintf(stderr,"cannot open %s\n",dump); return 2; }
  machine_t*m=lc_new(true,48000); if(!m){ if(df) fclose(df); return 2; }
  if(table.size()&&!lc_set_table(m,table.data(),table.size())){ if(df) fclose(df); lc_free(m); return 2; }
  lc_load(m,rom.data(),rom.size()); uc::init();
  static Chip chip[2]; static uint8_t ref[69120]; static uint16_t ppx[23040]; static uint8_t ptag[23040]; uc::Regs prev; memset(&prev,0,sizeof prev); long checked=0,bad=0,odd=0,skipped=0,offs=0; int since=0;
  for(int f=0;f<n;f++){ const char*p=keys; int k=0; while(*p){ int a,b,x; if(sscanf(p,"%d-%d:%x",&a,&b,&x)==3&&f>=a&&f<b) k=x; p=strchr(p,','); if(!p) break; p++; } lc_keys(m,k);
    unsigned type=lc_frame(m); const uint16_t*px=lc_pixels(m); const uint8_t*tag=lc_labels(m),*got=lc_picture(m); uc::Regs r; memcpy(&r,lc_table(m),132); /* these games write the table between pictures, so it holds for the whole picture just drawn */ bool on=r.ctl&1;
    if(type){ if(since){ offs++; } since=0; for(int q=0;q<2;q++){ chip[q].wait=0; chip[q].fits=true; if(on){ chip[q].start(px,tag,r,true); chip[q].wait=1+q; } } }
    else { if(since) for(auto&h:chip) h.start(ppx,ptag,prev,on); since++; }
    if(type==0&&(on||lc_is_lit(m))){ if(since<=6) skipped++; else { checked++; bool any=false; for(auto&h:chip) if(h.fits){ uc::compose(px,tag,r,h.shown,ref); if(memcmp(got,ref,69120)) h.fits=false; else any=true; } if(!any) bad++; }
      const uint32_t*s=lc_screen(m); for(int i=0;i<23040;i++) for(int q=0;q<3;q++){ int g=(s[i]>>(8*q))&255,w=got[3*i+q]; if(g!=((w<<2)|(w>>4))) odd++; } }
    if(df){ fwrite(px,2,23040,df); fwrite(tag,1,23040,df); fwrite(&r,1,132,df); fwrite(got,1,69120,df); }
    memcpy(ppx,px,sizeof ppx); memcpy(ptag,tag,sizeof ptag); prev=r; }
  if(df) fclose(df);
  lc_free(m);
  printf("%s: %d pictures, %ld compared, %ld with any wrong pixel, %ld not judged (just after the LCD was off, %ld times), %ld screen colors off\n",v[1],n,checked,bad,skipped,offs,odd); return bad||odd||!checked; }
