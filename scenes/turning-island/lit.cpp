// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Paints one moment of the island's year with the light worked out in full: sun and moon with real shadows through the stack,
// light from the sky, light through leaves, lit windows and a lantern, clouds, rays, and a lake that mirrors it all.
// lit out.rgb first step count [threads]      (one picture is 160 x 144 x 3 bytes; the year has NV pictures and two turns)
// out.rgb.meta gets 4 bytes a picture: the first line of open water, the top of the chimney (x, y), where its smoke is in view
#include "model.h"
#include "year.h"
#include <cstdio>
#include <thread>
#include <string>
#include <atomic>
struct F3{ float x,y,z; }; static F3 operator+(F3 a,F3 b){return{a.x+b.x,a.y+b.y,a.z+b.z};} static F3 operator-(F3 a,F3 b){return{a.x-b.x,a.y-b.y,a.z-b.z};} static F3 operator*(F3 a,float k){return{a.x*k,a.y*k,a.z*k};} static F3 operator*(F3 a,F3 b){return{a.x*b.x,a.y*b.y,a.z*b.z};}
static F3 mix(F3 a,F3 b,float t){ return a+(b-a)*t; } static float dot(F3 a,F3 b){return a.x*b.x+a.y*b.y+a.z*b.z;} static float sat(float x){return x<0?0:x>1?1:x;} static float ss(float a,float b,float x){ x=sat((x-a)/(b-a)); return x*x*(3-2*x); } static F3 norm(F3 a){ return a*(1/sqrtf(dot(a,a)+1e-9f)); }
static F3 scr(F3 a,F3 b){ return {1-(1-std::min(a.x,1.f))*(1-std::min(b.x,1.f)),1-(1-std::min(a.y,1.f))*(1-std::min(b.y,1.f)),1-(1-std::min(a.z,1.f))*(1-std::min(b.z,1.f))}; }
static const float F=146,R=164,E=55,YH=50; enum { W=160,H=144,SS=3 };
// ---- the day that is spread over the year
struct Key{ float s,az,el; F3 sun; float sp; F3 zen,mid,hor; F3 amb,low; F3 glow; float gs; F3 cl,cs; float cc,rays; };
#define C8(r,g,b) {r/255.f,g/255.f,b/255.f}
static const Key KEY[]={ // time, sun's side and height, its light, its power; sky at the top, middle, bottom; light from the sky and from below; glow round the sun; clouds lit and in shade, how many; rays
 {-.075f,-17,-7, {1.f,.55f,.42f},.00f, C8(20,26,74),C8(70,60,130),C8(214,120,128), {.30f,.30f,.52f},{.14f,.13f,.24f}, {1.f,.50f,.42f},.45f, C8(236,132,150),C8(84,70,140),.30f,.0f},
 {-.03f,-16,1.2f, {1.f,.58f,.42f},.80f, C8(66,86,176),C8(190,134,190),C8(255,176,140), {.44f,.40f,.58f},{.24f,.20f,.28f}, {1.f,.62f,.42f},1.f, C8(255,186,176),C8(150,116,182),.55f,.8f},
 {.03f,-14,8.5f, {1.f,.80f,.60f},1.05f, C8(76,124,214),C8(160,172,232),C8(255,214,184), {.50f,.50f,.62f},{.30f,.27f,.27f}, {1.f,.82f,.58f},.95f, C8(255,232,220),C8(176,164,214),.60f,.8f},
 {.10f,-42,24, {1.f,.93f,.80f},1.10f, C8(52,116,220),C8(116,172,242),C8(206,226,246), {.50f,.55f,.66f},{.30f,.30f,.26f}, {1.f,.95f,.82f},.4f, C8(255,252,246),C8(170,190,230),.55f,.2f},
 {.20f,-125,48, {1.f,.95f,.84f},.98f, C8(36,98,212),C8(88,158,242),C8(184,220,248), {.48f,.55f,.68f},{.28f,.30f,.24f}, {1.f,.97f,.88f},.0f, C8(255,255,252),C8(160,190,234),.62f,.0f},
 {.27f,-180,58, {1.f,.95f,.85f},.98f, C8(30,92,208),C8(80,152,240),C8(176,216,248), {.48f,.55f,.68f},{.28f,.30f,.24f}, {1.f,.97f,.88f},.0f, C8(255,255,252),C8(156,188,234),.62f,.0f},
 {.35f,-255,46, {1.f,.92f,.76f},1.04f, C8(38,96,206),C8(100,158,232),C8(206,220,232), {.48f,.52f,.64f},{.29f,.28f,.23f}, {1.f,.93f,.76f},.0f, C8(255,250,238),C8(168,182,222),.55f,.0f},
 {.42f,-318,25, {1.f,.84f,.58f},1.18f, C8(58,100,198),C8(146,162,212),C8(252,216,168), {.46f,.45f,.58f},{.29f,.24f,.22f}, {1.f,.82f,.52f},.6f, C8(255,232,200),C8(170,156,204),.55f,.5f},
 {.485f,-346,10, {1.f,.66f,.34f},1.28f, C8(82,92,190),C8(206,146,186),C8(255,188,118), {.44f,.38f,.56f},{.28f,.20f,.24f}, {1.f,.68f,.34f},1.05f, C8(255,196,172),C8(168,122,190),.60f,1.f},
 {.535f,-348.3f,4.2f, {1.f,.50f,.26f},1.30f, C8(96,82,190),C8(246,128,188),C8(255,164,104), {.46f,.33f,.56f},{.28f,.16f,.26f}, {1.f,.55f,.30f},1.2f, C8(255,170,190),C8(172,104,196),.66f,1.f},
 {.575f,-348.6f,.4f, {1.f,.38f,.24f},1.05f, C8(74,62,166),C8(232,96,170),C8(255,128,92), {.40f,.27f,.52f},{.24f,.13f,.25f}, {1.f,.42f,.30f},1.1f, C8(255,130,168),C8(130,76,178),.66f,.9f},
 {.615f,-348.8f,-4.5f,{1.f,.34f,.30f},.10f, C8(38,38,118),C8(130,62,146),C8(240,100,104), {.30f,.24f,.48f},{.16f,.11f,.23f}, {1.f,.34f,.34f},.7f, C8(226,92,146),C8(74,50,136),.55f,.3f},
 {.67f,-349,-14,{1.f,.34f,.30f},.0f, C8(12,18,64),C8(34,34,96),C8(98,62,122), {.20f,.22f,.42f},{.10f,.10f,.20f}, {.8f,.3f,.4f},.2f, C8(76,60,126),C8(28,30,84),.25f,.0f},
 {.74f,-349,-30,{1.f,.34f,.30f},.0f, C8(6,12,44),C8(14,28,74),C8(46,62,116), {.17f,.21f,.40f},{.09f,.10f,.19f}, {.4f,.5f,.8f},.0f, C8(50,64,120),C8(16,26,70),.0f,.0f},
 {.86f,-360,-30,{1.f,.34f,.30f},.0f, C8(6,12,46),C8(16,30,80),C8(50,64,124), {.17f,.21f,.40f},{.09f,.10f,.19f}, {.4f,.5f,.8f},.0f, C8(56,66,124),C8(18,28,76),.0f,.0f},
 {.925f,-377,-7, {1.f,.55f,.42f},.00f, C8(20,26,74),C8(70,60,130),C8(214,120,128), {.30f,.30f,.52f},{.14f,.13f,.24f}, {1.f,.50f,.42f},.45f, C8(236,132,150),C8(84,70,140),.30f,.0f}};
