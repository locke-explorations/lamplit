// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
#include "model.h"
struct P3{ float x,y,z; };
static const float PI2=6.2831853f;
static float smooth(float a,float b,float x){ x=(x-a)/(b-a); x=x<0?0:x>1?1:x; return x*x*(3-2*x); }
float shore(float an){ return 55+4.2f*sinf(2*an+.6f)+3.2f*sinf(3*an+2.1f)+1.8f*sinf(5*an+.4f)+1.0f*sinf(9*an); }
// the brook: from the spring on the hill, round the big tree, over the edge
static const P3 BROOK[]={{-16,36,0},{-24,30,0},{-34,21,0},{-36,10,0},{-31,-2,0},{-34,-14,0},{-43,-22,0},{-50,-27,0},{-60,-31,0}};
static float brookd(float x,float y,float*along){ float best=1e9,acc=0; for(int i=0;i+1<9;i++){ float ax=BROOK[i].x,ay=BROOK[i].y,bx=BROOK[i+1].x-ax,by=BROOK[i+1].y-ay,l=sqrtf(bx*bx+by*by),t=((x-ax)*bx+(y-ay)*by)/(l*l); t=t<0?0:t>1?1:t; float d=hypotf(x-ax-bx*t,y-ay-by*t); if(d<best){ best=d; if(along)*along=acc+t*l; } acc+=l; } return best; }
static const P3 WAY[]={{16,3,0},{15,-8,0},{20,-20,0},{19,-34,0},{23,-46,0},{24,-54,0}};
static float wayd(float x,float y){ float best=1e9; for(int i=0;i+1<6;i++){ float ax=WAY[i].x,ay=WAY[i].y,bx=WAY[i+1].x-ax,by=WAY[i+1].y-ay,l2=bx*bx+by*by,t=((x-ax)*bx+(y-ay)*by)/l2; t=t<0?0:t>1?1:t; best=std::min(best,hypotf(x-ax-bx*t,y-ay-by*t)); } return best; }
static float ground(float x,float y){ float r=hypotf(x,y),an=atan2f(y,x),e=shore(an)-r; float hill=15*expf(-((x+14)*(x+14)+(y-34)*(y-34))/(2*15*15.f)); float h=6+hill+1.6f*(vnoise(x/14+50,y/14+50,0,3)-.5f)*2;
  float beach=smooth(.55f,.2f,fabsf(remainderf(an+1.17f,PI2))); // a low beach where the pier starts
  h=h*(1-beach)+beach*(1.5f+smooth(0,14,e)*(h-1.5f)); h*=smooth(-.5f,1.8f+beach*4,e+1.2f*(vnoise(x/3+9,y/3+9,0,5)-.5f)*2); return h; }
static void put(Model&M,int x,int y,int z,Mat m,uint8_t a=0,int up=0,int ex=0){ x+=C;y+=C; if(M.in(x,y,z)) M.at(x,y,z)=V{m,a,(int8_t)up,(uint8_t)ex}; }
static bool isair(Model&M,int x,int y,int z){ x+=C;y+=C; return M.in(x,y,z)&&M.at(x,y,z).m==AIR; }
static int gz(Model&M,float x,float y){ int i=lrintf(x)+C,j=lrintf(y)+C; return i<0||j<0||i>=N||j>=N?0:M.h[j*N+i]; }
static void limb(Model&M,P3 a,P3 b,float ra,float rb,Mat m){ float l=sqrtf((b.x-a.x)*(b.x-a.x)+(b.y-a.y)*(b.y-a.y)+(b.z-a.z)*(b.z-a.z)); int n=(int)(l*2)+1;
  for(int i=0;i<=n;i++){ float t=i/(float)n,r=ra+(rb-ra)*t,cx=a.x+(b.x-a.x)*t,cy=a.y+(b.y-a.y)*t,cz=a.z+(b.z-a.z)*t; int R=ceilf(r);
    for(int z=-R;z<=R;z++)for(int y=-R;y<=R;y++)for(int x=-R;x<=R;x++){ float px=lrintf(cx)+x-cx,py=lrintf(cy)+y-cy,pz=lrintf(cz)+z-cz; if(px*px+py*py+pz*pz<=r*r+.3f) put(M,lrintf(cx)+x,lrintf(cy)+y,lrintf(cz)+z,m,dir8(px,py),0,z>=R-0?1:0); } } }
