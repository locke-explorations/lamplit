// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Simulation model of the two Gowin DSP blocks, only the modes used here (output register, no other registers).
module MULTALU27X18(DOUT, CASO, SOA, A, SIA, B, C, D, CASI, ACCSEL, PSEL, ASEL, PADDSUB, CSEL, CASISEL, ADDSUB, CLK, CE, RESET);
parameter P_SEL=1'b0; parameter P_ADDSUB=1'b0; parameter C_SEL=1'b1; parameter ACC_SEL=1'b0; parameter DYN_C_SEL="FALSE"; parameter DYN_ACC_SEL="FALSE";
parameter PRE_LOAD=48'd0; parameter OREG_CLK="BYPASS"; parameter MULT_RESET_MODE="SYNC";
output reg [47:0] DOUT; output [47:0] CASO; output [26:0] SOA; input [26:0] A,SIA; input [17:0] B; input [47:0] C; input [25:0] D; input [47:0] CASI; input ACCSEL,PSEL,ASEL,PADDSUB,CSEL,CASISEL; input [1:0] ADDSUB,CLK,CE,RESET;
wire signed [26:0] pa = P_SEL ? (P_ADDSUB ? $signed(A)-$signed({D[25],D}) : $signed(A)+$signed({D[25],D})) : $signed(A);
wire signed [47:0] m = pa*$signed(B);
wire cs = (DYN_C_SEL=="TRUE") ? CSEL : C_SEL; wire as = (DYN_ACC_SEL=="TRUE") ? ACCSEL : ACC_SEL;
always @(posedge CLK[0] or posedge RESET[0]) if(RESET[0]) DOUT<=48'd0; else if(CE[0]) DOUT<=m+(cs?C:48'd0)+(as?DOUT:PRE_LOAD);
assign CASO=48'd0; assign SOA=27'd0;
endmodule
module MULT12X12(DOUT, A, B, CLK, CE, RESET);
parameter OREG_CLK="BYPASS"; parameter MULT_RESET_MODE="SYNC"; output reg [23:0] DOUT; input [11:0] A,B; input [1:0] CLK,CE,RESET;
always @(posedge CLK[0] or posedge RESET[0]) if(RESET[0]) DOUT<=24'd0; else if(CE[0]) DOUT<=$signed(A)*$signed(B);
endmodule
