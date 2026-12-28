// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Fits pictures to what an ordinary Game Boy Color can show when 16 colors are replaced every P lines (P = 2 or 4 or 1).
// Slots 0-3 and 4-7 take turns. fit_colors in.rgb pictures P lam rounds out.bin 0 tries chain  (frames 144x160x3 bytes)
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <vector>
#include <algorithm>
#include <cstdint>
#include "prep.h"
using namespace std; typedef float F;
static const int PA[6]={0,0,0,1,1,2},PB[6]={1,2,3,2,3,3};
static const int BAY[4][4]={{0,8,2,10},{12,4,14,6},{3,11,1,9},{15,7,13,5}};
static F WT[3]={1.0f,1.35f,0.85f};
struct Rng{uint32_t s;uint32_t n(){s^=s<<13;s^=s>>17;s^=s<<5;return s;}F f(){return (n()>>8)/16777216.f;}};
struct Fit{
  int P,NB; F lam; Rng g; F T[144][160][3]; vector<F> C; /* NB x 16 x 3 */ int A[18][20]; uint8_t K[144][160]; F W[144][160]; F E[18][20]; F WG[144][160];
  // burst id for a line and a set. ids 0 and 1 are there before the picture: set 0 for line 0, set 1 for line 0
  int id(int y,int set){ int b=y/P; int k= set==(b&1)? b : b-1; return k<0? 0 : k+1; } // id 0 = start of set 1, id k+1 = burst k
  F* pal(int i,int slot){return &C[(i*16+(slot&3)*4)*3];}
  void init(const uint8_t*in,int P_,F lam_,int seed){P=P_;lam=lam_;g.s=seed*7919+17;NB=(144+P-1)/P+1;C.assign(NB*48,0);
    prep(in,WT,T,WG);
    for(int i=0;i<NB;i++)for(int s=0;s<4;s++)seedp(i,s,g.n()%20);}
  int l0(int i){return i==0?0:(i-1)*P;} int l1(int i){return min(144,i==0?P:(i-1)*P+2*P);}
  void seedp(int i,int s,int tx){int a=l0(i),b=l1(i);F*p=pal(i,s);int n=0;F c[4][3];
    for(;n<4;n++){ // farthest-ish picks
      F bd=-1;int by=a,bx=tx*8; for(int k=0;k<10;k++){int y=a+g.n()%(b-a),x=tx*8+g.n()%8;F d=1e9;for(int j=0;j<n;j++){F e=0;for(int q=0;q<3;q++){F z=T[y][x][q]-c[j][q];e+=z*z;}d=min(d,e);} d*=g.f(); if(d>bd){bd=d;by=y;bx=x;}}
      memcpy(c[n],T[by][bx],12);}
    memcpy(p,c,48);}
  inline F px(const F*t,const F*p,const F*G,int&k,F&w){F d[4];for(int j=0;j<4;j++){F a=t[0]-p[j*3],b=t[1]-p[j*3+1],c=t[2]-p[j*3+2];d[j]=a*a+b*b+c*c;}
    F be=1e9;for(int z=0;z<6;z++){F gg=G[z];F s=(d[PA[z]]-d[PB[z]]+gg)*.5f;F u=s/gg;u=u<0?0:u>1?1:u;F e=d[PA[z]]-2*u*s+u*u*gg+lam*u*(1-u)*gg;if(e<be){be=e;k=z;w=u;}}return be<0?0:be;}
  F step(bool upd,F shake){vector<double> N(NB*4*16,0),S(NB*4*12,0);vector<int> use(NB*4,0);vector<F> G(NB*4*6);
    for(int i=0;i<NB*4;i++){F*p=&C[i*12];for(int z=0;z<6;z++){F e=0;for(int q=0;q<3;q++){F d=p[PA[z]*3+q]-p[PB[z]*3+q];e+=d*d;}G[i*6+z]=e+1e-9f;}}
    double tot=0;
    for(int r=0;r<18;r++)for(int c=0;c<20;c++){F best=1e18;int ba=0;uint8_t bk[64];F bw[64];
      for(int a=0;a<8;a++){F e=0;uint8_t kk[64];F ww[64];for(int y=0;y<8&&e<best;y++){int i=id(r*8+y,a>>2)*4+(a&3);const F*p=&C[i*12],*gg=&G[i*6];for(int x=0;x<8;x++){int k;F w;e+=WG[r*8+y][c*8+x]*px(T[r*8+y][c*8+x],p,gg,k,w);kk[y*8+x]=k;ww[y*8+x]=w;}}
        if(e<best){best=e;ba=a;memcpy(bk,kk,64);memcpy(bw,ww,sizeof bw);}}
      A[r][c]=ba;E[r][c]=best;tot+=best;
      for(int y=0;y<8;y++){int i=id(r*8+y,ba>>2)*4+(ba&3);use[i]++;for(int x=0;x<8;x++){int k=bk[y*8+x];F w=bw[y*8+x];K[r*8+y][c*8+x]=k;W[r*8+y][c*8+x]=w;if(upd){int a=PA[k],b=PB[k];double g_=WG[r*8+y][c*8+x],u=1-w,v=w,z=lam*u*v;double*n=&N[i*16],*s=&S[i*12];n[a*5]+=g_*(u*u+z);n[b*5]+=g_*(v*v+z);n[a*4+b]+=g_*(u*v-z);n[b*4+a]+=g_*(u*v-z);u*=g_;v*=g_;for(int q=0;q<3;q++){s[a*3+q]+=u*T[r*8+y][c*8+x][q];s[b*3+q]+=v*T[r*8+y][c*8+x][q];}}}}}
    if(upd)for(int i=0;i<NB*4;i++){
      if(use[i]==0||g.f()<shake){int a=l0(i/4)/8,b=(l1(i/4)-1)/8;int r=a+(g.n()%(b-a+1));F s=0;for(int c=0;c<20;c++)s+=E[r][c];s*=g.f();int c=0;while(c<19&&s>E[r][c]){s-=E[r][c];c++;}seedp(i/4,i&3,c);continue;}
      double M[4][7];for(int a=0;a<4;a++){for(int b=0;b<4;b++)M[a][b]=N[i*16+a*4+b]+(a==b?1e-3:0);for(int q=0;q<3;q++)M[a][4+q]=S[i*12+a*3+q]+1e-3*C[i*12+a*3+q];}
      for(int a=0;a<4;a++){int p=a;for(int b=a+1;b<4;b++)if(fabs(M[b][a])>fabs(M[p][a]))p=b;if(p!=a)for(int k=0;k<7;k++)swap(M[a][k],M[p][k]);double d=M[a][a];for(int k=a;k<7;k++)M[a][k]/=d;for(int b=0;b<4;b++)if(b!=a){double f=M[b][a];for(int k=a;k<7;k++)M[b][k]-=f*M[a][k];}}
      for(int a=0;a<4;a++)for(int q=0;q<3;q++)C[i*12+a*3+q]=min((double)WT[q],max(0.,M[a][4+q]));}
    return tot;}
  void snap(){for(size_t i=0;i<C.size();i++){F w=WT[i%3];C[i]=roundf(C[i]/w*31)/31*w;}}
};
int main(int c,char**v){if(c<7){fprintf(stderr,"usage: fit_colors in.rgb pictures P lam rounds out.bin [warm [tries [chain]]]\n");return 2;}
  int n=atoi(v[2]),P=atoi(v[3]);F lam=atof(v[4]);int it=atoi(v[5]);int warm=c>7?atoi(v[7]):0;int ch=c>9?atoi(v[9]):1;
  if(n<=0||P<=0||ch<=0){fprintf(stderr,"pictures, P and chain must be > 0\n");return 1;}
  vector<uint8_t> in((size_t)n*69120);FILE*f=fopen(v[1],"rb");if(!f){perror(v[1]);return 1;}if(fread(in.data(),1,in.size(),f)!=in.size()){fclose(f);return 1;}fclose(f);
  int NB=(144+P-1)/P+1;size_t rec=23040+360+NB*32+69120;vector<uint8_t> out((size_t)n*rec);vector<double> er(n);
  #pragma omp parallel for schedule(dynamic,1)
  for(int g=0;g<(n+ch-1)/ch;g++){vector<F> prev;for(int k=g*ch;k<min(n,g*ch+ch);k++){Fit*b=new Fit,*w=new Fit;double be=1e18;int tries=c>8?atoi(v[8]):warm?1:3;
    bool hot=!prev.empty();int tr=hot?1:tries,itn=hot?it/2:it;for(int s=0;s<tr;s++){w->init(&in[(size_t)k*69120],P,lam,s+1+k);if(hot)w->C=prev;double le=1e18;vector<F> lc;for(int i=0;i<itn;i++){vector<F> pc=w->C;double e=w->step(true,i<itn*.7?(hot?.004f:.03f):0);if(e<le){le=e;lc=pc;}}w->C=lc;w->snap();double e=w->step(false,0);if(e<be){be=e;*b=*w;}}
    // colors stay as 5 bits, the dither knows them
    uint8_t*o=&out[(size_t)k*rec];er[k]=sqrt(be/69120)*255;
    for(int y=0;y<144;y++)for(int x=0;x<160;x++){int z=b->K[y][x];int i=b->W[y][x]>(BAY[y&3][x&3]+.5f)/16?PB[z]:PA[z];o[y*160+x]=i;F*p=b->pal(b->id(y,b->A[y/8][x/8]>>2),b->A[y/8][x/8]);for(int q=0;q<3;q++)o[23040+360+NB*32+(y*160+x)*3+q]=lroundf(p[i*3+q]/WT[q]*31)*255/31;}
    for(int r=0;r<18;r++)for(int cc=0;cc<20;cc++)o[23040+r*20+cc]=b->A[r][cc];
    for(int i=0;i<NB*16;i++){int q[3];for(int j=0;j<3;j++)q[j]=lroundf(b->C[i*3+j]/WT[j]*31);int z=q[0]|q[1]<<5|q[2]<<10;o[23400+i*2]=z;o[23400+i*2+1]=z>>8;}
    prev=b->C;delete b;delete w;}}
  f=fopen(v[6],"wb");if(!f){perror(v[6]);return 1;}if(fwrite(out.data(),1,out.size(),f)!=out.size()){fclose(f);return 1;}fclose(f);double s=0;for(double e:er)s+=e;printf("P %d: %d pictures, mean error %.2f of 255, NB %d\n",P,n,s/n,NB);return 0;}