struct Clump{ P3 c; float r; };
// leaves around the ends of the branches. full: 0 bare, 1 thick. clumps from number held on sit between the branches and go first
static void leaves(Model&M,const std::vector<Clump>&cl,P3 mid,float R,Mat m,float full,int seed,float flat=.78f,size_t held=999){ for(size_t k=0;k<cl.size();k++){ const Clump&c=cl[k]; if(rnd01(k,seed,7)>full*1.6f||(k>=held&&(16-(int)(k-held))/17.f>(full-.45f)/.5f)) continue; float r=c.r*(.55f+.45f*std::min(1.f,full*1.1f)); int Q=ceilf(r)+1; float tone=rnd01(k,seed,1);
    for(int z=-Q;z<=Q;z++)for(int y=-Q;y<=Q;y++)for(int x=-Q;x<=Q;x++){ float d=sqrtf(x*x+y*y+z*z/(flat*flat)); int X=lrintf(c.c.x)+x,Y=lrintf(c.c.y)+y,ZZ=lrintf(c.c.z)+z; float ns=vnoise(X/2.6f+90,Y/2.6f+90,ZZ/2.2f,seed+3)*2-1; if(d>r+ns*2.0f) continue; if(rnd01(X,Y,ZZ,seed)>.55f+.6f*full) continue; if(!isair(M,X,Y,ZZ)) continue;
      float nx=.55f*x/r+.45f*(X-mid.x)/R,ny=.55f*y/r+.45f*(Y-mid.y)/R,nz=.6f*z/(r*flat)+.4f*(ZZ-mid.z)/R; float l=sqrtf(nx*nx+ny*ny+nz*nz)+1e-3f; put(M,X,Y,ZZ,m,dir8(nx,ny),lrintf(100*nz/l),(int)(tone*255)); } } }
static void grow(Model&M,P3 p,P3 d,float len,float r,int depth,int seed,Mat m,std::vector<Clump>&tips,float leafr,float spread){ P3 q{p.x+d.x*len,p.y+d.y*len,p.z+d.z*len}; limb(M,p,q,r,r*.72f,m); if(depth==0||r<.55f){ tips.push_back({q,leafr*(.8f+.4f*rnd01(seed,3,1))}); return; }
  if(depth<=1) tips.push_back({q,leafr*.8f});
  int n=depth>=3?4:3; float a0=rnd01(seed,1,2)*PI2; for(int i=0;i<n;i++){ float a=a0+i*PI2/n+(rnd01(seed,i,5)-.5f)*.7f,s=spread*(.75f+.5f*rnd01(seed,i,6)); P3 e{d.x*.65f+cosf(a)*s,d.y*.65f+sinf(a)*s,d.z*.75f+.12f}; float l=sqrtf(e.x*e.x+e.y*e.y+e.z*e.z); e.x/=l;e.y/=l;e.z/=l; if(e.z<.06f) e.z=.06f; grow(M,q,e,len*(.74f+.12f*rnd01(seed,i,8)),r*.62f,depth-1,seed*7+i*13+1,m,tips,leafr,spread); } }
