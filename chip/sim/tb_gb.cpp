#include <string>
#include <cstring>
// SPDX-License-Identifier: GPL-3.0-only
// The whole thing: test cartridge -> Game Boy core -> light engine -> picture. Checked against uc.h pixel by pixel.
#include "Vsim_top.h"
#include "verilated.h"
#include "uc.h"
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <vector>
static uint8_t mem[1<<23],rom[1<<23]; static Vsim_top*t; static uint64_t cyc=0,used=0,stock=0; 
// A game may write the table while a picture is being drawn. Each write is kept with the pixel it came before, so every pixel is judged by the
// table that held for it.
struct Write{ int before; uint8_t a,d; };
template<class F> static void stretches(const uc::Regs&start,const std::vector<Write>&w,F use){ uc::Regs r=start; int from=0; for(size_t i=0;i<=w.size();i++){ int to=i<w.size()?w[i].before:23040; if(to>from){ use(r,from,to); from=to; } if(i<w.size()) uc::poke(r,w[i].a,w[i].d); } }
static void compose(const uint16_t*px,const uint8_t*tag,const uc::Regs&start,const std::vector<Write>&w,const uint32_t F[72][80],uint8_t*out){ static uint8_t whole[69120];
  stretches(start,w,[&](const uc::Regs&r,int from,int to){ uc::compose(px,tag,r,F,whole); memcpy(out+3*from,whole+3*from,3*(to-from)); }); }
// uc::capture knows one table a picture. So every mark in use gets a label of its own, in a table made for this picture.
static void capture(const uint16_t*px,const uint8_t*tag,const uc::Regs&start,const std::vector<Write>&w,uint32_t raw[72][80]){
  static uint8_t label[23040]; int of[256],used=0; for(int&v:of) v=-1; uc::Regs all; memset(&all,0,sizeof all); all.ctl=3;
  stretches(start,w,[&](const uc::Regs&r,int from,int to){ for(int i=from;i<to;i++){ uint8_t m=uc::mark(r,tag[i]); if(of[m]<0){ if(used==128){ printf("more than 128 marks in one picture\n"); exit(2); } of[m]=used++; (of[m]<64?all.mat:all.alt)[of[m]&63]=m; } label[i]=(uint8_t)of[m]; } });
  uc::capture(px,label,all,raw); }
