// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
#include "uc.h"
#include <cstdio>
using namespace uc;
int main(){ init(); FILE*f=fopen("tables.vh","w");
 fprintf(f,"function [7:0] f_lin(input [4:0] i); case(i)\n"); for(int i=0;i<32;i++) fprintf(f,"5'd%d: f_lin=8'd%d; ",i,LIN[i]); fprintf(f,"endcase endfunction\n");
 fprintf(f,"function [7:0] f_tcell(input [3:0] i); case(i)\n"); for(int i=0;i<16;i++) fprintf(f,"4'd%d: f_tcell=8'd%d; ",i,TCELL[i]); fprintf(f,"endcase endfunction\n");
 fprintf(f,"function [7:0] f_wt(input [2:0] n, input [4:0] i); case({n,i})\n"); for(int n=0;n<4;n++) for(int i=0;i<(1<<n);i++) fprintf(f,"{3'd%d,5'd%d}: f_wt=8'd%d; ",n,i,WT[n][i]); fprintf(f,"default: f_wt=8'd64; endcase endfunction\n"); fclose(f);
 f=fopen("dispinit.hex","w"); for(int i=0;i<512;i++) fprintf(f,"0000\n"); for(int i=0;i<512;i++) fprintf(f,"%04x\n",GAM[i]); fclose(f); }