static void box(Model&M,int x0,int x1,int y0,int y1,int z0,int z1,Mat m){ for(int z=z0;z<=z1;z++)for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++) put(M,x,y,z,m,x==x0?128:x==x1?0:y==y0?192:64,0,z); }
static const P3 HOUSE={17,17,0};
void build(Model&M,float t){ memset(M.g.data(),0,M.g.size()*sizeof(V)); M.season=t; std::fill(M.h.begin(),M.h.end(),0);
  // ---- the ground, slice by slice
  for(int y=-C;y<C;y++)for(int x=-C;x<C;x++){ float h=ground(x,y); float hx=x-HOUSE.x,hy=y-HOUSE.y; { float w=smooth(27,17,std::max(fabsf(hx),fabsf(hy)*1.2f)); h=h*(1-w)+w*std::min(h,8.f); } // level ground for the cabin
      float al=0,bd=brookd(x,y,&al); bool wet=bd<2.6f&&h>.8f; if(bd<5&&h>1) h-=1.6f*(1-bd/5); int H=(int)floorf(h+.5f); if(H<=0) continue; M.h[(y+C)*N+x+C]=H; uint8_t a=dir8(x,y); float low=std::min(std::min(ground(x+2,y),ground(x-2,y)),std::min(ground(x,y+2),ground(x,y-2))); bool cliff=ground(x,y)-low>2.6f; bool path=wayd(x,y)<2.6f+.8f*(vnoise(x/2.f+7,y/2.f+7,0,9)-.5f);
      for(int z=0;z<=H;z++){ Mat m=z>=H-1&&!cliff?GRASS:ROCK; if(H<=3) m=fabsf(remainderf(atan2f(y,x)+1.17f,PI2))<.55f?PATH:ROCK; if(z==H&&path) m=PATH; if(z==H&&wet) m=FLOW; put(M,x,y,z,m,a,z==H?100:0,m==FLOW?(int)(al*4)%252:0); } }
  // the brook's falls: where the ground drops, the water stands upright
  for(int y=-C+2;y<C-2;y++)for(int x=-C+2;x<C-2;x++){ int H=gz(M,x,y); if(!H) continue; float al; if(brookd(x,y,&al)>=2.6f) continue; int low=99; for(int d=0;d<4;d++){ int nx=x+(d==0)-(d==1),ny=y+(d==2)-(d==3); low=std::min(low,gz(M,nx,ny)); } for(int z=low;z<H;z++) put(M,x,y,z,FLOW,dir8(x,y),0,((int)(al*4)+(H-z)*8)%252); }
  // stones along the shore and by the brook
  for(int i=0;i<46;i++){ float an=rnd01(i,1,1)*PI2,r=shore(an)+(rnd01(i,2,1)-.7f)*5; if(fabsf(remainderf(an+1.17f,PI2))<.32f) continue; float x=cosf(an)*r,y=sinf(an)*r,q=1.6f+2.4f*rnd01(i,3,1)*rnd01(i,4,1)*1.6f; int g=std::max(0,gz(M,x,y)-3); for(int c=-4;c<=6;c++)for(int b=-6;b<=6;b++)for(int a=-6;a<=6;a++) if(a*a+b*b+c*c*1.7f<=q*q+.4f&&g+c>=0) put(M,lrintf(x)+a,lrintf(y)+b,g+c,ROCK,dir8(a,b),c>=1?80:0); }
  for(int i=0;i<16;i++){ int k=1+i%7; float f=rnd01(i,5,2),x=BROOK[k].x+(BROOK[k+1].x-BROOK[k].x)*f,y=BROOK[k].y+(BROOK[k+1].y-BROOK[k].y)*f; float sx=(rnd01(i,6,2)<.5f?-1:1)*4.0f; x+=sx*.6f; y+=sx*.7f; int g=gz(M,x,y); if(!g) continue; for(int c=-1;c<=2;c++)for(int b=-2;b<=2;b++)for(int a=-2;a<=2;a++) if(a*a+b*b+c*c<=2.2f+2*rnd01(i,7,2)) put(M,lrintf(x)+a,lrintf(y)+b,g+c,ROCK,dir8(a,b),c>=1?80:0); }
  // ---- the cabin
  { int hx=HOUSE.x,hy=HOUSE.y,z0=gz(M,hx,hy)-1,W=13,D=9,wh=13; box(M,hx-W-1,hx+W+1,hy-D-1,hy+D+1,z0-3,z0+1,ROCK); box(M,hx-W,hx+W,hy-D,hy+D,z0+2,z0+wh,WALL);
    for(int z=z0+2;z<=z0+wh;z++) for(int s=0;s<4;s++) put(M,hx+(s&1?W:-W),hy+(s&2?D:-D),z,WOOD,s&1?0:128);
    auto win=[&](int x,int y,int zz,int w,int h,bool alongx){ for(int a=-w-1;a<=w+1;a++)for(int b=-1;b<=h;b++){ bool fr=a==-w-1||a==w+1||b==-1||b==h||a==0; int X=alongx?x+a:x,Y=alongx?y:y+a; put(M,X,Y,zz+b,(a==0&&b>=0&&b<h)?WINDOW:fr?WOOD:WINDOW,alongx?(y<hy?192:64):(x<hx?128:0),0,1); } };
    win(hx-8,hy-D,z0+6,2,4,true); win(hx+7,hy-D,z0+6,2,4,true); win(hx-7,hy+D,z0+6,2,4,true); win(hx+6,hy+D,z0+6,2,4,true); win(hx+W,hy,z0+6,3,4,false); win(hx-W,hy,z0+6,2,4,false);
    for(int z=z0+2;z<=z0+10;z++) for(int x=-2;x<=2;x++) put(M,hx-1+x,hy-D,z,(x==-2||x==2||z==z0+10)?WOOD:DOOR,192);
    for(int x=-3;x<=3;x++) for(int y=1;y<=2;y++) put(M,hx-1+x,hy-D-y,z0+1,PLANK,192,100);
    int rz=z0+wh; for(int y=-D-3;y<=D+3;y++){ int k=(D+3)-abs(y); int h=(int)(k*.95f); for(int x=-W-3;x<=W+3;x++){ for(int q=0;q<2;q++){ int zz=rz-1+h+q; bool edge=x==-W-3||x==W+3; put(M,hx+x,hy+y,zz,(edge||((k+30)%4==0&&q==1)|| (q==1&&((x+99+((k/4)&1)*3)%7==0)&&(k%4)==1))?ROOFD:ROOF,y<0?192:64,60); }
        if(x>=-W&&x<=W&&(x==-W||x==W)) for(int zz=rz;zz<rz-1+h;zz++) put(M,hx+x,hy+y,zz,abs(y)<=D?WALL:AIR,x<0?128:0,0,zz); } }
    { int g=rz+6; for(int s=-1;s<=1;s+=2) for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++) if(abs(a)+abs(b)<2) put(M,hx+s*W,hy+a,g+b-1,WINDOW,s<0?128:0,0,1); }
    box(M,hx+6,hx+10,hy+2,hy+6,rz+2,rz+17,ROCK); box(M,hx+5,hx+11,hy+1,hy+7,rz+16,rz+16,ROCK); 
    for(int i=0;i<3;i++) for(int j=0;j<3-i;j++) for(int x=0;x<9;x++) for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++) if(abs(a)+abs(b)<2) put(M,hx+3+x,hy+D+4+j*3+i+a,z0+2+i*3+b,(x==0||x==8)?PLANK:WOOD,64,b>0?60:0); } // logs behind it
  // ---- the pier with a lantern, and a boat
  { float ax=24,ay=-50,dx=.42f,dy=-.907f; for(int i=0;i<PIER;i++) for(int w=-4;w<=4;w++) for(int q=0;q<2;q++){ float x=ax+dx*i-dy*w,y=ay+dy*i+dx*w; put(M,lrintf(x),lrintf(y),4+q,(i%4==3)?WOOD:PLANK,dir8(-dy*w,dx*w),100); }
    for(int i=3;i<PIER;i+=8) for(int s=-1;s<=1;s+=2){ float x=ax+dx*i-dy*4.4f*s,y=ay+dy*i+dx*4.4f*s; limb(M,{x,y,0},{x,y,8},1.1f,1.1f,WOOD); }
    float px=ax+dx*(PIER-3)-dy*-4,py=ay+dy*(PIER-3)+dx*-4; limb(M,{px,py,2},{px,py,20},.9f,.8f,WOOD); limb(M,{px,py,20},{px+3.5f*dx,py+3.5f*dy,20},.7f,.6f,WOOD); int lx=lrintf(px+3.6f*dx),ly=lrintf(py+3.6f*dy); box(M,lx-1,lx+1,ly-1,ly+1,15,18,LANTERN); M.lamp[0]=lx; M.lamp[1]=ly; M.lamp[2]=17; put(M,lx,ly,19,WOOD);
    // the boat, tied up beside it
    float bx=41,by=-43,ba=-.75f; for(int y=-16;y<=16;y++)for(int x=-16;x<=16;x++){ float u=(x*cosf(ba)+y*sinf(ba))/11.5f,v=(-x*sinf(ba)+y*cosf(ba)); float w=5.0f*(1-powf(fabsf(u),2.4f)); if(fabsf(u)>1||fabsf(v)>w+.4f) continue; bool rim=fabsf(v)>w-1.1f||fabsf(u)>.93f; int top=rim?5+(int)(2.2f*fabsf(u)*fabsf(u)):2; for(int z=0;z<=top;z++) put(M,lrintf(bx)+x,lrintf(by)+y,z,rim?(z==top?PLANK:BOAT):WOOD,dir8(x-0,y),z==top?80:0); if(!rim&&(fabsf(u-.35f)<.1f||fabsf(u+.35f)<.1f)) put(M,lrintf(bx)+x,lrintf(by)+y,5,PLANK,0,100); } }
  // ---- trees. leaf amounts and what lies on the ground follow the year
  float leafA= t<.06f? .75f+t*4 : t<.575f?1.f : t<.70f? 1-(t-.575f)/.125f : t<.93f?0.f : (t-.93f)/.07f*.75f; float leafB= t<.05f?.6f+t*8: t<.50f?1.f: t<.64f?1-(t-.5f)/.14f: t<.93f?0.f:(t-.93f)/.07f*.6f;
  { std::vector<Clump> tips; int g=gz(M,-14,-2); P3 b{-14,-2,(float)g-1}; for(int i=0;i<6;i++){ float a=i*PI2/6+.4f; limb(M,{b.x+cosf(a)*8,b.y+sinf(a)*8,b.z-1},{b.x+cosf(a)*2,b.y+sinf(a)*2,b.z+7},1.2f,2.4f,WOOD); }
    limb(M,b,{b.x+1,b.y,b.z+17},4.4f,3.4f,WOOD); grow(M,{b.x+1,b.y,b.z+17},{.05f,0,1},15,3.3f,3,11,WOOD,tips,7.8f,.74f); { float zz=0; for(auto&c:tips) zz=std::max(zz,c.c.z); for(auto&c:tips) c.c.z=std::min(c.c.z,b.z+76); } size_t held=tips.size(); for(int i=0;i<17;i++){ float k=(i+.5f)/17,cz=1-1.45f*k,rr=sqrtf(1-cz*cz),an=i*2.39996f; tips.push_back({{b.x+1+21*rr*cosf(an),b.y+21*rr*sinf(an),b.z+57+17*cz},8.4f+2.2f*rnd01(i,4,4)}); } P3 mid{b.x+1,b.y,b.z+56}; leaves(M,tips,mid,27,LEAFA,leafA,21,.9f,held); }
  auto small=[&](float x,float y,float h,int seed,Mat wood,Mat leaf,float full,float lr,float sp){ std::vector<Clump> tips; int g=gz(M,x,y); limb(M,{x,y,(float)g-1},{x+1,y,g+h*.42f},1.7f,1.3f,wood); grow(M,{x+1,y,g+h*.42f},{.1f,.05f,1},h*.24f,1.2f,2,seed,wood,tips,lr,sp); leaves(M,tips,{x+1,y,g+h*.8f},h*.42f,leaf,full,seed+40,1.0f); };
  small(-37,31,42,5,BIRCH,LEAFB,leafB,6.0f,.60f); small(-27,42,34,9,BIRCH,LEAFB,leafB,5.2f,.55f); small(46,8,33,14,WOOD,LEAFB,leafB,5.6f,.70f);
  auto spruce=[&](float x,float y,float h,float r,int seed){ int g=gz(M,x,y); limb(M,{x,y,(float)g-1},{x,y,g+h-3},1.5f,.7f,WOOD); for(int z=5;z<h;z++){ float k=1-(z-5)/(h-5),st=fmodf(z,6.5f)/6.5f,R=r*k*(1.12f-.62f*st)+.6f; int Q=ceilf(R)+1; for(int b=-Q;b<=Q;b++)for(int a=-Q;a<=Q;a++){ float d=hypotf(a,b),an=atan2f(b,a); if(d>R+.9f*sinf(an*7+seed+floorf(z/6.5f)*2)+.3f) continue; if(!isair(M,lrintf(x)+a,lrintf(y)+b,g+z)) continue; put(M,lrintf(x)+a,lrintf(y)+b,g+z,SPRUCE,dir8(a,b),st<.25f?-40:30,(int)(st*255)); } } };
  spruce(45,24,34,8.5f,1); spruce(39,35,26,7,2); spruce(-2,48,30,8,5); spruce(49,-13,24,6.5f,3);
  // ---- small things: bushes, flowers, reeds, fallen leaves, tufts
  for(int i=0;i<13;i++){ float an=rnd01(i,1,31)*PI2,r=(.45f+.45f*rnd01(i,2,31))*shore(an),x=cosf(an)*r,y=sinf(an)*r; if(brookd(x,y,0)<6||wayd(x,y)<6||hypotf(x+14,y+2)<11||(fabsf(x-HOUSE.x)<19&&fabsf(y-HOUSE.y)<17)) continue; int g=gz(M,x,y); if(g<3) continue; std::vector<Clump> c{{{x,y,g+2.f},2.6f+1.6f*rnd01(i,3,31)},{{x+2.5f,y+1.5f,g+1.5f},2.4f}}; leaves(M,c,{x,y,(float)g},5,BUSH,1,60+i,.9f); }
  for(int y=-C;y<C;y++)for(int x=-C;x<C;x++){ int g=gz(M,x,y); if(g<3||M.at(x+C,y+C,g).m!=GRASS||!isair(M,x,y,g+1)) continue; float f=vnoise(x/9.f+20,y/9.f+20,0,44),q=rnd01(x,y,1,45);
      if(f>.70f&&q<.16f) put(M,x,y,g+1,FLOWER,0,100); else if(q>.975f){ put(M,x,y,g+1,REED,dir8(x,y),60); if(q>.99f) put(M,x,y,g+2,REED,dir8(x,y),60); } }
  for(int i=0;i<40;i++){ float an=(i%4==0?2.75f:i%4==1?.62f:i%4==2?3.05f:5.55f)+.10f*(rnd01(i,1,51)-.5f)*2,r=shore(an)+1.5f+4*rnd01(i,2,51),x=cosf(an)*r,y=sinf(an)*r; if(brookd(x,y,0)<5) continue; int h=3+5*rnd01(i,3,51); for(int z=0;z<h;z++) if(isair(M,lrintf(x),lrintf(y),z)) put(M,lrintf(x),lrintf(y),z,REED,0,0); }
}