struct Day{ Key k; F3 sd,md; float sx,sy,mx,my,moon,night,stars; };
static Day day(float s){ if(s>=.925f) s-=1; int n=sizeof KEY/sizeof*KEY,i=0; while(i<n-2&&s>=KEY[i+1].s) i++; const Key&a=KEY[i],&b=KEY[i+1]; float t=sat((s-a.s)/(b.s-a.s)); Day d; float*o=(float*)&d.k; const float*p=(const float*)&a,*q=(const float*)&b; for(size_t j=0;j<sizeof(Key)/4;j++) o[j]=p[j]+(q[j]-p[j])*t; d.k.s=s;
  float az=d.k.az*M_PI/180,el=d.k.el*M_PI/180; d.sd={cosf(el)*sinf(az),cosf(el)*cosf(az),sinf(el)}; if(cosf(az)>.3f){ d.sx=80+F*tanf(az); d.sy=YH-F*tanf(el)/cosf(az); } else { d.sx=-400; d.sy=-400; }
  float m=(s-.66f)/(.90f-.66f); d.moon=ss(.655f,.71f,s)*(1-ss(.87f,.915f,s)); d.mx=128-50*m; d.my=17+68*(m-.52f)*(m-.52f)*2.0f; float maz=atanf((d.mx-80)/F),mel=atanf((YH-d.my)/F); d.md=norm({cosf(mel)*sinf(maz)-.35f,cosf(mel)*cosf(maz)*.35f,sinf(mel)+.55f}); // the moon's light comes a little more from above, or the snow stays dark
  d.night=ss(.520f,.61f,s)*(1-ss(.93f,.985f,s<0?s+1:s)); if(s<0&&s>-.5f) d.night=1-ss(-.07f,-.015f,s); d.stars=ss(.63f,.70f,s)*(1-ss(.885f,.925f,s)); if(s<0) d.stars=0; return d; }
