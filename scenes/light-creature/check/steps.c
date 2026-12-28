// SPDX-License-Identifier: GPL-3.0-only
// ./steps rom steps out.bin keys, with the core of SameBoy 1.0.x (BOOT: its cgb_boot.bin): after every step of the creature its 1024 cells, middle (4 bytes), and the refresh count
#include "Core/gb.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static GB_gameboy_t gb; static uint32_t pix[256*224]; static int fr,n,want; static FILE*out; static struct{int a,b,k;}ev[400]; static int ne;
static void logcb(GB_gameboy_t*g,const char*s,GB_log_attributes_t a){} static uint32_t enc(GB_gameboy_t*g,uint8_t r,uint8_t gg,uint8_t b){return 0;}
static void vb(GB_gameboy_t*g,GB_vblank_type_t t){ fr++; for(int k=0;k<8;k++){int on=0;for(int i=0;i<ne;i++)if(ev[i].k==k&&fr>=ev[i].a&&fr<ev[i].b)on=1;GB_set_key_state(g,(GB_key_t)k,on);} }
static bool wcb(GB_gameboy_t*g,uint16_t a,uint8_t d){ if(a==0xFFCE&&d==1){ static uint8_t b[1032]; for(int i=0;i<1024;i++)b[i]=GB_safe_read_memory(g,0xC800+i); for(int i=0;i<4;i++)b[1024+i]=GB_safe_read_memory(g,0xC620+i); b[1028]=fr; b[1029]=fr>>8; b[1030]=fr>>16; fwrite(b,1,1032,out); n++; } return true; }
int main(int c,char**v){
 if(c<4){fprintf(stderr,"usage: steps rom steps out.bin [keys]\n");return 2;}
 const char*boot=getenv("BOOT"); if(!boot||!*boot){fprintf(stderr,"set BOOT to cgb_boot.bin\n");return 2;}
 GB_init(&gb,0x205); GB_set_log_callback(&gb,logcb); GB_set_pixels_output(&gb,pix); GB_set_rgb_encode_callback(&gb,enc); GB_set_turbo_mode(&gb,true,true); GB_set_vblank_callback(&gb,vb); GB_set_write_memory_callback(&gb,wcb); GB_set_rendering_disabled(&gb,true);
 if(GB_load_boot_rom(&gb,boot))return 2; if(GB_load_rom(&gb,v[1]))return 1; want=atoi(v[2]); out=fopen(v[3],"wb"); if(!out){perror(v[3]);return 1;}
 static const char*N[8]={"RIGHT","LEFT","UP","DOWN","A","B","SELECT","START"};
 if(c>4){
  size_t len=strlen(v[4])+1; char*s=malloc(len); if(!s){fclose(out);return 1;} memcpy(s,v[4],len);
  for(char*q=strtok(s,",");q;q=strtok(0,",")){
   int a,b; char k[20];
   if(sscanf(q,"%d:%d:%19s",&a,&b,k)==3){
    int found=-1; for(int i=0;i<8;i++)if(!strcmp(k,N[i])){found=i;break;}
    if(found<0){fprintf(stderr,"unknown key: %s\n",k);free(s);fclose(out);return 1;}
    if(ne>=400){fprintf(stderr,"too many key events (max 400)\n");free(s);fclose(out);return 1;}
    ev[ne].a=a; ev[ne].b=b; ev[ne].k=found; ne++;
   }
  }
  free(s);
 }
 while(n<want&&fr<400000)GB_run(&gb); fclose(out); printf("%d steps in %d refreshes\n",n,fr); return 0; }
