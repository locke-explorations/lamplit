// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// light.c against the exact model the chip was checked with (uc.h): random and made-up pictures, bit for bit
#include "uc.h"
#include "light.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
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
static bool unit_tests(){
  uint8_t full[LIGHT_TABLE_SIZE], short_tab[LIGHT_SHORT_TABLE_SIZE];
  memset(full, 0x55, sizeof full); full[131] = 3;
  memset(short_tab, 0x21, sizeof short_tab); short_tab[67] = 1;
  // NULL safety across every public API call
  if(light_load_table(NULL, full, sizeof full)) return false;
  if(light_load_table(NULL, NULL, sizeof full)) return false;
  light_reset(NULL); light_free(NULL); light_write(NULL, LIGHT_CONTROL, 1);
  light_pixel(NULL, 0, 0x7fff, 0); light_blank(NULL, 0x7fff); light_vblank(NULL); light_next(NULL, 100);
  light_settle(NULL, out);
  if(light_table(NULL) || light_picture(NULL) || light_plain(NULL) || light_labels(NULL) || light_is_lit(NULL)) return false;

  light_t *l = light_new(); if(!l) return false;
  if(light_load_table(l, NULL, sizeof full)) { light_free(l); return false; }
  if(light_load_table(l, full, 10)) { light_free(l); return false; }
  light_settle(l, NULL); // must be a safe no-op

  // Full table followed by short table clears the second set (40..7F)
  if(!light_load_table(l, full, sizeof full)) { light_free(l); return false; }
  if(light_table(l)[0] != 0x55 || light_table(l)[131] != 3) { light_free(l); return false; }
  if(!light_load_table(l, short_tab, sizeof short_tab)) { light_free(l); return false; }
  for(int i=0;i<64;i++) if(light_table(l)[i] != 0) { light_free(l); return false; }
  if(light_table(l)[64] != 0x21 || light_table(l)[131] != 1) { light_free(l); return false; }

  // Regression: light_blank() must clear pending l->lit from an aborted partial lit frame
  light_reset(l);
  light_write(l, LIGHT_CONTROL, 1);
  for(unsigned i=0;i<320;i++) light_pixel(l, i, 0x7fff, 0);
  light_write(l, LIGHT_CONTROL, 0); // catches up 0..320 with light on (sets l->lit = true), then switches light off
  light_blank(l, 0x7fff);           // replaces the whole picture while light is off
  light_vblank(l);
  if(light_is_lit(l)) { fprintf(stderr, "unit_tests: light_is_lit stayed true after light_blank with light off\n"); light_free(l); return false; }

  // Positive case: light_blank() while light is ON still reports lit after vblank
  light_write(l, LIGHT_CONTROL, 1);
  light_blank(l, 0x7fff);
  light_vblank(l);
  if(!light_is_lit(l)) { fprintf(stderr, "unit_tests: light_is_lit false after light_blank with light on\n"); light_free(l); return false; }

  // light_settle() must not disturb host state, and works identically across fresh instances (static const tables)
  uint8_t out_a[69120], out_b[69120];
  light_load_table(l, full, sizeof full);
  for(unsigned i=0;i<LIGHT_PIXELS;i++) light_pixel(l, i, (uint16_t)(i & 0x7fff), (uint8_t)(i & 127));
  light_vblank(l);
  bool lit_before = light_is_lit(l);
  light_settle(l, out_a);
  if(light_is_lit(l) != lit_before) { light_free(l); return false; }
  light_t *l2 = light_new(); if(!l2) { light_free(l); return false; }
  light_load_table(l2, full, sizeof full);
  for(unsigned i=0;i<LIGHT_PIXELS;i++) light_pixel(l2, i, (uint16_t)(i & 0x7fff), (uint8_t)(i & 127));
  light_settle(l2, out_b);
  bool same = memcmp(out_a, out_b, sizeof out_a) == 0;
  light_free(l2); light_free(l);
  if(!same) { fprintf(stderr, "unit_tests: light_settle differed between instances\n"); return false; }
  return true;
}
int main(int c,char**v){ int n=c>1?atoi(v[1]):300; uc::init();
  if(!unit_tests()){ fprintf(stderr, "unit_tests failed\n"); return 1; }
  light_t*l=light_new(); long bad=0; double a=0,b=0;
  for(int k=0;k<n;k++){ scene(k); for(int i=0;i<132;i++) light_write(l,0x40+i,((uint8_t*)&R)[i]); for(int i=0;i<23040;i++) light_pixel(l,i,px[i],tag[i]);
    auto t0=std::chrono::steady_clock::now(); light_settle(l,out); auto t1=std::chrono::steady_clock::now(); uc::capture(px,tag,R,M.raw); uc::light(M); uc::compose(px,tag,R,M.F,ref); auto t2=std::chrono::steady_clock::now();
    a+=std::chrono::duration<double,std::milli>(t1-t0).count(); b+=std::chrono::duration<double,std::milli>(t2-t1).count();
    long d=0; for(int i=0;i<69120;i++) d+=out[i]!=ref[i]; if(d){ bad++; if(bad<8) printf("scene %d (kind %d, %d): %ld wrong channels\n",k,k%8,k%3,d); } }
  printf("%d scenes, %ld with any wrong pixel. light.c %.2f ms a picture, uc.h %.2f ms\n",n,bad,a/n,b/n); light_free(l); return bad!=0; }
