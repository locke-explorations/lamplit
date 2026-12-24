// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The same as run.js for a second emulator, Gambatte: gambatte_run rom refreshes out "from-to:KEY,..." cgb|agb
#include "gambatte.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <string>
#include <fstream>
#include <iterator>
using namespace gambatte;
static unsigned keys(void*p){ return *(unsigned*)p; }
int main(int c,char**v){ GB gb; std::ifstream f(v[1],std::ios::binary); std::vector<char> rom((std::istreambuf_iterator<char>(f)),std::istreambuf_iterator<char>()); unsigned fl=GB::CGB_MODE|GB::NO_BIOS|GB::READONLY_SAV; if(c>5&&!strcmp(v[5],"agb")) fl|=GB::GBA_FLAG;
  if(gb.load(rom.data(),rom.size(),fl)) return 1; static unsigned lut[32768]; for(int i=0;i<32768;i++) lut[i]=(i&31)|(i>>5&31)<<8|(i>>10&31)<<16; gb.setCgbPalette(lut); unsigned k=0; gb.setInputGetter(keys,&k); int n=atoi(v[2]); FILE*o=fopen(v[3],"wb");
  struct K{int a,b;unsigned k;}; std::vector<K> ks; static const char*N[]={"A","B","SELECT","START","RIGHT","LEFT","UP","DOWN"}; for(char*p=strtok(v[4],",");p;p=strtok(0,",")){ K q; char s[16]; if(sscanf(p,"%d-%d:%15s",&q.a,&q.b,s)==3){ q.k=0; for(int i=0;i<8;i++) if(!strcmp(s,N[i])) q.k=1u<<i; ks.push_back(q); } }
  static uint_least32_t pix[160*144],au[(35112+2064)*2]; for(int fr=0;fr<n;){ std::size_t sm=35112; if(gb.runFor(pix,160,au,sm)<0) continue; for(int i=0;i<160*144;i++) fwrite(&pix[i],1,3,o); for(int i=0;i<160;i++) fputc(gb.externalRead(0xFE00+i),o); for(int i=0;i<128;i++) fputc(gb.externalRead(0xFF80+i),o); fr++; k=0; for(auto&q:ks) if(fr>=q.a&&fr<q.b) k|=q.k; }
  fclose(o); }
