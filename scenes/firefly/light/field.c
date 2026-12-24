// the light of one photograph on the pixels of another. SPDX-License-Identifier: GPL-3.0-only
#include "../../../emulator/core/light.c"
void marks(const uint8_t*label,const uint8_t*table,uint8_t*mark){light_t*l=light_new();memcpy(l->table,table,132);for(int i=0;i<LIGHT_PIXELS;i++)mark[i]=find_mark(l,label[i]);light_free(l);}
void field(const uint16_t*px,const uint8_t*mark,const uint8_t*amb,float*F){light_t*l=light_new();memcpy(l->px,px,sizeof l->px);memcpy(l->mark,mark,sizeof l->mark);l->table[LIGHT_CONTROL-LIGHT_FIRST]=3;collect(l);l->stage=0;run_stages(l,STAGES);const field_t*f=&l->next;
  for(int y=0;y<144;y++)for(int x=0;x<160;x++){int cx=x>>1,cy=y>>1,ox=(x&1)?(cx<79?cx+1:cx):(cx?cx-1:0),oy=(y&1)?(cy<71?cy+1:cy):(cy?cy-1:0);
    for(int q=0;q<3;q++){const uint16_t(*s)[CW]=f->c[q];F[(y*160+x)*3+q]=(s[cy][cx]*9.f+s[cy][ox]*3.f+s[oy][cx]*3.f+s[oy][ox])/16.f+amb[y*3+q]*4.f;}}light_free(l);}
// smooth picture, 0 to 1, without the live light's own dots
void paint(const uint16_t*px,const uint8_t*mark,const float*F,float*o){for(int i=0;i<LIGHT_PIXELS;i++)for(int q=0;q<3;q++){float v=mark[i]==15?1024.f:F[i*3+q]+(mark[i]>>4?1024.f:0);float c=(px[i]>>(5*q)&31)/31.f*powf(v/1024.f,1/2.2f);o[i*3+q]=c>1?1:c;}}