struct Job{ bool light,rd; uint32_t a; int len; }; static std::deque<Job> q; static Job cur; static bool act=false; static int ph=0;
int main(int c,char**v){ Verilated::commandArgs(c,v); FILE*f=fopen(v[1],"rb"); fread(rom,1,sizeof rom,f); fclose(f); int nf=atoi(v[2]); FILE*o1=fopen(v[3],"wb"),*o0=fopen(v[4],"wb"); int from=c>5?atoi(v[5]):0;
  t=new Vsim_top; uc::init(); static uint16_t px[23040]; static uint8_t tag[23040]; static uc::Mem M; static uint32_t Fd[72][80],Fn[72][80]; static uint8_t ref[69120],got[69120]; uc::Regs rg; memset(&rg,0,sizeof rg);
  t->reset_n=0; int fr=0,n=0,g=0; bool vs=false,lw=false,nr=false,ref_ok=false; long bad=0,badf=0,good=0; double worst=0; uint64_t t0=0; bool run=false; std::vector<Write> writes; static long when[23040]; long step=0; const int LATER=3; uc::Regs cur_rg=rg;
  while(fr<nf){ if(cyc==400) t->reset_n=1; { struct K{int a,b,m;}; static std::vector<K> ks; static bool rd=false; if(!rd){ rd=true; const char*e=getenv("KEYS"); std::string z=e?e:""; const char*nm[8]={"A","B","SELECT","START","UP","DOWN","LEFT","RIGHT"}; size_t o=0; while(o<z.size()){ size_t c2=z.find(',',o); if(c2==std::string::npos) c2=z.size(); int a,b; char k[16]; if(sscanf(z.substr(o,c2-o).c_str(),"%d:%d:%15s",&a,&b,k)==3){ for(int q2=0;q2<8;q2++) if(!strcmp(k,nm[q2])) ks.push_back({a,b,1<<q2}); } o=c2+1; } } int m=0; for(auto&k:ks) if(fr>=k.a&&fr<k.b) m|=k.m; t->btn=m; }
    bool wn=false,dn=false,dv=false; uint16_t dout=0; t->clk=0; if((cyc&3)==2) t->hclk=0; if((cyc&1)) t->pclk=0; t->eval();
    if(t->m_req) q.push_back({true,(bool)t->m_rnw,t->m_addr,t->m_len}); if(cyc%7296==0) for(int i=0;i<3;i++) q.push_back({false,i>0,0,320});
    if(!act&&!q.empty()){ size_t k=0; for(size_t i=0;i<q.size();i++) if(!q[i].light){k=i;break;} cur=q[k]; q.erase(q.begin()+k); act=true; ph=-(cur.rd?16:9); }
    if(act){ (cur.light?used:stock)++; if(ph>=0&&ph<cur.len/2&&cur.light){ uint32_t a=(cur.a+2*ph)&0x7fffff; if(cur.rd){ dv=true; dout=mem[a]|mem[a+1]<<8; } else { wn=true; mem[a]=t->m_din; mem[a+1]=t->m_din>>8; } if(ph==cur.len/2-1) dn=true; } ph++; if(ph==cur.len/2+3) act=false; }
    t->m_wnext=wn; t->m_done=dn; t->m_dvalid=dv; t->m_dout=dout; t->rom_d=(t->rom_a<0x8000)?rom[t->rom_a]:0xff; t->eval();
    if(t->out_valid&&g<23040){ got[3*g]=t->out_rgb>>12; got[3*g+1]=(t->out_rgb>>6)&63; got[3*g+2]=t->out_rgb&63; g++; }
    if(run&&!t->busy){ run=false; double ms=(cyc-t0)/67108.864; if(ms>worst) worst=ms; }
    bool he=(cyc&3)==0;
    if(he){ step++; if(t->lt_wr!=lw){ lw=t->lt_wr; uc::poke(rg,t->lt_a,t->lt_d); if(n){ // the light from everywhere (C0 to C2) is added three steps after a pixel's mark is looked up
        int b=n; if(t->lt_a>=0xc0&&t->lt_a<=0xc2) while(b&&step<=when[b-1]+LATER) b--; auto at=writes.end(); while(at!=writes.begin()&&(at-1)->before>b) --at; writes.insert(at,{b,(uint8_t)t->lt_a,(uint8_t)t->lt_d}); } } if(t->px_v&&n<23040){ px[n]=t->px_c; tag[n]=t->px_t; when[n]=step; n++; }  }
    t->clk=1; if(he) t->hclk=1; if(!(cyc&1)) t->pclk=1; t->eval(); cyc++;
    static uint64_t fsat=0; if(t->vsync&&!vs) fsat=cyc+40; vs=t->vsync; // let the last pixels drain
    if(fsat&&cyc==fsat){ fsat=0; // the engine saw the frame start a few clocks ago
      { static uint64_t last=0; uint32_t clk=(uint32_t)((cyc-last)/16); last=cyc; if(fr>=from&&n==23040){ static uint8_t six[69120]; if((cur_rg.ctl&1)&&g==23040) memcpy(six,got,69120); else for(int i=0;i<23040;i++) for(int k=0;k<3;k++){ int z=(px[i]>>(5*k))&31; six[3*i+k]=(z<<1)|(z>>4); } fwrite(six,1,69120,o1); fwrite(px,2,23040,o1); fwrite(tag,1,23040,o1); fwrite(&cur_rg,1,132,o1); fwrite(&clk,4,1,o1); fflush(o1); } }
      if(n==23040){ bool on=cur_rg.ctl&1; compose(px,tag,cur_rg,writes,Fd,ref); long b=0; if(g!=23040) b=-1; else for(int i=0;i<69120;i++) b+=got[i]!=ref[i]; if(on&&ref_ok){ good++; if(b){ bad+=b; badf++; if(badf<6) printf("frame %d: %ld wrong, %d pixels out\n",fr,b,g); } }
        if(0){ if(on) for(int i=0;i<69120;i++) got[i]=(got[i]<<2)|(got[i]>>4); static uint8_t pl[69120]; for(int i=0;i<23040;i++) for(int k=0;k<3;k++){ int z=(px[i]>>(5*k))&31; pl[3*i+k]=(z<<3)|(z>>2); } fwrite(on?got:pl,1,69120,o1); fwrite(pl,1,69120,o0); } }
      else if(fr>2) printf("frame %d: %d pixels\n",fr,n);
      if(t->busy&&!run){ if(nr){ memcpy(Fd,Fn,sizeof Fd); ref_ok=true; } if(n==23040){ capture(px,tag,cur_rg,writes,M.raw); uc::light(M); memcpy(Fn,M.F,sizeof Fn); nr=true; } run=true; t0=cyc-38; }
      if(fr%50==0){ printf("frame %d, light %s, light pictures up to %.2f ms, checked %ld frames, wrong %ld\n",fr,(rg.ctl&1)?"on":"off",worst,good,badf); fflush(stdout); used=stock=0; }
      n=0; g=0; writes.clear(); fr++; }
    if(!t->px_v&&n==0) cur_rg=rg; // table as it stands when the picture starts
  }
  printf("TOTAL frames checked %ld, frames with any wrong pixel %ld, wrong channels %ld, slowest light picture %.2f ms\n",good,badf,bad,worst); t->final(); return badf||!good; }