// ---- colors of things through the year
struct CK{ float t; float r,g,b; }; template<int n> static F3 cyc(const CK(&k)[n],float t){ t-=floorf(t); int i=0; while(i<n&&k[i].t<=t) i++; CK a=k[(i+n-1)%n],b=k[i%n]; float ta=i?a.t:a.t-1,tb=i<n?b.t:b.t+1,u=(t-ta)/(tb-ta+1e-9f); return F3{a.r+(b.r-a.r)*u,a.g+(b.g-a.g)*u,a.b+(b.b-a.b)*u}*(1/31.f); }
static const CK LA[]={{.02f,31,15,21},{.105f,31,18,23},{.15f,17,23,9},{.32f,12,20,6},{.42f,20,19,5},{.48f,30,16,4},{.54f,30,11,3},{.64f,25,8,4},{.72f,20,8,5},{.94f,27,13,17}},LB[]={{.02f,22,28,10},{.12f,18,26,8},{.32f,15,23,7},{.40f,27,26,7},{.50f,31,22,5},{.60f,29,17,5},{.70f,22,13,6},{.94f,20,26,10}},
 GA[]={{0,10,15,6},{.25f,6,14,5},{.42f,10,13,5},{.5f,13,12,5},{.68f,12,11,7},{.76f,20,22,27},{.88f,20,22,27},{.95f,11,14,8}},GB_[]={{0,16,23,8},{.25f,10,20,6},{.42f,15,19,6},{.5f,18,17,6},{.68f,17,15,9},{.76f,25,27,30},{.88f,25,27,30},{.95f,16,20,10}},GC[]={{0,23,29,11},{.25f,16,25,8},{.42f,22,24,8},{.5f,25,22,8},{.68f,23,20,12},{.76f,29,30,31},{.88f,29,30,31},{.95f,23,26,14}},
 FL[]={{0,31,22,28},{.2f,31,28,16},{.35f,22,14,31},{.5f,18,14,31},{.66f,17,15,20},{.76f,27,28,31},{.9f,27,28,31}},PA[]={{0,25,20,13},{.66f,24,19,13},{.76f,27,27,29},{.88f,27,27,29},{.94f,24,20,14}},SP[]={{0,10,19,9},{.5f,9,16,8},{.68f,9,15,9},{.77f,20,25,26},{.88f,20,25,26},{.95f,10,17,10}},RO[]={{0,25,10,8},{.68f,24,10,9},{.77f,28,29,31},{.88f,28,29,31},{.95f,24,11,9}},
 FA[]={{0,14,20,12},{.3f,10,17,10},{.5f,24,13,9},{.7f,17,12,12},{.8f,18,19,24},{.92f,16,17,17}},FB[]={{0,23,25,15},{.3f,17,23,12},{.5f,30,20,9},{.7f,21,16,15},{.8f,26,27,30},{.92f,22,22,20}};
struct Hit{ V v; int x,y,z,face; float d; bool hit; };
template<class T> static void walk(Model&M,F3 o,F3 d,float maxd,T f){ // every cube along a ray (Amanatides and Woo); f returns true to stop
  float t0=0,t1=maxd,O[3]={o.x,o.y,o.z},D[3]={d.x,d.y,d.z},L[3]={N,N,Z}; for(int k=0;k<3;k++){ if(fabsf(D[k])<1e-6f){ if(O[k]<0||O[k]>=L[k]) return; continue; } float a=-O[k]/D[k],b=(L[k]-O[k])/D[k]; if(a>b) std::swap(a,b); t0=std::max(t0,a); t1=std::min(t1,b); } if(t0>=t1) return; t0+=1e-3f;
  int p[3],st[3]; float tm[3],td[3]; for(int k=0;k<3;k++){ p[k]=std::min((int)L[k]-1,std::max(0,(int)floorf(O[k]+D[k]*t0))); st[k]=D[k]>0?1:-1; bool z=fabsf(D[k])<1e-6f; td[k]=z?1e9f:fabsf(1/D[k]); tm[k]=z?1e9f:(p[k]+(D[k]>0)-O[k])/D[k]; }
  int face=2; float t=t0; const int S[3]={1*st[0],N*st[1],N*N*st[2]}; const V*v=&M.at(p[0],p[1],p[2]); while(true){ if(v->m&&f(*v,p,face,t)) return; int k=tm[0]<tm[1]?(tm[0]<tm[2]?0:2):(tm[1]<tm[2]?1:2); t=tm[k]; if(t>t1) return; tm[k]+=td[k]; p[k]+=st[k]; if(p[k]<0||p[k]>=L[k]) return; v+=S[k]; face=k; } }
static Hit march(Model&M,F3 o,F3 d,float maxd){ Hit h; h.hit=false; walk(M,o,d,maxd,[&](const V&v,int*p,int f,float t){ h.hit=true; h.v=v; h.x=p[0]; h.y=p[1]; h.z=p[2]; h.face=f; h.d=t; return true; }); return h; }
static bool leaf(int m){ return m==LEAFA||m==LEAFB||m==BUSH; }
static float through(Model&M,F3 o,F3 d,float maxd,float lt=.80f){ float T=1; walk(M,o,d,maxd,[&](const V&v,int*,int,float){ T*=leaf(v.m)?lt:v.m==SPRUCE?.62f:v.m==FLOWER||v.m==REED?.9f:v.m==LANTERN||v.m==WINDOW?1.f:0.f; return T<.02f; }); return T<.02f?0:T; }
struct Lamp{ F3 p,n,c; float r; bool cone; };
struct Scene{ Model*M; Day d; float s,turn; int frame; float ca,sa; std::vector<Lamp> lamps; float cl[H/2+8][W]; float cll[H/2+8][W]; F3 lad;
  F3 toModel(F3 a){ return {ca*a.x+sa*a.y,-sa*a.x+ca*a.y,a.z}; } F3 toCam(F3 a){ return {ca*a.x-sa*a.y,sa*a.x+ca*a.y,a.z}; } };
