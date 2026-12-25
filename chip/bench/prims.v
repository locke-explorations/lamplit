// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Behaviour of the chip's own blocks, for simulating the finished netlist and the source the same way.
module PLLA(input CLKIN,CLKFB,RESET,PLLPWD,RESET_I,RESET_O,input [2:0] PSSEL,input PSDIR,PSPULSE,SSCPOL,SSCON,input [6:0] SSCMDSEL,input [2:0] SSCMDSEL_FRAC,input MDCLK,input [1:0] MDOPC,input MDAINC,input [7:0] MDWDI,output [7:0] MDRDO,output LOCK,CLKOUT0,CLKOUT1,CLKOUT2,CLKOUT3,CLKOUT4,CLKOUT5,CLKOUT6,CLKFBOUT);
parameter FCLKIN="100.0",IDIV_SEL=1,FBDIV_SEL=1,ODIV0_SEL=8,ODIV1_SEL=8,ODIV2_SEL=8,ODIV3_SEL=8,ODIV4_SEL=8,ODIV5_SEL=8,ODIV6_SEL=8,MDIV_SEL=8,MDIV_FRAC_SEL=0,ODIV0_FRAC_SEL=0;
parameter CLKOUT0_EN="TRUE",CLKOUT1_EN="FALSE",CLKOUT2_EN="FALSE",CLKOUT3_EN="FALSE",CLKOUT4_EN="FALSE",CLKOUT5_EN="FALSE",CLKOUT6_EN="FALSE",CLKFB_SEL="INTERNAL";
parameter CLKOUT0_DT_DIR=1,CLKOUT1_DT_DIR=1,CLKOUT2_DT_DIR=1,CLKOUT3_DT_DIR=1,CLKOUT0_DT_STEP=0,CLKOUT1_DT_STEP=0,CLKOUT2_DT_STEP=0,CLKOUT3_DT_STEP=0;
parameter CLK0_IN_SEL=0,CLK0_OUT_SEL=0,CLK1_IN_SEL=0,CLK1_OUT_SEL=0,CLK2_IN_SEL=0,CLK2_OUT_SEL=0,CLK3_IN_SEL=0,CLK3_OUT_SEL=0,CLK4_IN_SEL=0,CLK4_OUT_SEL=0,CLK5_IN_SEL=0,CLK5_OUT_SEL=0,CLK6_IN_SEL=0,CLK6_OUT_SEL=0;
parameter DYN_DPA_EN="FALSE",CLKOUT0_PE_COARSE=0,CLKOUT0_PE_FINE=0,CLKOUT1_PE_COARSE=0,CLKOUT1_PE_FINE=0,CLKOUT2_PE_COARSE=0,CLKOUT2_PE_FINE=0,CLKOUT3_PE_COARSE=0,CLKOUT3_PE_FINE=0,CLKOUT4_PE_COARSE=0,CLKOUT4_PE_FINE=0,CLKOUT5_PE_COARSE=0,CLKOUT5_PE_FINE=0,CLKOUT6_PE_COARSE=0,CLKOUT6_PE_FINE=0;
parameter DYN_PE0_SEL="FALSE",DYN_PE1_SEL="FALSE",DYN_PE2_SEL="FALSE",DYN_PE3_SEL="FALSE",DYN_PE4_SEL="FALSE",DYN_PE5_SEL="FALSE",DYN_PE6_SEL="FALSE",DE0_EN="FALSE",DE1_EN="FALSE",DE2_EN="FALSE",DE3_EN="FALSE",DE4_EN="FALSE",DE5_EN="FALSE",DE6_EN="FALSE",RESET_I_EN="FALSE",RESET_O_EN="FALSE",ICP_SEL=0,LPF_RES=0,LPF_CAP=0,SSC_EN="FALSE";
reg [3:0] n=0; reg [7:0] l=0; reg p4=0,p1=0,p2=0,p3=0;
// the test bench drives CLKIN at 134 MHz; the slower clocks are divided from it with rising edges lined up
always @(posedge CLKIN) begin n<=n+1; p4<=~n[0]; p1<=~n[1]; p2<=~n[2]; p3<=~n[3]; if(n==4'd15 && !l[7]) l<=l+1; end
assign CLKOUT0=CLKIN, CLKOUT4=p4, CLKOUT1=p1, CLKOUT2=p2, CLKOUT3=p3, CLKOUT5=0, CLKOUT6=0, CLKFBOUT=0, LOCK=l[7], MDRDO=0;
endmodule
module OSER4(input D3,D2,D1,D0,TX1,TX0,FCLK,PCLK,RESET,output Q1,Q0);
parameter GSREN="false",LSREN="true",TXCLK_POL=0,HWL="false";
reg [3:0] w=0; reg [1:0] t=0;
always @(posedge PCLK) begin w<={D3,D2,D1,D0}; t<={TX1,TX0}; end
assign Q0 = PCLK ? (FCLK?w[0]:w[1]) : (FCLK?w[2]:w[3]); assign Q1 = PCLK ? t[0] : t[1];
endmodule
module IDES4(output reg Q3,Q2,Q1,Q0,input FCLK,PCLK,RESET,CALIB,D);
parameter GSREN="false",LSREN="true"; reg a=0,b=0,c=0;
always @(negedge FCLK) if(PCLK) a<=D; else c<=D;
always @(negedge PCLK) b<=D;
always @(posedge PCLK) {Q3,Q2,Q1,Q0}<={D,c,b,a};
endmodule
module ODDR(input D0,D1,TX,CLK,output Q0,Q1); parameter TXCLK_POL=0,INIT=0; reg a=0,b=0,t=0;
always @(posedge CLK) begin a<=D0; b<=D1; t<=TX; end assign Q0=CLK?a:b; assign Q1=t; endmodule
module IOBUF(output O,inout IO,input I,OEN); assign IO=OEN?1'bz:I; assign O=IO; endmodule
module TLVDS_IBUF_ADC(input I,IB,ADCEN); endmodule
module ADC(input CLK,input [2:0] VSENCTL,input ADCMODE,DRSTN,ADCREQI,output reg ADCRDY,output [13:0] ADCVALUE,input MDRP_CLK,input [7:0] MDRP_WDATA,input MDRP_A_INC,input [1:0] MDRP_OPCODE,output [7:0] MDRP_RDATA,input ADCEN);
parameter CLK_SEL=0,DIV_CTL=0,BUF_EN=0,BUF_BK0_VREF_EN=0,BUF_BK1_VREF_EN=0,BUF_BK2_VREF_EN=0,BUF_BK3_VREF_EN=0,BUF_BK4_VREF_EN=0,BUF_BK5_VREF_EN=0,BUF_BK6_VREF_EN=0,BUF_BK7_VREF_EN=0,CSR_ADC_MODE=1,CSR_VSEN_CTRL=0,CSR_SAMPLE_CNT_SEL=4,CSR_RATE_CHANGE_CTRL=4,CSR_FSCAL=730,CSR_OFFSET=0;
reg [7:0] k=0; always @(posedge CLK) begin k<= ADCREQI?8'd1 : (k!=0?k+8'd1:8'd0); ADCRDY<=(k==8'd200); end assign ADCVALUE=14'd1500; assign MDRP_RDATA=0;
endmodule
module DFFC(output reg Q,input D,CLK,CLEAR); parameter INIT=1'b0; initial Q=INIT; always @(posedge CLK or posedge CLEAR) if(CLEAR) Q<=0; else Q<=D; endmodule
// Memory blocks. Two ports, write-through, 1/2/4/8 or 16 bits (9 or 18 with the parity bits), as this design uses them.
`define IP(W) parameter [W-1:0] INIT_RAM_00=0,INIT_RAM_01=0,INIT_RAM_02=0,INIT_RAM_03=0,INIT_RAM_04=0,INIT_RAM_05=0,INIT_RAM_06=0,INIT_RAM_07=0,INIT_RAM_08=0,INIT_RAM_09=0,INIT_RAM_0A=0,INIT_RAM_0B=0,INIT_RAM_0C=0,INIT_RAM_0D=0,INIT_RAM_0E=0,INIT_RAM_0F=0,INIT_RAM_10=0,INIT_RAM_11=0,INIT_RAM_12=0,INIT_RAM_13=0,INIT_RAM_14=0,INIT_RAM_15=0,INIT_RAM_16=0,INIT_RAM_17=0,INIT_RAM_18=0,INIT_RAM_19=0,INIT_RAM_1A=0,INIT_RAM_1B=0,INIT_RAM_1C=0,INIT_RAM_1D=0,INIT_RAM_1E=0,INIT_RAM_1F=0,INIT_RAM_20=0,INIT_RAM_21=0,INIT_RAM_22=0,INIT_RAM_23=0,INIT_RAM_24=0,INIT_RAM_25=0,INIT_RAM_26=0,INIT_RAM_27=0,INIT_RAM_28=0,INIT_RAM_29=0,INIT_RAM_2A=0,INIT_RAM_2B=0,INIT_RAM_2C=0,INIT_RAM_2D=0,INIT_RAM_2E=0,INIT_RAM_2F=0,INIT_RAM_30=0,INIT_RAM_31=0,INIT_RAM_32=0,INIT_RAM_33=0,INIT_RAM_34=0,INIT_RAM_35=0,INIT_RAM_36=0,INIT_RAM_37=0,INIT_RAM_38=0,INIT_RAM_39=0,INIT_RAM_3A=0,INIT_RAM_3B=0,INIT_RAM_3C=0,INIT_RAM_3D=0,INIT_RAM_3E=0,INIT_RAM_3F=0
`define IV {INIT_RAM_3F,INIT_RAM_3E,INIT_RAM_3D,INIT_RAM_3C,INIT_RAM_3B,INIT_RAM_3A,INIT_RAM_39,INIT_RAM_38,INIT_RAM_37,INIT_RAM_36,INIT_RAM_35,INIT_RAM_34,INIT_RAM_33,INIT_RAM_32,INIT_RAM_31,INIT_RAM_30,INIT_RAM_2F,INIT_RAM_2E,INIT_RAM_2D,INIT_RAM_2C,INIT_RAM_2B,INIT_RAM_2A,INIT_RAM_29,INIT_RAM_28,INIT_RAM_27,INIT_RAM_26,INIT_RAM_25,INIT_RAM_24,INIT_RAM_23,INIT_RAM_22,INIT_RAM_21,INIT_RAM_20,INIT_RAM_1F,INIT_RAM_1E,INIT_RAM_1D,INIT_RAM_1C,INIT_RAM_1B,INIT_RAM_1A,INIT_RAM_19,INIT_RAM_18,INIT_RAM_17,INIT_RAM_16,INIT_RAM_15,INIT_RAM_14,INIT_RAM_13,INIT_RAM_12,INIT_RAM_11,INIT_RAM_10,INIT_RAM_0F,INIT_RAM_0E,INIT_RAM_0D,INIT_RAM_0C,INIT_RAM_0B,INIT_RAM_0A,INIT_RAM_09,INIT_RAM_08,INIT_RAM_07,INIT_RAM_06,INIT_RAM_05,INIT_RAM_04,INIT_RAM_03,INIT_RAM_02,INIT_RAM_01,INIT_RAM_00}
module DPB(input CLKA,CEA,CLKB,CEB,OCEA,OCEB,RESETA,RESETB,WREA,WREB,input [13:0] ADA,ADB,input [2:0] BLKSELA,BLKSELB,input [15:0] DIA,DIB,output [15:0] DOA,DOB);
parameter READ_MODE0=0,READ_MODE1=0,WRITE_MODE0=0,WRITE_MODE1=0,BIT_WIDTH_0=16,BIT_WIDTH_1=16,BLK_SEL_0=0,BLK_SEL_1=0,RESET_MODE="SYNC"; `IP(256);
localparam W=BIT_WIDTH_0, S=$clog2(W), N=16384/W; reg [W-1:0] m[0:N-1]; reg [W-1:0] qa=0,qb=0; assign DOA=qa, DOB=qb;
wire [13-S:0] aa=ADA[13:S], ab=ADB[13:S]; integer i; reg [16383:0] iv; initial begin iv=`IV; for(i=0;i<N;i=i+1) m[i]=iv[i*W+:W]; if(BIT_WIDTH_1!=W||W>8) $fatal; end
always @(posedge CLKA or posedge RESETA) if(RESETA) qa<=0; else if(CEA) qa<=WREA?DIA[W-1:0]:m[aa];
always @(posedge CLKB or posedge RESETB) if(RESETB) qb<=0; else if(CEB) qb<=WREB?DIB[W-1:0]:m[ab];
always @(posedge CLKA) if(CEA&&WREA) m[aa]<=DIA[W-1:0];
always @(posedge CLKB) if(CEB&&WREB) m[ab]<=DIB[W-1:0];
endmodule
module DPX9B(input CLKA,CEA,CLKB,CEB,OCEA,OCEB,RESETA,RESETB,WREA,WREB,input [13:0] ADA,ADB,input [17:0] DIA,DIB,input [2:0] BLKSELA,BLKSELB,output [17:0] DOA,DOB);
parameter READ_MODE0=0,READ_MODE1=0,WRITE_MODE0=0,WRITE_MODE1=0,BIT_WIDTH_0=18,BIT_WIDTH_1=18,BLK_SEL_0=0,BLK_SEL_1=0,RESET_MODE="SYNC"; `IP(288);
localparam W=BIT_WIDTH_0, S=(W==18)?4:3, N=18432/W; reg [W-1:0] m[0:N-1]; reg [W-1:0] qa=0,qb=0; assign DOA=qa, DOB=qb;
wire [13-S:0] aa=ADA[13:S], ab=ADB[13:S]; integer i; reg [18431:0] iv; initial begin iv=`IV; for(i=0;i<N;i=i+1) m[i]=iv[i*W+:W]; if(BIT_WIDTH_1!=W) $fatal; end
wire [W-1:0] ka,kb; generate if(W==18) begin assign ka={{9{ADA[1]}},{9{ADA[0]}}}, kb={{9{ADB[1]}},{9{ADB[0]}}}; end else begin assign ka={W{1'b1}}, kb={W{1'b1}}; end endgenerate
wire [W-1:0] na=(DIA[W-1:0]&ka)|(m[aa]&~ka), nb=(DIB[W-1:0]&kb)|(m[ab]&~kb);
always @(posedge CLKA or posedge RESETA) if(RESETA) qa<=0; else if(CEA) qa<=WREA?na:m[aa];
always @(posedge CLKB or posedge RESETB) if(RESETB) qb<=0; else if(CEB) qb<=WREB?nb:m[ab];
always @(posedge CLKA) if(CEA&&WREA) m[aa]<=na;
always @(posedge CLKB) if(CEB&&WREB) m[ab]<=nb;
endmodule
module SDPX9B(input CLKA,CEA,CLKB,CEB,OCE,RESET,input [13:0] ADA,ADB,input [2:0] BLKSELA,BLKSELB,input [35:0] DI,output reg [35:0] DO);
parameter READ_MODE=0,BIT_WIDTH_0=36,BIT_WIDTH_1=36,BLK_SEL_0=0,BLK_SEL_1=0,RESET_MODE="SYNC"; `IP(288);
reg [35:0] m[0:511]; integer i; reg [18431:0] iv; initial begin iv=`IV; for(i=0;i<512;i=i+1) m[i]=iv[i*36+:36]; if(BIT_WIDTH_0!=36||BIT_WIDTH_1!=36) $fatal; DO=0; end
wire [35:0] k={{9{ADA[3]}},{9{ADA[2]}},{9{ADA[1]}},{9{ADA[0]}}};
always @(posedge CLKA) if(CEA) m[ADA[13:5]]<=(DI&k)|(m[ADA[13:5]]&~k);
always @(posedge CLKB or posedge RESET) if(RESET) DO<=0; else if(CEB) DO<=m[ADB[13:5]];
endmodule
module SPX9(output [35:0] DO,input [35:0] DI,input [2:0] BLKSEL,input [13:0] AD,input WRE,CLK,CE,OCE,RESET);
parameter READ_MODE=0,WRITE_MODE=0,BIT_WIDTH=9,BLK_SEL=0,RESET_MODE="SYNC"; `IP(288);
reg [8:0] m[0:2047]; reg [8:0] q=0; assign DO=q; integer i; reg [18431:0] iv; initial begin iv=`IV; for(i=0;i<2048;i=i+1) m[i]=iv[i*9+:9]; if(BIT_WIDTH!=9) $fatal; end
always @(posedge CLK or posedge RESET) if(RESET) q<=0; else if(CE) q<=WRE?DI[8:0]:m[AD[13:3]];
always @(posedge CLK) if(CE&&WRE) m[AD[13:3]]<=DI[8:0];
endmodule

module IDDR(input D,CLK,output reg Q0,Q1); parameter Q0_INIT=0,Q1_INIT=0; reg p=0,n=0; always @(posedge CLK) p<=D; always @(negedge CLK) n<=D; always @(posedge CLK) begin Q0<=p; Q1<=n; end endmodule
