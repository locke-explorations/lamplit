// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The light field alone, from colors, marks and the air's light of every line
#include "light.c"
void field(const uint16_t *px,const uint8_t *mark,const uint8_t *amb /*144x3*/,float *M /*144x160x3*/,int own){
  light_t*l=light_new();memcpy(l->px,px,sizeof l->px);memcpy(l->mark,mark,sizeof l->mark);l->table[LIGHT_CONTROL-LIGHT_FIRST]=3;collect(l);l->stage=0;run_stages(l,STAGES);const field_t*f=&l->next;
  for(int y=0;y<144;y++)for(int x=0;x<160;x++){int cx=x>>1,cy=y>>1,ox=(x&1)?(cx<79?cx+1:cx):(cx?cx-1:0),oy=(y&1)?(cy<71?cy+1:cy):(cy?cy-1:0);
    for(int q=0;q<3;q++){const uint16_t(*s)[CW]=f->c[q];uint32_t v=(s[cy][cx]*9u+s[cy][ox]*3u+s[oy][cx]*3u+s[oy][ox])>>4;v=clip16(v+amb[y*3+q]*4+(own&&mark[y*160+x]>>4?1024:0));M[(y*160+x)*3+q]=brightness(v)/256.f;}}
  light_free(l);}
void air(const uint8_t *amb,int n,float*M){make_tables();for(int i=0;i<n;i++)M[i]=brightness(amb[i]*4)/256.f;}