static uint8_t FARS[64][W]; // far shore: 0 sky, 1 hills, 2 trees, 3 lit trees
static void far_shore(){ for(int x=0;x<W;x++){ float h=3.2f+5.2f*vnoise(x/34.f+3,1.5f,0,71)+1.6f*vnoise(x/9.f,2.5f,0,72)+4.0f*expf(-powf((x-140)/26.f,2))+3.0f*expf(-powf((x-8)/22.f,2)),tr=9.5f*vnoise(x/11.f+5,9.5f,0,73)*sat((fabsf(x-84.f)-22)/16);
    for(int up=0;up<64;up++){ int c=0; if(up<h) c=1; float edge=tr+2.2f*(vnoise(x/2.1f,up/2.1f,3,74)-.5f)*2; if(tr>2.4f&&up<edge&&up>=1) c=vnoise(x/2.6f,up/2.3f,8,75)+.03f*up>.60f?3:2; FARS[up][x]=c; } } }
static float fbm(float x,float y,float z,int s){ return .55f*vnoise(x,y,z,s)+.28f*vnoise(x*2.1f,y*2.1f,z,s+1)+.17f*vnoise(x*4.3f,y*4.3f,z,s+2); }
// clouds: heaps with flat bottoms, drifting. gone at night, so the year can start over there
static void clouds(Scene&S){ float cc=S.d.k.cc; float t=S.frame*.55f; memset(S.cl,0,sizeof S.cl); if(cc<=.01f) return; for(int y=0;y<(int)YH+4;y++)for(int x=0;x<W;x++){ float e=YH-y+1.5f,per=26/(e*.55f+9); float X=(x-80)*per+t*.30f*per,Y=e*.115f; float big=fbm(X/21.f+40,Y*1.0f+3,0,91),puff=1-fabsf(2*fbm(X/7.5f+9,Y*2.6f+5,0,95)-1); float bank=.10f*expf(-powf((e-13)/9,2)); float v=big*.74f+puff*.26f+bank-(.80f-.40f*cc)+.02f; S.cl[y][x]=ss(0,.085f,v); }
  for(int y=0;y<(int)YH+4;y++)for(int x=0;x<W;x++){ float dx=S.d.sx-x,dy=S.d.sy-y; if(S.d.sx<-300){ dx=-.5f; dy=-1; } float l=sqrtf(dx*dx+dy*dy)+1; dx/=l; dy/=l; float th=0; for(int k=1;k<=6;k++){ int xx=lrintf(x+dx*k*1.3f),yy=lrintf(y+dy*k*1.1f); if(xx>=0&&yy>=0&&xx<W&&yy<(int)YH+4) th+=S.cl[yy][xx]; else th+=.35f; } S.cll[y][x]=1-ss(.5f,5.6f,th); } }
static F3 grad(const Scene&S,float e){ float t=sat(e/50); const Key&k=S.d.k; return t<.42f?mix(k.hor,k.mid,powf(t/.42f,.85f)):mix(k.mid,k.zen,ss(0,1,(t-.42f)/.58f)); }
static F3 sky(const Scene&S,float x,float y,bool disk,F3*emit=0){ // y up to the horizon
  const Key&k=S.d.k; F3 c=grad(S,YH-y); float dx=x-S.d.sx,dy=(y-S.d.sy)*1.08f,d=sqrtf(dx*dx+dy*dy); float g=k.gs*(.62f*expf(-d/9)+.50f*expf(-d/30)+.22f*expf(-d/70)); 
  int xi=std::min(W-1,std::max(0,(int)x)),yi=std::min((int)YH+3,std::max(0,(int)y)); float cl=S.cl[yi][xi]; F3 cc=mix(k.cs,k.cl,S.cll[yi][xi]); cc=scr(cc,k.glow*(k.gs*.45f*expf(-d/34)));
  float mdx=x-S.d.mx,mdy=y-S.d.my,md=sqrtf(mdx*mdx+mdy*mdy); if(S.d.moon>0){ c=scr(c,F3{.62f,.72f,1.f}*(S.d.moon*(.42f*expf(-md/7)+.20f*expf(-md/26)))); }
  if(S.d.stars>0&&disk&&y<YH-7){ int q=hash3(xi,yi,7,61)%131; if(q==0){ float tw=.55f+.45f*sinf(S.frame*.55f+(hash3(xi,yi,3)&63)); float b=S.d.stars*tw*(hash3(xi,yi,9)%3==0?1.f:.55f)*ss(8,24,YH-y); c=scr(c,F3{.85f,.92f,1.f}*b); } }
  if(disk){ float r=7.6f; if(d<r&&k.gs>.05f){ F3 dc=mix(F3{1.f,.97f,.80f},F3{1.f,.80f,.42f},ss(12,1,k.el)); c=dc; if(emit)*emit=dc; } else c=scr(c,k.glow*g); if(S.d.moon>0&&md<5.6f){ float cr=vnoise(x/2.2f,y/2.2f,1,66); c=mix(c,F3{.97f,.97f,.90f}*(cr>.62f?.86f:1.f),S.d.moon); } } else c=scr(c,k.glow*g);
  c=mix(c,cc,cl*(d<7.6f&&disk?.35f:.92f)); return c; }
