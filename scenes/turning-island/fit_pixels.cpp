// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Second pass: halftoning by direct search under a soft blur, so squares and speckles vanish at normal viewing distance.
// fit_pixels lit.rgb fit1.bin pictures 2 mu passes out.bin blur calm chain   (same record as fit_colors writes)
// calm: how much a dot in a part of the picture that stands still should keep the error it had in the picture before
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <vector>
#include <cstdint>
#include <algorithm>
#include "prep.h"
using namespace std; typedef float F; static F WT[3]={1.0f,1.35f,0.85f};
const int R=4,H=144+2*R,WW=160+2*R; F CP[2*R+1][2*R+1];
struct D{int P,NB;F mu;F E[H][WW][3],X[H][WW][3];uint8_t I[144][160];uint8_t A[18][20];vector<F> C;F nu;F NU[144][160];F DD[144][160][3];F T[144][160][3],WG[144][160];
 int id(int y,int set){int b=y/P;int k=set==(b&1)?b:b-1;return k<0?0:k+1;}
 F*pal(int y,int a){return &C[(id(y,a>>2)*16+(a&3)*4)*3];}
 void add(int y,int x,const F*e){F d[3]={e[0]*WG[y][x],e[1]*WG[y][x],e[2]*WG[y][x]};for(int q=0;q<3;q++)E[y+R][x+R][q]+=d[q];for(int j=0;j<=2*R;j++){F(*o)[3]=X[y+j]+x;for(int i=0;i<=2*R;i++){F c=CP[j][i];o[i][0]+=c*d[0];o[i][1]+=c*d[1];o[i][2]+=c*d[2];}}}
 typedef F F3[3];
 F gain(int y,int x,const F*e){F d[3]={e[0]*WG[y][x],e[1]*WG[y][x],e[2]*WG[y][x]};const F*c=X[y+R][x+R];F s=0,t=0;for(int q=0;q<3;q++){s+=d[q]*d[q];t+=d[q]*c[q];}F s2=0;const F*ee=E[y+R][x+R],*dd=DD[y][x];for(int q=0;q<3;q++)s2+=d[q]*(d[q]+2*(ee[q]+dd[q]));return s*CP[R][R]+2*t+(mu+NU[y][x])*s2;}
 void init(const uint8_t*in,const uint8_t*rec,const D*pv,F nuv){NB=(144+P-1)/P+1;C.assign(NB*48,0);prep(in,WT,T,WG);for(auto&g:WG)for(F&z:g)z=sqrtf(z);for(int y=0;y<144;y++)for(int x=0;x<160;x++){I[y][x]=rec[y*160+x];}
  for(int r=0;r<18;r++)for(int c=0;c<20;c++)A[r][c]=rec[23040+r*20+c];for(int i=0;i<NB*16;i++){int z=rec[23400+i*2]|rec[23401+i*2]<<8;for(int q=0;q<3;q++)C[i*3+q]=((z>>(5*q))&31)/31.f*WT[q];}
  // edges are repeated outward by leaving the error there at zero
  nu=pv?nuv:0;for(int y=0;y<144;y++)for(int x=0;x<160;x++){ // stay close to the picture before, but only where nothing moves
   F m=0;if(pv)for(int q=0;q<3;q++){F d=T[y][x][q]-pv->T[y][x][q];m+=d*d;}const F nu=NU[y][x]=this->nu*expf(-m/(.035f*.035f));F*po=pv?const_cast<D*>(pv)->pal(y,pv->A[y/8][x/8])+pv->I[y][x]*3:0;for(int q=0;q<3;q++)DD[y][x][q]=pv?-nu/(mu+nu)*(po[q]-pv->T[y][x][q])*WG[y][x]:0;}memset(E,0,sizeof E);memset(X,0,sizeof X);for(int y=0;y<144;y++)for(int x=0;x<160;x++){F*p=pal(y,A[y/8][x/8])+I[y][x]*3;F d[3];for(int q=0;q<3;q++)d[q]=p[q]-T[y][x][q];add(y,x,d);}}
 int pixels(){int n=0;for(int y=0;y<144;y++)for(int x=0;x<160;x++){F*p=pal(y,A[y/8][x/8]);int i=I[y][x],b=i;F be=-1e-7f,bd[3];for(int k=0;k<4;k++)if(k!=i){F d[3];for(int q=0;q<3;q++)d[q]=p[k*3+q]-p[i*3+q];F g=gain(y,x,d);if(g<be){be=g;b=k;memcpy(bd,d,12);}}if(b!=i){I[y][x]=b;add(y,x,bd);n++;}}return n;}
 // try another palette for a square
 int squares(){int n=0;for(int r=0;r<18;r++)for(int c=0;c<20;c++){int a0=A[r][c];F sv[8+2*R][8+2*R][3],se[8][8][3],bv[8+2*R][8+2*R][3],be_[8][8][3];uint8_t bi[8][8];F best=-1e-6f;int ba=-1;
   for(int j=0;j<8+2*R;j++)memcpy(sv[j],X[r*8+j][c*8],sizeof sv[j]);for(int j=0;j<8;j++)memcpy(se[j],E[r*8+j+R][c*8+R],sizeof se[j]);
   for(int a=0;a<8;a++)if(a!=a0){F tot=0;uint8_t ni[8][8];for(int pass=0;pass<2;pass++)for(int j=0;j<8;j++){F*po=pal(r*8+j,a0),*pn=pal(r*8+j,a);for(int i=0;i<8;i++){int y=r*8+j,x=c*8+i;const F*cur=pass?pn+ni[j][i]*3:po+I[y][x]*3;F be=1e9,bd[3];int b=0;for(int k=0;k<4;k++){F d[3];for(int q=0;q<3;q++)d[q]=pn[k*3+q]-cur[q];F g=gain(y,x,d);if(g<be){be=g;b=k;memcpy(bd,d,12);}}if(pass&&be>=0)continue;ni[j][i]=b;tot+=be;add(y,x,bd);}}
     if(tot<best){best=tot;ba=a;memcpy(bi,ni,64);for(int j=0;j<8+2*R;j++)memcpy(bv[j],X[r*8+j][c*8],sizeof bv[j]);for(int j=0;j<8;j++)memcpy(be_[j],E[r*8+j+R][c*8+R],sizeof be_[j]);}
     for(int j=0;j<8+2*R;j++)memcpy(X[r*8+j][c*8],sv[j],sizeof sv[j]);for(int j=0;j<8;j++)memcpy(E[r*8+j+R][c*8+R],se[j],sizeof se[j]);}
   if(ba>=0){n++;A[r][c]=ba;for(int j=0;j<8;j++)for(int i=0;i<8;i++)I[r*8+j][c*8+i]=bi[j][i];for(int j=0;j<8+2*R;j++)memcpy(X[r*8+j][c*8],bv[j],sizeof bv[j]);for(int j=0;j<8;j++)memcpy(E[r*8+j+R][c*8+R],be_[j],sizeof be_[j]);}}return n;}
 int colors(){int n=0;static thread_local F M[H][WW];for(int i=0;i<NB;i++){int a=i==0?0:(i-1)*P,b=min(144,i==0?P:(i-1)*P+2*P),set=i==0?1:(i-1)&1;for(int s=0;s<4;s++)for(int k=0;k<4;k++){
    vector<pair<int,int>> S;memset(M,0,sizeof M);for(int r=a/8;r<=(b-1)/8;r++)for(int c=0;c<20;c++)if(A[r][c]==set*4+s)for(int y=max(a,r*8);y<min(b,r*8+8);y++)for(int x=c*8;x<c*8+8;x++)if(I[y][x]==k){S.push_back({y,x});M[y+R][x+R]=WG[y][x];}
    if(S.empty())continue;double cc=0,ce[3]={0,0,0};for(auto&z:S){for(int j=0;j<=2*R;j++)for(int q=0;q<=2*R;q++)cc+=M[z.first+R][z.second+R]*M[z.first+j][z.second+q]*CP[j][q];const F nu=NU[z.first][z.second];cc+=(mu+nu)*M[z.first+R][z.second+R]*M[z.first+R][z.second+R];for(int q=0;q<3;q++)ce[q]+=M[z.first+R][z.second+R]*(X[z.first+R][z.second+R][q]+(mu+nu)*(E[z.first+R][z.second+R][q]+DD[z.first][z.second][q]));}
    F*p=&C[(i*16+s*4+k)*3];F d[3];bool ch=false;for(int q=0;q<3;q++){double st=WT[q]/31,o=-ce[q]/cc;int v=lround(p[q]/st),nv=min(31L,max(0L,lround((p[q]+o)/st)));d[q]=(nv-v)*st;if(nv!=v)ch=true;}
    if(!ch)continue;n++;for(int q=0;q<3;q++)p[q]+=d[q];for(auto&z:S)add(z.first,z.second,d);}}return n;}
 double cost(){double s=0;for(int y=0;y<144;y++)for(int x=0;x<160;x++)for(int q=0;q<3;q++)s+=E[y+R][x+R][q]*X[y+R][x+R][q];return s;}
};
int main(int c,char**v){if(c<8){fprintf(stderr,"usage: fit_pixels lit.rgb fit1.bin pictures P mu passes out.bin [blur [calm [chain]]]\n");return 2;}
 int n=atoi(v[3]),P=atoi(v[4]);F mu=atof(v[5]),sg=c>8?atof(v[8]):1.1f;int ps=atoi(v[6]);F nuv=c>9?atof(v[9]):0.f;int ch=c>10?atoi(v[10]):1;
 if(n<=0||P<=0||ch<=0||sg<=0){fprintf(stderr,"pictures, P, blur and chain must be > 0\n");return 1;}
 double t=0;for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++)t+=CP[j+R][i+R]=exp(-(i*i+j*j)/(4*sg*sg));for(auto&r:CP)for(F&z:r)z/=t;
 int NB=(144+P-1)/P+1;size_t rec=23040+360+NB*32+69120;vector<uint8_t> in((size_t)n*69120ul),hi((size_t)n*rec);
 FILE*f=fopen(v[1],"rb");if(!f){perror(v[1]);return 1;}if(fread(in.data(),1,in.size(),f)!=in.size()){fclose(f);return 1;}fclose(f);
 f=fopen(v[2],"rb");if(!f){perror(v[2]);return 2;}if(fread(hi.data(),1,hi.size(),f)!=hi.size()){fclose(f);return 2;}fclose(f);double a=0,b=0;
 #pragma omp parallel for schedule(dynamic,1) reduction(+:a,b)
 for(int g=0;g<(n+ch-1)/ch;g++){D*pv=0;for(int k=g*ch;k<min(n,g*ch+ch);k++){D*d=new D;d->P=P;d->mu=mu;uint8_t*o=&hi[(size_t)k*rec];d->init(&in[(size_t)k*69120ul],o,pv,nuv);a+=d->cost();for(int i=0;i<ps;i++){int x=d->pixels();if(i%2==0)x+=d->squares();x+=d->pixels();x+=d->colors();if(x<20)break;}while(d->pixels()>10);b+=d->cost();
  for(int y=0;y<144;y++)for(int x=0;x<160;x++){o[y*160+x]=d->I[y][x];F*p=d->pal(y,d->A[y/8][x/8])+d->I[y][x]*3;for(int q=0;q<3;q++)o[23400+NB*32+(y*160+x)*3+q]=lroundf(p[q]/WT[q]*31)*255/31;}
  for(int r=0;r<18;r++)for(int q=0;q<20;q++)o[23040+r*20+q]=d->A[r][q];for(int i=0;i<NB*16;i++){int z=0;for(int q=0;q<3;q++)z|=lroundf(d->C[i*3+q]/WT[q]*31)<<(5*q);o[23400+i*2]=z;o[23401+i*2]=z>>8;}delete pv;pv=d;}delete pv;}
 f=fopen(v[7],"wb");if(!f){perror(v[7]);return 1;}if(fwrite(hi.data(),1,hi.size(),f)!=hi.size()){fclose(f);return 1;}fclose(f);printf("blurred error %.3f -> %.3f of 255\n",sqrt(a/n/69120)*255,sqrt(b/n/69120)*255);return 0;}
