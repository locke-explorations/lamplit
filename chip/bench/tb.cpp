// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Whole chip at its pins: cartridge, screen memory, screen. Same bench for the source (rtl) and the finished netlist (gate).
#include "Vchromatic.h"
#include "verilated.h"
#include <cstdio>
#include <cstring>
#include <vector>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
static long memfight=0; // quarter clocks in which chip and memory both drive the memory pins
struct Psram{ std::vector<uint8_t> m=std::vector<uint8_t>(8<<20,0); bool ce=true,ck=false; int k=0; uint8_t cmd[6]; int rl=5,wl=5; uint8_t mr[16]={0,0x0d,0x03,0,0,0,0,0,0}; uint32_t a=0; bool out=false; uint8_t dq=0; bool dqs=false; long err=0,rd=0,wr=0;
 static int RL(int c){ const int t[]={3,4,5,6,7,5,5,5}; return t[c&7]; } static int WL(int c){ switch(c&7){case 0:return 3;case 4:return 4;case 2:return 5;case 6:return 6;case 1:return 7;} return 5; }
 void step(bool ce_n,bool clk,uint8_t d,bool den,bool dm,bool dmen){
  if(ce_n){ out=false; dqs=false; k=0; ce=true; ck=clk; return; }
  if(ce){ ce=false; k=0; ck=clk; dqs=false; out=false; return; }
  if(clk==ck) return; ck=clk; int n=k++, cyc=n>>1; bool fall=n&1;       // n = clock edge number
  if(n<6){ cmd[n]=d; if(!den) err++; if(n==5){ a=(cmd[2]<<24)|(cmd[3]<<16)|(cmd[4]<<8)|cmd[5]; } return; }
  uint8_t c=cmd[0];
  if(c==0xc0){ if(n==6){ mr[a&15]=d; if((a&15)==0) rl=RL(d>>2); if((a&15)==4) wl=WL(d>>5); } return; }
  if(c==0xa0){ int i=n-2*(2+wl); if(i>=0){ if(!dmen||!den) err++; else if(!dm) m[(a+i)&0x7fffff]=d; wr++; } return; }
  if(c==0x20||c==0x40){ if(den&&n>8) err++; int i=n-2*(2+rl); out=n>=8; if(i>=0){ dq=c==0x20?m[(a+i)&0x7fffff]:mr[(a+(i&1))&15]; dqs=!fall; rd++; } else dqs=false; return; }
 } };
// the two chips on the two-wire bus (battery charger 0x6b, sound chip 0x18): acknowledge everything, note every register written
struct I2C{ bool sc=true,sd=true,act=false,pull=false,rd=false; int bit=0,n=0; uint8_t sh=0,ad=0,rg=0; uint8_t reg[128][256]={}; bool seen[128][256]={}; std::string log;
 void step(bool scl,bool sda){ if(sc&&scl&&sd&&!sda){ act=true; bit=0; n=0; pull=false; rd=false; } else if(sc&&scl&&!sd&&sda){ act=false; pull=false; }
  else if(act&&!sc&&scl){ if(bit<8&&!(rd&&n>0)) sh=(sh<<1)|sda; }
  else if(act&&sc&&!scl){ if(bit==0&&n==0&&!started){ started=true; goto out; }
    bit++; if(bit==8){ if(n==0){ ad=sh>>1; rd=sh&1; pull=true; } else if(!rd){ if(n==1) rg=sh; else { if(!seen[ad][rg]||reg[ad][rg]!=sh){ char b[64]; snprintf(b,64," %02x:%02x=%02x",ad,rg,sh); log+=b; } seen[ad][rg]=true; reg[ad][rg]=sh; rg++; } pull=true; } else pull=false; }
    else if(bit==9){ bit=0; n++; pull=false; if(rd) pull=!((reg[ad][rg]>>7)&1); }
    else if(rd&&n>0) pull=!((reg[ad][rg]>>(7-bit))&1); }
  out: if(!act||(sc&&scl&&sd&&!sda)) started=false; sc=scl; sd=sda; } bool started=false; };