static F3 albedo(const Scene&S,const Hit&h){ const V&v=h.v; float s=S.s,n=rnd01(h.x,h.y,h.z,77); float snow=ss(.68f,.76f,s)*(1-ss(.88f,.94f,s)); switch(v.m){
   case GRASS: { float f=vnoise(h.x/9.f,h.y/9.f,0,12)*.8f+.25f*vnoise(h.x/2.6f,h.y/2.6f,0,13); return f<.30f?cyc(GA,s):f<.70f?cyc(GB_,s):cyc(GC,s); }
   case REED: return v.up==0&&h.z<7?cyc(GA,s)*.9f:cyc(GC,s); case PATH: return cyc(PA,s)*(n<.08f?.84f:1.f);
   case ROCK: { F3 r=mix(F3{.60f,.55f,.56f},F3{.52f,.47f,.50f},vnoise(h.x/3.f,h.y/3.f,h.z/1.7f,14)>.5f?1.f:0.f); if(v.up>50||h.face==2) r=mix(r*1.1f,F3{.92f,.95f,1.f},snow); return r; }
   case LEAFA: return cyc(LA,s+.012f*(v.x/255.f-.5f)*2)*(.88f+.24f*(v.x/255.f)); case LEAFB: return cyc(LB,s+.012f*(v.x/255.f-.5f)*2)*(.90f+.2f*(v.x/255.f)); case BUSH: return mix(cyc(SP,s)*1.15f,F3{.66f,.72f,.84f},snow*.8f);
   case SPRUCE: { F3 g=cyc(SP,s); return v.x<70?g*.72f:g; } case WOOD: case ROOFD: return v.m==ROOFD?cyc(RO,s)*.45f:F3{.34f,.23f,.19f}; case DOOR: return {.40f,.20f,.13f}; case BIRCH: return n<.22f?F3{.25f,.2f,.2f}:F3{.88f,.84f,.78f};
   case WALL: return h.z%4==0?F3{.40f,.24f,.16f}:F3{.76f,.50f,.32f}; case ROOF: return cyc(RO,s); case WINDOW: return {.20f,.24f,.34f}; case PLANK: return mix(F3{.70f,.52f,.36f}*(n<.2f?.88f:1.f),F3{.9f,.92f,.98f},v.up>50?snow*.85f:0); case BOAT: return {.76f,.20f,.16f}; case LANTERN: return {.3f,.2f,.15f}; case FLOWER: return cyc(FL,s);
   case FLOW: { int p=((int)(v.x)+252-(S.frame*7)%252)%252; p=(p>>2)%9/3; F3 w=p==0?F3{.86f,.95f,1.f}:p==1?F3{.45f,.68f,.94f}:F3{.30f,.52f,.84f}; return mix(w,p==0?F3{.90f,.97f,1.f}:F3{.74f,.87f,.98f},snow); } } return {.3f,.2f,.2f}; }
