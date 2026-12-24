// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The picture to match, and how much each spot counts: open sky a lot, busy leaves little, because the eye finds squares in calm areas.
#ifndef WMIN
#define WMIN .05f
#endif
#include <cmath>
#include <algorithm>
static void prep(const unsigned char*in,const float*WT,float (*T)[160][3],float (*WG)[160]){
  static thread_local float B[144][160][3];auto cl=[](int v,int m){return v<0?0:v>m?m:v;};
  for(int y=0;y<144;y++)for(int x=0;x<160;x++)for(int q=0;q<3;q++){float s=0,t=0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){float w=(2-abs(j))*(2-abs(i));s+=w*in[(cl(y+j,143)*160+cl(x+i,159))*3+q];t+=w;}B[y][x][q]=s/t;}
  for(int y=0;y<144;y++)for(int x=0;x<160;x++){float a=0;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++)for(int q=0;q<3;q++){float d=B[cl(y+j,143)][cl(x+i,159)][q]-B[y][x][q];a+=d*d;}a=sqrtf(a/75);float m=1/(1+(a/7)*(a/7));WG[y][x]=std::max(WMIN,m);
    for(int q=0;q<3;q++)T[y][x][q]=(in[(y*160+x)*3+q]*(1-m)+B[y][x][q]*m)/255.f*WT[q];}
}
