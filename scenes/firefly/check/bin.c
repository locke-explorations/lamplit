// SPDX-License-Identifier: GPL-3.0-only
// bin rom.gbc pictures out.u16: plays a cartridge in binjgb, the player on many web pages, and stores every picture as 15-bit colors
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "emulator.h"
int main(int argc,char**argv){
  EmulatorInit in; memset(&in,0,sizeof in); FILE*f=fopen(argv[1],"rb"); fseek(f,0,SEEK_END); long n=ftell(f); rewind(f); in.rom.data=malloc(n); in.rom.size=n; if(fread(in.rom.data,1,n,f)!=(size_t)n)return 1; fclose(f);
  in.audio_frequency=48000; in.audio_frames=4096; in.random_seed=1; Emulator*e=emulator_new(&in); if(!e)return 2; f=fopen(argv[3],"wb"); JoypadButtons j; memset(&j,0,sizeof j); emulator_set_joypad_buttons(e,&j);
  int k=0,want=atoi(argv[2]); Ticks t=0;
  while(k<want){ t+=70224; EmulatorEvent v; do{ v=emulator_run_until(e,t); if(v&EMULATOR_EVENT_NEW_FRAME){ FrameBuffer*b=emulator_get_frame_buffer(e); static unsigned short o[23040]; for(int i=0;i<23040;i++){unsigned c=((unsigned*)b)[i]; o[i]=(c>>3&31)|(c>>11&31)<<5|(c>>19&31)<<10;} fwrite(o,2,23040,f); k++; } if(v&EMULATOR_EVENT_INVALID_OPCODE)return 3; }while(!(v&EMULATOR_EVENT_UNTIL_TICKS)); }
  printf("binjgb %d pictures\n",k); return 0; }