static uint32_t rs(uint32_t&s){ s^=s<<13; s^=s>>17; s^=s<<5; return s; } static float rf(uint32_t&s){ return (rs(s)>>8)/16777216.f; }
static F3 shade(Scene&S,const Hit&h,uint32_t&rg,F3*emit,int nsh){ Model&M=*S.M; const V&v=h.v; const Key&k=S.d.k; float a=v.a*(float)(M_PI/128),u=v.up/100.f; u=std::max(-1.f,std::min(1.f,u)); float cu=sqrtf(1-u*u); F3 n{cosf(a)*cu,sinf(a)*cu,u}; bool lf=leaf(v.m),flat=(v.m==GRASS||v.m==PATH||v.m==FLOW||v.m==PLANK); if(flat){ if(h.face==2) n={0,0,1}; } if(v.m==REED||v.m==FLOWER) n={0,0,1};
  if(v.m==WINDOW&&S.d.night>.02f){ F3 w=mix(F3{1.f,.72f,.26f},F3{1.f,.84f,.42f},(h.z&3)==1); *emit=w*S.d.night; return w*S.d.night+F3{.1f,.12f,.2f}*(1-S.d.night); } if(v.m==LANTERN&&S.d.night>.02f){ F3 w{1.f,.80f,.36f}; *emit=w*S.d.night*1.2f; return mix(F3{.4f,.3f,.2f},w,S.d.night); }
  F3 al=albedo(S,h),p{h.x+.5f,h.y+.5f,h.z+.5f}; F3 off=n*1.1f; F3 o=p+off; 
  // light from the sky: how open it is up there
  float open=0; for(int i=0;i<2;i++){ float z=rf(rg),f=rf(rg)*6.2832f,r=sqrtf(1-z*z); F3 d{r*cosf(f),r*sinf(f),z*.9f+.12f}; if(dot(d,n)<0&&!lf) d=d-n*(2*dot(d,n)); if(d.z<.05f) d.z=.05f; open+=through(M,o,norm(d),lf?16:34); } open/=2; open=.30f+.70f*open; float hem=.5f+.5f*n.z; F3 L=mix(k.low,k.amb,hem)*(open*(v.m==LEAFA?1.62f:lf?1.35f:1.05f));
  auto key=[&](F3 dcam,F3 col,float pw,float jit){ if(pw<=0) return; F3 d=S.toModel(dcam); float nl=dot(n,d),q=lf?sat((nl+.55f)/1.55f):v.m==GRASS||v.m==REED||v.m==FLOWER?std::max(sat(nl),.0f)*.62f+.42f*sat(dcam.z*6+.12f):v.m==SPRUCE?sat((nl+.35f)/1.35f):sat(nl*1.08f+.02f); float T=0; for(int i=0;i<nsh;i++){ F3 j{d.x+jit*(rf(rg)-.5f),d.y+jit*(rf(rg)-.5f),d.z+jit*(rf(rg)-.5f)}; if(j.z<.015f) j.z=.015f; T+=through(M,lf?p+j*1.8f:o,norm(j),260); } T/=nsh; L=L+col*(pw*q*T); if(lf){ float back=sat(dcam.y*.9f+.1f); float G=back>0?through(M,p+d*1.2f,d,200,.915f):0; L=L+col*(pw*back*(.45f*T+.95f*G)); } };
  key(S.d.sd,k.sun,k.sp,.055f); key(S.d.md,F3{.55f,.66f,.98f},S.d.moon*.80f,.10f);
  if(S.d.night>.02f) for(auto&l:S.lamps){ F3 e=l.p-p; float d2=dot(e,e); if(d2>75*75) continue; float dd=sqrtf(d2)+1e-3f; e=e*(1/dd); float q=sat((dot(e,n)+.35f)/1.35f); if(lf) q=.55f; if(l.cone) q*=sat(-dot(e,l.n)*1.25f+.10f); if(q<=0) continue; float at=q/(1+d2/(l.r*l.r))*S.d.night; if(at<.012f) continue; F3 st=o; float T=1; walk(M,st,e,dd-3.5f,[&](const V&w,int*,int,float){ T*=leaf(w.m)?.75f:w.m==FLOWER||w.m==REED?.9f:w.m==WINDOW||w.m==LANTERN?1.f:.0f; return T<.02f; }); if(T<.02f) continue; L=L+l.c*(at*T); }
  F3 c=al*L; return c; }
