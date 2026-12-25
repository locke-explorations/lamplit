// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
module IOBUF(output O,inout IO,input I,OEN); endmodule
module OSER4(input D3,D2,D1,D0,TX1,TX0,FCLK,PCLK,RESET,output Q1,Q0); parameter GSREN="false",LSREN="true",TXCLK_POL=0,HWL="false"; endmodule
module IDES4(output Q3,Q2,Q1,Q0,input FCLK,PCLK,RESET,CALIB,D); parameter GSREN="false",LSREN="true"; endmodule
module ODDR(input D0,D1,TX,CLK,output Q0,Q1); parameter TXCLK_POL=0,INIT=0; endmodule
module DFFC(output Q,input D,CLK,CLEAR); parameter INIT=1'b0; endmodule
module SPX9(output [35:0] DO,input [35:0] DI,input [2:0] BLKSEL,input [13:0] AD,input WRE,CLK,CE,OCE,RESET); parameter READ_MODE=0,WRITE_MODE=0,BIT_WIDTH=9,BLK_SEL=0,RESET_MODE="SYNC"; endmodule
