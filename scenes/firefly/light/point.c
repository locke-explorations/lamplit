// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// the light of one small lamp at (sx,sy), soft shadows. pass: how much light one dot lets through
#include <math.h>
#include <string.h>
#define W 160
#define H 144
static float ray(const float*pass,float x,float y,float sx,float sy){float dx=sx-x,dy=sy-y,d=sqrtf(dx*dx+dy*dy),t=1;int n=(int)(d*1.0f);if(n<1)return 1;dx/=n;dy/=n;x+=dx*.5f;y+=dy*.5f;for(int i=0;i<n;i++,x+=dx,y+=dy){int X=(int)(x+.5f),Y=(int)(y+.5f);if(X<0||Y<0||X>=W||Y>=H)continue;t*=pass[Y*W+X];if(t<.004f)return 0;}return t;}
void point(const float*pass,float sx,float sy,float rad,float*out){static const float o[12][2]={{0,.35},{.35,0},{-.35,0},{0,-.35},{.9,.2},{-.9,-.2},{.2,-.9},{-.2,.9},{.62,.68},{-.62,-.68},{.68,-.62},{-.68,.62}};
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){float s=0;for(int k=0;k<12;k++){float ax=sx+o[k][0]*rad,ay=sy+o[k][1]*rad,d=sqrtf((ax-x)*(ax-x)+(ay-y)*(ay-y)+6.f);s+=ray(pass,x,y,ax,ay)/d*expf(-d/70.f);}out[y*W+x]=s/12;}}