struct Img{ F3 c[H][W]; F3 e[H][W]; float sky[H][W]; };
static void blurAdd(Img&I,float sg,float amt){ static thread_local F3 t[H][W],u[H][W]; int Q=ceilf(sg*2.6f); std::vector<float> w(Q+1); float sum=0; for(int i=0;i<=Q;i++){ w[i]=expf(-i*i/(2*sg*sg)); sum+=i?2*w[i]:w[i]; } for(auto&q:w) q/=sum;
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){ F3 a{0,0,0}; for(int i=-Q;i<=Q;i++){ int xx=x+i; if(xx>=0&&xx<W) a=a+I.e[y][xx]*w[abs(i)]; } t[y][x]=a; } for(int y=0;y<H;y++)for(int x=0;x<W;x++){ F3 a{0,0,0}; for(int i=-Q;i<=Q;i++){ int yy=y+i; if(yy>=0&&yy<H) a=a+t[yy][x]*w[abs(i)]; } u[y][x]=a; } for(int y=0;y<H;y++)for(int x=0;x<W;x++) I.c[y][x]=scr(I.c[y][x],u[y][x]*amt); }
static void paint(Model&M,int frame,uint8_t*out,uint8_t*meta){ static thread_local Scene S; static thread_local Img I; S.M=&M; S.frame=frame; S.s=season_of(frame); S.turn=turn_of(frame); S.d=day(S.s); S.ca=cosf(S.turn*2*(float)M_PI); S.sa=sinf(S.turn*2*(float)M_PI); clouds(S); const Key&k=S.d.k;
  S.lamps.clear(); { float g=M.h[(17+C)*N+17+C]; F3 w{1.f,.62f,.24f}; float z=g+8; S.lamps.push_back({{17-8.f+C,17-11.f+C,z},{0,-1,0},w*1.9f,13,true}); S.lamps.push_back({{17+7.f+C,17-11.f+C,z},{0,-1,0},w*1.9f,13,true}); S.lamps.push_back({{17-7.f+C,17+11.f+C,z},{0,1,0},w*1.9f,13,true}); S.lamps.push_back({{17+6.f+C,17+11.f+C,z},{0,1,0},w*1.9f,13,true}); S.lamps.push_back({{17+15.f+C,17.f+C,z},{1,0,0},w*1.9f,13,true}); S.lamps.push_back({{17-15.f+C,17.f+C,z},{-1,0,0},w*1.9f,13,true}); S.lamps.push_back({{M.lamp[0]+C+.5f,M.lamp[1]+C+.5f,M.lamp[2]+.5f},{0,0,0},F3{1.f,.66f,.28f}*2.6f,15,false}); }
  F3 eye=S.toModel({0,-R,0}); eye.x+=C; eye.y+=C; eye.z=E; F3 farA=cyc(FA,S.s),farB=cyc(FB,S.s);
  auto back=[&](float x,float y,bool disk,F3*em)->F3{ // sky or far shore at a height above the horizon
    int up=(int)(YH-y); int xi=std::min(W-1,std::max(0,(int)x)); int c=up>=0&&up<64?FARS[up][xi]:0; if(!c) return sky(S,x,y,disk,em); F3 hz=grad(S,2); float dx=x-S.d.sx,dy=y-S.d.sy,d=sqrtf(dx*dx+dy*dy); float lit=S.d.sx<-300?.95f:.55f; F3 L=mix(k.amb,k.amb+k.sun*k.sp,lit*.75f); F3 b=c==1?mix(F3{.36f,.40f,.52f}*L,hz,.42f):(c==2?farA:farB)*(L*(c==2?.80f:1.05f)); b=mix(b,hz,c==1?.18f:.20f); return scr(b,k.glow*(k.gs*(.50f*expf(-d/14)+.22f*expf(-d/40)))); };
  int solid=0;
  for(int py=0;py<H;py++)for(int px=0;px<W;px++){ uint32_t rg=hash3(px,py,17,5)|1; F3 sum{0,0,0},em{0,0,0}; float open=0; // the same dice for every picture, so nothing boils
    int skyc=0; for(int q=0;q<SS*SS;q++){ float sx=px+(q%SS+.5f)/SS-80,sy=py+(q/SS+.5f)/SS-YH; F3 dc{sx/F,1,-sy/F}; F3 d=S.toModel(dc); Hit h=march(M,eye,d,1e4f); float tw=d.z<0?E/-d.z:1e9f; F3 e{0,0,0},c;
      if(h.hit&&h.d<=tw+.01f){ solid=std::max(solid,py); c=shade(S,h,rg,&e,2); float hz=ss(120,330,h.d)*.16f; c=mix(c,grad(S,3),hz); }
      else if(d.z>=0){ if(skyc++==0||(py>(int)YH-16)||S.d.stars<=0) c=back(px+(q%SS+.5f)/SS,py+(q/SS+.5f)/SS,true,&e); else c=back(px+.5f,py+.5f,true,&e); open+=1; }
      else { // the lake
        float hx=eye.x+d.x*tw,hy=eye.y+d.y*tw; float near=sat(sy/94.f); float ph=frame*(6.2832f*4/NV)*3; float wob=(1.0f*sinf(py*2.3f+ph)+.8f*sinf(py*.9f+px*.07f-ph*1.0f))*.011f; F3 rd=S.toModel({sx/F+wob,1,sy/F}); Hit r=march(M,{hx,hy,.01f},rd,170); float fx=px+.5f+wob*F*.9f,fy=YH-50*(1-expf(-sy/50))-.3f; F3 rc; if(r.hit){ F3 e2{0,0,0}; rc=shade(S,r,rg,&e2,1); e=e2*.55f; } else { rc=back(fx,std::max(0.f,fy),false,0); float dx=fx-S.d.sx; if(k.gs>.05f&&fabsf(dx)<7.4f&&fabsf(fy-S.d.sy)<7.4f*(fabsf(dx)<5?1:.6f)&&((py*3)%5!=0)) { rc=mix(rc,F3{1.f,.84f,.50f},.80f*sat(k.el*.2f+1)); } if(S.d.moon>0){ float mx=fx-S.d.mx,my=fy-S.d.my; if(mx*mx+my*my<30&&py%4!=1) rc=mix(rc,F3{.86f,.90f,.96f},.75f*S.d.moon); } open+=.25f; }
        F3 deep=mix(k.amb*F3{.10f,.34f,.60f},k.amb*F3{.12f,.42f,.70f},near)+k.sun*k.sp*F3{.01f,.05f,.08f}; float fr=.86f-.46f*near; c=mix(deep,rc*F3{.93f,.95f,1.f},fr);
        float wx=hx-C,wy=hy-C,sh=hypotf(wx,wy)-shore(atan2f(wy,wx)); if(sh<9){ float g=ss(9,1,sh); c=mix(c,mix(c,k.amb*F3{.40f,.95f,.95f}+k.sun*k.sp*F3{.08f,.24f,.22f},.45f),g); float fo=sh-1.6f-1.0f*sinf(ph*2+atan2f(wy,wx)*9); if(fabsf(fo)<.7f) c=mix(c,k.amb*1.1f+k.sun*k.sp*.35f,.55f); }
        // glitter: dashes that come and go, thick under the sun and the moon
        float up_=sy; if(up_>1.5f){ float row=floorf(powf(up_,.72f)*2.1f); int len=(int)(3+11*near); int of=hash3((int)row,1,2,81)%len; int cc=(px+of)/len,in=(px+of)%len; float z=rnd01(cc,(int)row,0,82),tw2=.5f+.5f*sinf(ph*2+rnd01(cc,(int)row,3,84)*6.2832f); float sd=(px-S.d.sx)/(7+.20f*up_),md=(px-S.d.mx)/(6+.12f*up_); float pr=.10f+.75f*expf(-sd*sd)*sat(k.gs)*sat(k.el*.25f+1)+.65f*expf(-md*md)*S.d.moon; if(!r.hit&&z<pr&&tw2>.38f&&in<(int)(len*(.35f+.6f*rnd01(cc,(int)row,1,82)))){ float w=expf(-sd*sd)*sat(k.gs)*sat(k.el*.25f+1),m=expf(-md*md)*S.d.moon; F3 g=grad(S,14); F3 gc=scr(g*.55f,k.amb*.35f+k.sun*(k.sp*.18f)); gc=mix(gc,scr(k.glow,F3{.5f,.4f,.25f}),w); gc=mix(gc,F3{.80f,.86f,.98f},m); c=mix(c,gc,.72f); } } }
      sum=sum+c; em=em+e; }
    I.c[py][px]=sum*(1.f/(SS*SS)); I.e[py][px]=em*(1.f/(SS*SS)); I.sky[py][px]=open/(SS*SS); }
  { // the first line of open water in front, the top of the chimney, and at which heights smoke would be in view
    float g=M.h[(17+C)*N+17+C]; F3 ch{17+8.f+C,17+4.f+C,g-1+13+18.f}; F3 q=S.toCam({ch.x-C,ch.y-C,0}); float dd=q.y+R; meta[0]=solid+1; meta[1]=(uint8_t)lrintf(80+F*q.x/dd); meta[2]=(uint8_t)lrintf(YH+F*(E-ch.z)/dd); int vis=0; for(int i=0;i<4;i++){ F3 t=ch; t.z+=2+i*7; if(t.z>=Z-1) t.z=Z-1; F3 d=t-eye; float l=sqrtf(dot(d,d)); if(!march(M,eye,d*(1/l),l-1).hit) vis|=1<<i; } meta[3]=vis; }
  // lamps and windows glow a little into the air
  if(S.d.night>.02f){ blurAdd(I,1.6f,.55f); blurAdd(I,5.f,1.5f); blurAdd(I,13.f,2.2f); }
  // rays: how much open sky lies between a spot and the sun
  if(k.rays>.01f&&S.d.sx>-300){ static thread_local float ry[H][W]; for(int y=0;y<H;y++)for(int x=0;x<W;x++){ float dx=S.d.sx-x,dy=S.d.sy-y,l=sqrtf(dx*dx+dy*dy)+.01f; float a=0,w=0; int n=28; float reach=std::min(1.f,70/l); for(int i=0;i<n;i++){ float t=(i+.5f)/n*reach; int xx=lrintf(x+dx*t),yy=lrintf(y+dy*t); float wt=1-.5f*t; w+=wt; if(xx<0||yy<0||xx>=W||yy>=H) { a+=wt*.7f; continue; } float o=I.sky[yy][xx]; if(yy<(int)YH) o*=1-.55f*S.cl[yy][xx]; a+=wt*o; } a/=w; float th=atan2f(-dy,-dx); float fan=.55f+.45f*sinf(th*9+1.3f+S.frame*.02f)*sinf(th*5.3f+.4f)+.35f*(vnoise(th*7+20,S.frame*.013f,0,97)-.5f); float up_=y<YH?1.f:.55f; ry[y][x]=a*a*(.62f+.55f*fan)*expf(-l/62)*up_; }
    for(int y=0;y<H;y++)for(int x=0;x<W;x++) I.c[y][x]=scr(I.c[y][x],k.glow*(ry[y][x]*k.rays*k.gs*.80f)); }
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){ F3 c=I.c[y][x]; float g=.30f*c.x+.55f*c.y+.15f*c.z; c=mix({g,g,g},c,1.10f); float v[3]={c.x,c.y,c.z}; for(int q=0;q<3;q++){ float z=std::max(0.f,v[q]); z=z<.8f?z:.8f+.2f*(1-expf(-(z-.8f)/.2f)); out[(y*W+x)*3+q]=(uint8_t)lrintf(255*sat(z)); } } }
int main(int c,char**v){ int first=atoi(v[2]),step=atoi(v[3]),n=atoi(v[4]); far_shore(); std::vector<uint8_t> out((size_t)n*W*H*3),mt(n*4); std::atomic<int> nx(0); std::vector<std::thread> th; int T=c>5?atoi(v[5]):4; for(int k=0;k<T;k++) th.emplace_back([&]{ Model M; while(true){ int i=nx++; if(i>=n) break; int f=((first+i*step)%NV+NV)%NV; build(M,season_of(f)); paint(M,f,&out[(size_t)i*W*H*3],&mt[i*4]); } }); for(auto&t:th) t.join(); FILE*f=fopen(v[1],"wb"); fwrite(out.data(),1,out.size(),f); fclose(f); f=fopen((std::string(v[1])+".meta").c_str(),"wb"); fwrite(mt.data(),1,mt.size(),f); fclose(f); }