static uint64_t H=0xcbf29ce484222325ull; static inline void h(uint64_t v){ H^=v; H*=0x100000001b3ull; H^=H>>29; }
int main(int argc,char**argv){
 Verilated::commandArgs(argc,argv); std::string rom=argv[1]; int frames=atoi(argv[2]); std::string out=argv[3]; bool newboard=argc>4&&atoi(argv[4]); long stopat=argc>5?atol(argv[5]):-1; 
 std::vector<uint8_t> R(1<<20,0xff); FILE*f=fopen(rom.c_str(),"rb"); size_t got=fread(R.data(),1,R.size(),f); fclose(f); (void)got;
 Vchromatic t; Psram p; FILE*lg=fopen((out+".hash").c_str(),"w"); std::vector<uint8_t> fb(160*144*3); const int OFF=40; int x=0,y=-1,ph=0,fr=0; bool hs=true,vs=true,len=false,pdot=false,pck=false; long half=0,cyc=0; long fight=0,fightcart=0,cartdrive=0,reads=0; uint8_t trip[3]; int bank=1; long lastlog=0;
 t.buttons_a=0;t.buttons_b=0;t.buttons_dpad_down=0;t.buttons_dpad_left=0;t.buttons_dpad_right=0;t.buttons_dpad_up=0;t.buttons_sel=0;t.buttons_start=0;t.buttons_menu=1;
 t.cart_audin=0;t.cart_det=0;t.clk_24=0;t.clk_27=0;t.esp32_uart0_tx=1;t.i2s_din=0;t.i2s_dout=0;t.i2s_ws=0;t.ir_rx=1;t.lcd_te=0;t.link_in=1;t.link_sd=1;t.power_down_io=1;t.power_on_fpga=0;t.power_usbc_flip=0;t.power_vbus_det=0;t.power_version=newboard?0:1;
 t.qspi_clk=0;t.qspi_cs_n=1;t.qspi_hd=1;t.qspi_miso=1;t.qspi_mosi=1;t.qspi_wp_n=1;t.serial_rx=1;t.usb_d_n=0;t.usb_d_p=0;t.usb_fs_dn=0;t.usb_fs_dp=0;t.usb_pullup=0;t.usb_se_dn=0;t.usb_se_dp=0;t.vbat_adc_n=0;t.vbat_adc_p=0;t.i2c_scl=1;t.i2c_sda=1;t.cart_rst=1;t.link_clk=1;t.cart_d=0xff;
 t.clk_fpga=0; t.eval(); static I2C iic; long low[12]={0}; uint16_t la=0;
 const char*sp=getenv("SCRIPT"); std::string script=sp?sp:""; bool demo=getenv("NOCART")!=nullptr;
 auto event=[&](int pic){ size_t i=0; while(i<script.size()){ size_t e=script.find(',',i); if(e==std::string::npos) e=script.size(); std::string w=script.substr(i,e-i); i=e+1; int p2; char k[16]; int v; if(sscanf(w.c_str(),"%d:%15[a-z]=%d",&p2,k,&v)==3&&p2==pic){ std::string q=k;
   if(q=="off") t.power_on_fpga=v; else if(q=="a") t.buttons_a=v; else if(q=="b") t.buttons_b=v; else if(q=="sel") t.buttons_sel=v; else if(q=="start") t.buttons_start=v; else if(q=="menu") t.buttons_menu=!v; else if(q=="up") t.buttons_dpad_up=v; else if(q=="down") t.buttons_dpad_down=v; else if(q=="left") t.buttons_dpad_left=v; else if(q=="right") t.buttons_dpad_right=v; else if(q=="det") t.cart_det=v; else { printf("unknown event %s\n",k); exit(1);} printf("%s at tick %d: %s=%d\n",out.c_str(),pic,k,v); } } }; event(0);
 while(fr<frames){
  t.clk_fpga=!t.clk_fpga; half++; t.eval();
  // screen memory: every quarter of its clock
  p.step(t.ps_ce_n,t.ps_clk,t.ps_dq__out,t.ps_dq__en!=0,t.ps_dqs__out,t.ps_dqs__en!=0);
  uint8_t dq=(uint8_t)((t.ps_dq__out&t.ps_dq__en)|((p.out?p.dq:0)&~t.ps_dq__en)); bool dqs=t.ps_dqs__en?t.ps_dqs__out:(p.out&&p.dqs);
  // MEMDELAY: the memory's answer reaches the chip n quarter clocks later (its own delay plus the way there and back)
  { static const int n=getenv("MEMDELAY")?atoi(getenv("MEMDELAY")):0; static uint8_t q[8]={0}; static bool o[8]={0},s2[8]={0}; static int w=0; w=(w+1)&7; q[w]=p.dq; o[w]=p.out; s2[w]=p.dqs; int r=(w-n)&7;
    if(n){ dq=(uint8_t)((t.ps_dq__out&t.ps_dq__en)|((o[r]?q[r]:0)&~t.ps_dq__en)); dqs=t.ps_dqs__en?t.ps_dqs__out:(o[r]&&s2[r]); }
    if((t.ps_dq__en||t.ps_dqs__en)&&(n?o[r]:p.out)) memfight++; }
  // MEMFAULT: how a memory that doesn't answer well looks. dead0/dead1: lines rest low/high; bit: DQ3 stuck low; late: strobe and data half a memory clock late
  { static const char*mf=getenv("MEMFAULT"); static const int mk=!mf?0:!strcmp(mf,"dead0")?1:!strcmp(mf,"dead1")?2:!strcmp(mf,"bit")?3:!strcmp(mf,"nodqs")?4:0;
    if(mk==1){ dq=(uint8_t)(t.ps_dq__out&t.ps_dq__en); dqs=t.ps_dqs__en&&t.ps_dqs__out; }
    else if(mk==2){ dq=(uint8_t)((t.ps_dq__out&t.ps_dq__en)|(uint8_t)~t.ps_dq__en); dqs=t.ps_dqs__en?t.ps_dqs__out:true; }
    else if(mk==3) dq&=(uint8_t)~8; else if(mk==4) dqs=t.ps_dqs__en&&t.ps_dqs__out; }
  // cartridge behind the level shifter: DIR_E high = cartridge to chip
  bool en=t.cart_ctrl_oe, dir=t.cart_data_dir_e; uint16_t a=t.cart_a; bool rd=!t.cart_rd&&t.cart_wr;
  bool cd=rd&&!(a&0x8000); uint8_t cv=(cd&&!demo)?((a&0x4000)?R[bank*0x4000+(a&0x3fff)]:R[a&0x3fff]):0xff;
  uint8_t de=t.cart_d__en; if(de){ cartdrive++; if(dir&&(en||!newboard)) fight++; } if(!dir&&cd) fightcart++;
  uint8_t cdin=dir?cv:0xff; cdin=(uint8_t)((t.cart_d__out&de)|(cdin&~de));
  t.ps_dq=dq; t.ps_dqs=dqs; t.cart_d=cdin; t.i2c_scl=t.i2c_scl__en?t.i2c_scl__out:1; iic.step(t.i2c_scl__en?t.i2c_scl__out:1,(t.i2c_sda__en?t.i2c_sda__out:1)&&!iic.pull); t.i2c_sda=(t.i2c_sda__en?t.i2c_sda__out:1)&&!iic.pull; t.cart_rst=t.cart_rst__en?t.cart_rst__out:1; t.link_clk=t.link_clk__en?t.link_clk__out:1;
  t.eval();
  // every output pin, once per clock of the light block
  if((half&3)==0){ cyc++; if(cyc%1123584==0){ int tick=(int)(cyc/1123584); event(tick); if(tick>=frames){ printf("%s time up\n",out.c_str()); break; } } low[0]+=!t.cart_rd; low[1]+=!t.cart_wr; low[2]+=!t.cart_cs; low[3]+=t.cart_a!=la; la=t.cart_a; low[4]+=t.cart_pwr_en; low[5]+=t.cart_ctrl_oe; low[6]+=!t.serial_tx; low[7]+=t.lcd_pwm; low[8]+=t.lcd_db!=0; low[9]+=t.audio_codec_din; low[10]+=t.rgb_led_en; low[11]+=!t.esp32_ctrl_en||!t.esp32_ctrl_io0; if(cd) reads++;
   uint64_t v1=(uint64_t)t.cart_a|(uint64_t)t.cart_clk<<16|(uint64_t)t.cart_cs<<17|(uint64_t)t.cart_ctrl_oe<<18|(uint64_t)(t.cart_d__out&de)<<19|(uint64_t)de<<27|(uint64_t)t.cart_data_dir_e<<35|(uint64_t)t.cart_pwr_en<<36|(uint64_t)t.cart_rd<<37|(uint64_t)t.cart_wr<<38|(uint64_t)t.cart_rst__en<<39|(uint64_t)t.lcd_db<<40|(uint64_t)t.lcd_dotclk<<46|(uint64_t)t.lcd_enable<<47|(uint64_t)t.lcd_hsync<<48|(uint64_t)t.lcd_vsync<<49|(uint64_t)t.lcd_pwm<<50|(uint64_t)t.lcd_reset<<51|(uint64_t)t.lcd_spi_csx<<52|(uint64_t)t.lcd_spi_sclk<<53|(uint64_t)t.lcd_spi_sda<<54|(uint64_t)t.link_clk__en<<55|(uint64_t)t.link_clk_dir<<56|(uint64_t)t.link_out<<57|(uint64_t)t.link_sd_dir<<58|(uint64_t)t.power_chg_en<<59|(uint64_t)t.ir_led<<60|(uint64_t)t.i2s_bclk<<61|(uint64_t)t.rgb_led_en<<62;
   uint64_t v2=(uint64_t)t.audio_codec_adc_sel|t.audio_codec_bclk<<1|t.audio_codec_din<<2|t.audio_codec_mclk<<3|t.audio_codec_reset<<4|t.audio_codec_wclk<<5|t.esp32_ctrl_en<<6|t.esp32_ctrl_io0<<7|t.esp32_uart0_rx<<8|t.i2c_scl__en<<9|t.i2c_sda__en<<10|t.rgb_led_b<<11|t.rgb_led_g<<12|t.rgb_led_r<<13|t.sdio_ls<<14|t.serial_tx<<15|t.ps_ce_n<<16|t.ps_clk<<17|(t.ps_dq__out&t.ps_dq__en)<<18;
   h(v1); h(v2); if(cyc>=stopat&&stopat>=0&&cyc<stopat+4000) fprintf(lg,"%ld %016llx %016llx\n",cyc,(unsigned long long)v1,(unsigned long long)v2);
   if((cyc&0xfffff)==0){ printf("%s at %ld: reads %ld drives %ld fight %ld/%ld mem r%ld w%ld faults %ld mr0 %02x rl%d wl%d | vs %d lines %d de-lines %d lcd rst %d pwr %d oe %d dir %d a %04x rst_en %d\n",out.c_str(),cyc,reads,cartdrive,fight,fightcart,p.rd,p.wr,p.err,p.mr[0],p.rl,p.wl,(int)vs,y,fr,t.lcd_reset,t.cart_pwr_en,t.cart_ctrl_oe,t.cart_data_dir_e,t.cart_a,t.cart_rst__en); fflush(stdout);} if(stopat<0&&(cyc%65536)==0) fprintf(lg,"%ld %016llx\n",cyc,(unsigned long long)H); if(stopat>=0&&cyc>stopat+4000) break; }
  // what the panel gets: one 6-bit color per dot clock, three to a pixel
  bool dot=t.lcd_dotclk;
  if(dot&&!pdot){ if(!t.lcd_vsync&&vs){ if(y>=0){ char nm[256]; snprintf(nm,256,"%s_%03d.ppm",out.c_str(),fr); FILE*g=fopen(nm,"wb"); fprintf(g,"P6\n160 144\n255\n"); fwrite(fb.data(),1,fb.size(),g); fclose(g); long lit=0; for(auto c:fb) lit+=c!=0;
       printf("%s picture %d clock %ld nonblack %ld cartridge reads %ld drives %ld | both sides driving: chip/shifter %ld shifter/cartridge %ld | memory reads %ld writes %ld faults %ld\n",out.c_str(),fr,cyc,lit,reads,cartdrive,fight,fightcart,p.rd,p.wr,p.err); printf("   cart rd/wr/cs low %ld/%ld/%ld address changes %ld power %ld shifter %ld | to second processor low %ld en/io0 low %ld | backlight %.3f screen data %ld sound %ld led %ld | bus%s\n",low[0],low[1],low[2],low[3],low[4],low[5],low[6],low[11],low[7]/1118481.0,low[8],low[9],low[10],iic.log.c_str()); iic.log.clear(); for(auto&q:low) q=0;
 fflush(stdout); fflush(lg); fr++; } y=-1; }
   if(!t.lcd_hsync&&hs){ len=false; } if(t.lcd_enable){ if(!len){ len=true; y++; x=0; ph=0; } trip[ph++]=t.lcd_db; if(ph==3){ ph=0; if(x>=OFF&&x<160+OFF&&y>=0&&y<144) for(int i=0;i<3;i++) fb[(y*160+x-OFF)*3+i]=(trip[i]<<2)|(trip[i]>>4); x++; } }
   vs=t.lcd_vsync; hs=t.lcd_hsync; } pdot=dot;
  if(cyc>1200000L*(frames+20)){ printf("%s gave up\n",out.c_str()); break; }
 }
 printf("%s done %ld clocks, screen lines %d, chip and memory both driving %ld\n",out.c_str(),cyc,y,memfight); fclose(lg); return 0; }
