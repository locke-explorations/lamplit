// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
`ifndef LT_NO_DSP
`ifndef LT_DSP
`define LT_DSP
`endif
`endif
// Chromatic light engine: light that spreads and casts soft shadows, computed between the Game Boy's
// picture unit and the screen. One clock (67.1 MHz). Matches uc.h bit for bit.
// Method: holographic radiance cascades (Freeman, Sannikov, Margel, arXiv 2505.02041), merges only.
`default_nettype none

// a*b + c, registered. Maps to one DSP block.
module lt_mac #(parameter WA=9, WB=15, WC=8, WP=24)(input wire clk, input wire [WA-1:0] a, input wire [WB-1:0] b, input wire [WC-1:0] c, output wire [WP-1:0] p);
`ifdef LT_DSP
  wire [47:0] o; assign p=o[WP-1:0];
  MULTALU27X18 #(.C_SEL(1'b1),.OREG_CLK("CLK0"),.MULT_RESET_MODE("ASYNC")) d(.A({{(27-WA){1'b0}},a}),.B({{(18-WB){1'b0}},b}),.C({{(48-WC){1'b0}},c}),.D(26'd0),.DOUT(o),
    .SIA(27'd0),.CASI(48'd0),.PSEL(1'b0),.ASEL(1'b0),.CSEL(1'b1),.CASISEL(1'b0),.PADDSUB(1'b0),.ACCSEL(1'b0),.ADDSUB(2'b00),.CLK({1'b0,clk}),.CE(2'b01),.RESET(2'b00));
`else
  reg [WP-1:0] r; always @(posedge clk) r<=a*b+{{(WP-WC){1'b0}},c}; assign p=r;
`endif
endmodule

// a*b, registered. Two of these share one DSP block.
module lt_mul #(parameter WA=8, WB=8)(input wire clk, input wire [WA-1:0] a, input wire [WB-1:0] b, output wire [WA+WB-1:0] p);
`ifdef LT_DSP
  wire [23:0] o; assign p=o[WA+WB-1:0];
  MULT12X12 #(.OREG_CLK("CLK0"),.MULT_RESET_MODE("ASYNC")) d(.A({{(12-WA){1'b0}},a}),.B({{(12-WB){1'b0}},b}),.DOUT(o),.CLK({1'b0,clk}),.CE(2'b01),.RESET(2'b00));
`else
  reg [WA+WB-1:0] r; always @(posedge clk) r<=a*b; assign p=r;
`endif
endmodule

module lt_ram #(parameter W=32, A=9, INIT="")(input wire clk, input wire we, input wire [A-1:0] wa, input wire [W-1:0] wd, input wire [A-1:0] ra, output reg [W-1:0] rd);
  (* ram_style="block" *) reg [W-1:0] m[0:(1<<A)-1];
  initial if(INIT!="") $readmemh(INIT,m);
  always @(posedge clk) begin if(we) m[wa]<=wd; rd<=m[ra]; end
endmodule

// ---------------------------------------------------------------------------------------------------
module light_core #(parameter [22:0] BASE=23'h400000)(
  input  wire clk, input wire rst,
  // the core raises vsync when its line counter reads 0, so this is line 0, not the start of vertical blank: swap in a finished light picture and start the next one
  input  wire fstart, input wire enable,
  // picture side: one finished row of cells to store, light rows to fetch
  input  wire cap_req, input wire [6:0] cap_row, output wire [7:0] cap_ra, input wire [15:0] cap_rd,
  input  wire row_req, input wire [6:0] row_num, output reg row_we, output wire [7:0] row_wa, output wire [15:0] row_wd,
  output reg  row_ack, output reg busy,
  // memory port (same handshake as ModRetro's MultiPortRamCtrl)
  output reg  m_req, output reg m_rnw, output reg [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din,
  input  wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
`include "tables.vh"
  localparam [2:0] BT=0,CP=1,UP=2,DN=3,AC=4,BR=5;
  localparam N=6;
  function [6:0] colsm1(input odd, input [2:0] n); case({odd,n}) 4'd0: colsm1=79; 4'd1: colsm1=39; 4'd2: colsm1=19; 4'd3: colsm1=9; 4'd4: colsm1=4; 4'd5: colsm1=2;
    4'd8: colsm1=71; 4'd9: colsm1=35; 4'd10: colsm1=17; 4'd11: colsm1=8; 4'd12: colsm1=4; default: colsm1=2; endcase endfunction
  // a step: kind, quarter, level, column, item
  reg [2:0] Lk,Ck,Wk; reg [1:0] Lq,Cq,Wq; reg [2:0] Ln,Cn,Wn; reg [6:0] La,Ca,Wa,Lb,Cb,Wb; reg vL,vC,vW;
  reg [1:0] rl,rc,rp; reg st; reg page; reg newready; reg has_light;
  wire [5:0] Lpow = 6'd1<<((Lk==UP)?Ln-3'd1:Ln);
  wire [6:0] Lcm=colsm1(Lq[0],Ln);
  wire Llast = (Lk==UP)? La==Lcm : La[6:1]==Lcm[6:1];
  wire bend = (Lk==BT||Lk==BR)? Lb==7'd72 : Lk==CP? Lb==7'd79 : Lk==AC? Lb==7'd71 : Lb=={1'b0,Lpow};
  reg c_done, x_done; wire go;
  // Precompute facts for the incoming step L* so go can launch crun/c_done with no start bubble.
  wire L80=!(Lk==CP||((Lk==UP||Lk==DN)&&!Lq[0]));
  wire [6:0] Lpow7=7'd1<<((Lk==UP)?Ln-3'd1:Ln);
  wire signed [8:0] Lvu0=$signed({1'b0,Lb,1'b0})-$signed({2'b0,Lpow7});
  function f_odd(input q, input [2:0] n); f_odd = (n==3'd5)||(n==3'd4)||(q&&n==3'd3); endfunction
  wire Lbnone = Llast && ((Lk==UP)? f_odd(Lq[0],Ln-3'd1) : f_odd(Lq[0],Ln)); // no neighbour column
  reg [3:0] Lpfirst,Lplast;
  always @* begin Lpfirst=0; Lplast=0; case(Lk)
    BT,BR: Lplast=(Lb==0)?4'd0:4'd3;
    UP: begin Lpfirst=(Lb==0)?4'd1:4'd0; Lplast=4'd1; end
    DN: begin Lpfirst=(Lb>=7'd2||Lbnone)?4'd1:4'd0; Lplast=Lbnone?4'd8:4'd9; end
    default:; endcase end
  wire Lcskip=!vL||(Lk==DN&&Lb==0);
  // cb (512x32) is completely unused during DN (no writes, no OC); reuse it as two 2-slot spill buffers:
  //   half 0 (cb[0..255])   -> rl (current Lk)
  //   half 1 (cb[256..511]) -> rp (prefetched Lb=1 during Cb==Cpow so the next cskip step finishes in 1 clock)
  reg dn_fifo;
  wire dn_fifo_next=vL&&(Lk==DN)&&(!vC||Ck==DN);
  reg [7:0] cnt0,cnt1,dr0,dr1,pcnt0,pcnt1,pdr0,pdr1; reg dr_v,dr_half_q,dr_b_q; reg [6:0] dr_a_q;
  wire cb_empty=(dr0==cnt0)&&(dr1==cnt1)&&(pdr0==pcnt0)&&(pdr1==pcnt1)&&!dr_v;
  reg pre_phase,pre_done,pre_skip;
  wire pre_en=dn_fifo&&vL&&(Lk==DN)&&(Ln!=3'd0)&&(Lb==7'd0)&&vC&&(Ck==DN)&&(Cb!=7'd0);
  wire il_any;
  reg in_we;
  assign go = busy & c_done & x_done & (dn_fifo ? (!in_we && cb_empty) : (!dn_fifo_next || !(il_any || in_we)));
  always @(posedge clk) begin
    if(rst) begin busy<=0; page<=0; newready<=0; has_light<=0; vL<=0; vC<=0; vW<=0; rl<=0; rc<=2; rp<=1; st<=0; dn_fifo<=0; pre_skip<=0; end
    else begin
      if(fstart) begin
        if(!busy) begin if(newready) begin page<=~page; has_light<=1; end newready<=0; end
        if(!busy && enable) begin busy<=1; vL<=1; vC<=0; vW<=0; Lk<=BT; Lq<=0; Ln<=1; La<=0; Lb<=0; dn_fifo<=0; pre_skip<=0; end
      end
      if(go) begin
        st<=~st; rl<=rp; rc<=rl; rp<=rc;
        {vW,Wk,Wq,Wn,Wa,Wb}<={vC,Ck,Cq,Cn,Ca,Cb}; {vC,Ck,Cq,Cn,Ca,Cb}<={vL,Lk,Lq,Ln,La,Lb};
        dn_fifo<=dn_fifo_next; pre_skip<=pre_done;
        if(!vL&&!vC) begin busy<=0; newready<=1; dn_fifo<=0; pre_skip<=0; end
        if(vL) begin Lb<=bend?7'd0:Lb+7'd1;
          if(bend) case(Lk)
            BT: Lk<=CP;
            CP: Lk<=UP;
            UP: if(!Llast) La<=La+7'd1; else begin La<=0; if(Ln==N-1) Lk<=DN; else Ln<=Ln+3'd1; end
            DN: if(!Llast) La<=La+7'd2; else begin La<=0; if(Ln==0) begin Lk<=AC; Ln<=1; end else Ln<=Ln-3'd1; end
            AC: begin Lq<=Lq+2'd1; Lk<=(Lq==2'd3)?BR:UP; end
            default: vL<=0;
          endcase end
      end end end
  // ---- moving vectors between the big memory and the small ones: two writes, then two reads per step
  reg [1:0] xs; reg act; reg [1:0] own; // own: 0 step, 1 capture row, 2 light row
  // Skip non-needed xs slots combinatorially and eliminate the 1-clock turnaround bubble after m_done.
  function f_need(input [1:0] xi);
    reg f_ld,f_sv; reg [2:0] f_sk,f_sn; reg [1:0] f_sq; reg [6:0] f_sb;
    begin
      f_ld=xi[1]; f_sk=f_ld?Lk:Wk; f_sq=f_ld?Lq:Wq; f_sn=f_ld?Ln:Wn; f_sb=(f_ld&&pre_phase)?7'd1:(f_ld?Lb:Wb); f_sv=f_ld?vL:vW;
      if(!f_sv || (f_ld && pre_skip)) f_need=0;
      else case({f_ld,f_sk})
        {1'b0,BT},{1'b0,BR}: f_need=!xi[0]&&f_sb!=0;
        {1'b0,CP},{1'b0,AC}: f_need=!xi[0];
        {1'b0,UP}: f_need=xi[0]||f_sb!=0;
        {1'b1,BT},{1'b1,BR}: f_need=xi[0]&&(f_sb!=7'd72);             // row 72 repeats row 71 already in rp
        {1'b1,AC}: f_need=!xi[0]&&f_sq!=0;
        {1'b1,UP}: f_need=(!xi[0]||!Lbnone)&&!(f_sn==3'd1&&f_sb==7'd1); // T0 repeats h=0 already in rp
        {1'b1,DN}: f_need=(!xi[0]||!Lbnone)&&!(f_sn==3'd0&&f_sb==7'd1); // T0 repeats e=0 already in rp
        default: f_need=0; endcase
    end
  endfunction
  function [2:0] f_first(input [1:0] s);
    if(s==2'd0&&f_need(2'd0)) f_first=3'd0;
    else if(s<=2'd1&&f_need(2'd1)) f_first=3'd1;
    else if(s<=2'd2&&f_need(2'd2)) f_first=3'd2;
    else if(f_need(2'd3)) f_first=3'd3;
    else f_first=3'd4;
  endfunction
  wire [2:0] fn_cur=f_first(xs);
  wire [2:0] fn_nxt=(xs==2'd3)?3'd4:f_first(xs+2'd1);
  // pre_en guarantees Lk==DN, Ln!=0, Lb==0, so prefetched Lb=1 always starts at xs=2.
  wire x_pre_chain=act&&own==2'd0&&m_done&&fn_nxt[2]&&pre_en&&!pre_phase&&!capp&&!rowp&&busy&&!x_done;
  wire x_idle_issue=(!act||(own!=2'd0&&m_done))&&!capp&&!rowp&&busy&&!x_done;
  wire x_chain_issue=act&&own==2'd0&&m_done&&!capp&&!rowp&&busy&&!x_done;
  wire [1:0] ax=x_pre_chain?2'd2:x_chain_issue?fn_nxt[1:0]:x_idle_issue?fn_cur[1:0]:xs;
  wire ax_pre=x_pre_chain?1'b1:pre_phase;
  wire ld=ax[1]; wire [2:0] sk=ld?Lk:Wk; wire [1:0] sq=ld?Lq:Wq; wire [2:0] sn=ld?Ln:Wn; wire [6:0] sa=ld?La:Wa, sb=(ld&&ax_pre)?7'd1:(ld?Lb:Wb);
  wire sblur=(sk==BT||sk==BR);
  wire [2:0] sl=(ld&&sk==UP)?sn-3'd1:sn;                                  // level of the rays being moved
  wire [7:0] xx=(sk==UP&&ld)?{sa,ax[0]}:{1'b0,sa[6:1],sa[0]|(ld&ax[0])};
  wire [7:0] pm1=sq[0]?8'd71:8'd79;
  wire [7:0] kk=(sk==UP&&!ld)?{sb,1'b0}-{7'd0,~ax[0]}:{1'b0,sb};
  wire [7:0] vecT=(xx<<(sl+3'd1))|kk;
  wire [6:0] rowc=(sblur&&!ld)?sb-7'd1:sb;
  reg [3:0] pg; reg [7:0] vec;
  always @* begin vec={1'b0,rowc}; case(sk)
    BT: pg=ld?4'd8:4'd1; CP: pg=4'd0; AC: pg=4'd9; BR: pg=ld?4'd9:{3'b101,~page};
    default: if(sl==0) begin pg={3'd0,sq[0]}; vec=sq[1]?pm1-xx:xx; end else begin pg={1'b0,sl}+4'd1; vec=vecT; end endcase end
  wire s80=!(sk==CP||((sk==UP||sk==DN)&&!sq[0]));
  reg len80; assign m_len=len80?11'd320:11'd288;
  reg [7:0] hc; // half words moved
  reg [15:0] lo;
  reg capp,rowp; reg [6:0] capr,rowr;
  reg m_drain=1'b0;
  wire [7:0] hn=hc+{7'd0,m_rnw?m_dvalid:m_wnext};
  always @(posedge clk) begin
    m_req<=0; row_ack<=0;
    if(rst) begin act<=0; xs<=0; x_done<=0; capp<=0; rowp<=0; pre_phase<=0; pre_done<=0; hc<=0;
      m_drain<=m_done?1'b0:(act||m_drain); end
    else begin
      if(cap_req) begin capp<=1; capr<=cap_row; end
      if(row_req) begin rowp<=1; rowr<=row_num; end
      if(m_drain) begin hc<=0; if(m_done) m_drain<=1'b0; end
      else if(!act) begin hc<=0;
        if(capp) begin act<=1; own<=1; m_rnw<=0; m_req<=1; m_addr<=BASE+{2'b0,4'd8,1'b0,capr,9'd0}; len80<=1; capp<=0; end
        else if(rowp) begin act<=1; own<=2; m_rnw<=1; m_req<=1; m_addr<=BASE+{2'b0,3'b101,page,1'b0,rowr,9'd0}; len80<=1; rowp<=0; end
        else if(busy&&!x_done) begin
          if(!fn_cur[2]) begin act<=1; own<=0; xs<=fn_cur[1:0]; m_rnw<=ld; m_req<=1; m_addr<=BASE+{2'b0,pg,vec,9'd0}; len80<=s80; end
          else if(pre_en&&!pre_phase) begin pre_phase<=1; xs<=2'd2; end
          else begin x_done<=1; if(pre_phase) pre_done<=1; end end
      end else begin
        hc<=hn;
        if(m_done) begin
          if(own==2'd2) row_ack<=1;
          if(own==0) begin
            if(fn_nxt[2]) begin
              if(pre_en&&!pre_phase) begin
                pre_phase<=1; xs<=2'd2; hc<=0;
                if(capp) begin act<=1; own<=1; m_rnw<=0; m_req<=1; m_addr<=BASE+{2'b0,4'd8,1'b0,capr,9'd0}; len80<=1; capp<=0; end
                else if(rowp) begin act<=1; own<=2; m_rnw<=1; m_req<=1; m_addr<=BASE+{2'b0,3'b101,page,1'b0,rowr,9'd0}; len80<=1; rowp<=0; end
                else begin act<=1; own<=0; m_rnw<=ld; m_req<=1; m_addr<=BASE+{2'b0,pg,vec,9'd0}; len80<=s80; end
              end else begin act<=0; x_done<=1; if(pre_phase) pre_done<=1; end
            end
            else if(capp) begin act<=1; own<=1; xs<=fn_nxt[1:0]; hc<=0; m_rnw<=0; m_req<=1; m_addr<=BASE+{2'b0,4'd8,1'b0,capr,9'd0}; len80<=1; capp<=0; end
            else if(rowp) begin act<=1; own<=2; xs<=fn_nxt[1:0]; hc<=0; m_rnw<=1; m_req<=1; m_addr<=BASE+{2'b0,3'b101,page,1'b0,rowr,9'd0}; len80<=1; rowp<=0; end
            else begin act<=1; own<=0; xs<=fn_nxt[1:0]; hc<=0; m_rnw<=ld; m_req<=1; m_addr<=BASE+{2'b0,pg,vec,9'd0}; len80<=s80; end
          end else begin
            hc<=0;
            if(capp) begin act<=1; own<=1; m_rnw<=0; m_req<=1; m_addr<=BASE+{2'b0,4'd8,1'b0,capr,9'd0}; len80<=1; capp<=0; end
            else if(rowp) begin act<=1; own<=2; m_rnw<=1; m_req<=1; m_addr<=BASE+{2'b0,3'b101,page,1'b0,rowr,9'd0}; len80<=1; rowp<=0; end
            else if(busy&&!x_done&&!fn_cur[2]) begin act<=1; own<=0; xs<=fn_cur[1:0]; m_rnw<=ld; m_req<=1; m_addr<=BASE+{2'b0,pg,vec,9'd0}; len80<=s80; end
            else begin act<=0; if(busy&&!x_done) begin x_done<=1; if(pre_phase) pre_done<=1; end end
          end
        end
      end
      if(go||!busy) begin x_done<=0; xs<=0; pre_phase<=0; pre_done<=0; end
    end end
  always @(posedge clk) if(m_dvalid&&!hc[0]) lo<=m_dout;
  // incoming words
  reg in_b,in_p; reg [31:0] in_w; reg [6:0] in_a; reg [7:0] row_a;
  always @(posedge clk) begin in_we<=!rst&&!m_drain&&act&&own==0&&m_dvalid&&hc[0]; row_we<=!rst&&!m_drain&&act&&own==2'd2&&m_dvalid; row_a<=hc; in_w<={m_dout,lo}; in_a<=hc[7:1]; in_b<=xs[0]; in_p<=pre_phase; end
  assign row_wa=row_a; assign row_wd=has_light?in_w[31:16]:16'd0;
  function [5:0] sl5(input [2:0] s); sl5={1'b0,s,2'b00}+{3'd0,s}; endfunction          // slot*80/16
  // which slot: A list 0..2, B list 3..5
  wire isB=in_b; wire [8:0] in_wa={sl5({1'b0,rl}+(isB?3'd3:3'd0)),4'd0}+{2'd0,in_a};
  // the small memories have one write port, so an incoming word travels beside the math in a gap made for it
  localparam IL=10; reg [42:0] il[0:IL-1]; integer k;
  reg [IL-1:0] il_vbits; always @* for(k=0;k<IL;k=k+1) il_vbits[k]=il[k][42];
  assign il_any=|il_vbits;
  always @(posedge clk) begin il[0]<={dn_fifo?1'b0:in_we,isB,in_wa,in_w}; for(k=1;k<IL;k=k+1) il[k]<=il[k-1]; if(rst) for(k=0;k<IL;k=k+1) il[k][42]<=0; end
  // outgoing words
  wire [31:0] cb_rd; wire [8:0] cb_ra={~st,xs[0],hn[7:1]}; assign cap_ra=hn;
  reg hsel; always @(posedge clk) hsel<=hn[0]&act; assign m_din=(own==2'd1)?cap_rd:hsel?cb_rd[31:16]:cb_rd[15:0];

  // ---- the passes of a step
  reg [3:0] p; reg [6:0] y; reg crun; reg [3:0] drain;
  reg [6:0] ylast; reg Clast,Cbnone,half0,half1; reg signed [8:0] vu,vum2; reg [3:0] plast;
  // Facts about the step, latched from L* at go so crun starts immediately on the first cycle of the step.
  always @(posedge clk) if(go) begin
    ylast<=L80?7'd79:7'd71; Clast<=Llast; Cbnone<=Lbnone;
    half0<=(Ln!=0)&&Lb==7'd1; half1<=(Ln!=0)&&Lb==Lpow7; vu<=Lvu0; vum2<=Lvu0-9'sd2; plast<=Lplast;
  end
  reg [1:0] dk; wire hold=in_we&&!dn_fifo&&crun&&(dk==2'd2);
  always @(posedge clk) if(rst||!busy) begin c_done<=0; crun<=0; p<=0; y<=0; drain<=0; end
    else if(go) begin drain<=0; y<=0; if(Lcskip) begin c_done<=1; crun<=0; p<=0; end else begin c_done<=0; crun<=1; p<=Lpfirst; end end
    else if(!c_done) begin
      if(drain!=0) begin drain<=drain-4'd1; if(drain==4'd1) c_done<=1; end
      else if(hold) ;
      else if(y==ylast) begin y<=0; if(p==plast) begin crun<=0; drain<=4'd1; end
        else if(Ck==DN&&Cbnone&&p==4'd2) p<=4'd5;              // p=3 dead (no p=9) and p=4 identity op(A,BLANK)==A
        else if(Ck==DN&&Cbnone&&p==4'd6) p<=4'd8;              // p=7 dead (no p=9)
        else p<=p+4'd1; end
      else y<=y+7'd1; end
  // what a pass does
  reg xd; reg [2:0] xsl; reg [1:0] ys; reg [2:0] ysl; reg signed [8:0] off; reg clampy; reg [7:0] wa,wb; reg thru,keep,xR,yR,oR,xno,yno; reg [1:0] dsl2; reg noD; reg rsf,rss;
  localparam [1:0] YB=0,YS=1,YE=2;  localparam [1:0] OC=0,OS=1,OD=2;
  wire j=(p>=4'd4)&&(p!=4'd8); wire [6:0] ci=Cb-7'd1; wire half=j?half1:half0;
  wire signed [8:0] vd=j?vu:vum2;
  wire par=Ca[0]^y[0]; wire [7:0] wt=f_wt(Cn,ci[4:0]);
  wire Cdup=((Ck==UP&&Cn==3'd1)||(Ck==DN&&Cn==3'd0))&&Cb==7'd1 || ((Ck==BT||Ck==BR)&&Cb==7'd72);
  wire [2:0] AC_=Cdup?{1'b0,rp}:{1'b0,rc}, AP_={1'b0,rp};
  wire CR=(Ck==BR);
  always @* begin xd=0; xsl=AC_; ys=YB; ysl=AC_+3'd3; off=0; clampy=0; wa=128; wb=64; thru=0; keep=0; xR=0; yR=0; oR=0; xno=0; yno=0; dk=OC; dsl2=0; noD=0; rsf=0; rss=0; 
    case(Ck)
    BT,BR: begin xR=CR; yR=CR; oR=CR; keep=1; wa=(CR&&!p[1])?8'd32:8'd64; wb=wa; clampy=1; dk=OD;
      case(p[1:0]) 0: begin xsl=((Cb==0)?AC_:AP_)+3'd3; dsl2={1'b0,Cb[0]}; end
        1: begin xd=1; xsl={2'b0,Cb[0]}; ys=YE; ysl={2'b0,~Cb[0]}; dsl2=2; end
        2: begin xd=1; xsl=2; ys=YE; ysl=2; off=1; dsl2=3; end
        default: begin xd=1; xsl=3; ys=YE; ysl=3; off=-9'sd1; dk=OC; dsl2=0; end endcase end
    CP: begin xno=1; ys=YS; thru=1; end
    UP: begin yno=Cbnone; thru=1; dsl2={1'b0,p[0]}; off=vu;
      if(!p[0]) begin if(par) ysl=AP_+3'd3; else begin xsl=AP_; off=vum2; end end end
    DN: case(p)
      0,4: begin xsl=j?AC_:AP_; ysl=(j?AC_:AP_)+3'd3; yno=Cbnone; off=vd; thru=1; dk=OD; dsl2=0; end
      1,5: begin xd=~Cbnone; xsl=Cbnone?(j?AC_:AP_):3'd0; ys=YS; rsf=1; rss=j; off={vd[7:0],1'b0}; yR=1; oR=1; thru=1; wa=half?8'd64:8'd128; yno=Clast||Cn==N-1; dk=OD; dsl2=3; end
      2,6: begin xd=1; xsl=3; xR=1; ys=YS; rss=j; yR=1; oR=1; wa=64; wb=64; yno=(Cn==N-1); dk=OD; dsl2=1; noD=j; end
      3,7: begin xsl=(j?AC_:AP_)+3'd3; xno=Cbnone; ys=YS; rsf=1; rss=j; off=vd; yR=1; oR=1; thru=1; wa=half?8'd64:8'd128; yno=Clast||Cn==N-1; dk=OD; dsl2=2; noD=j; end
      default: begin xd=1; xsl=p[0]?3'd2:3'd1; ys=YE; ysl=p[0]?3'd2:3'd1; xR=1; yR=1; oR=1; wa=wt; wb=8'd128-wt; dk=OS; rss=p[0]; end endcase
    default: begin xR=1; yR=1; oR=1; xno=(Cq==0); ys=YS; wb=128; end // AC
    endcase end
  // place in the on-chip light store: the columns of one level fold in place into the next
  wire [5:0] X=Ca[6:1]+{5'd0,rsf}; wire [5:0] is={ci[4:0],rss};
  reg [6:0] rloc; always @* case(Cn) 0: rloc={X[5:4],rss,X[0],X[1],X[2],X[3]}; 1: rloc={X[4:3],is[1:0],X[0],X[1],X[2]}; 2: rloc={X[3:2],is[2:0],X[0],X[1]}; 3: rloc={X[2:1],is[3:0],X[0]}; 4: rloc={X[1:0],is[4:0]}; default: rloc={X[0],rss,ci[4:0]}; endcase
  wire [6:0] px0=Cq[0]?Cb:y; wire [6:0] px1=Cq[1]?(Cq[0]?7'd71:7'd79)-px0:px0;
  wire [6:0] vv=(Ck==CP)?y:(Ck==AC)?{px1[6:5],px1[0],px1[1],px1[2],px1[3],px1[4]}:rloc;
  wire elc=(Ck==CP)||(Ck==AC&&!Cq[0]);
  wire signed [8:0] ely=elc?$signed({2'b0,Cb}):$signed({2'b0,y})+off;
  wire lowy=ely[8], higy=!ely[8]&&(ely[7:0]>{1'b0,ylast})&&!elc;
  wire [6:0] elq=clampy?(lowy?7'd0:higy?ylast:ely[6:0]):ely[6:0];
  // T1
  reg v1; reg x1d; reg [2:0] x1s; reg [1:0] y1s; reg [2:0] y1sl; reg [6:0] y1,e1; reg [6:0] vv1; reg [7:0] wa1,wb1; reg thru1,keep1,xR1,yR1,oR1,xno1,yno1; reg [1:0] dk1,ds1; reg noD1,rsw1; reg [6:0] ov1;
  always @(posedge clk) begin v1<=crun&&!hold&&!rst&&!go; x1d<=xd; x1s<=xsl; y1s<=ys; y1sl<=ysl; y1<=y; e1<=elq; vv1<=vv; wa1<=wa; wb1<=wb; thru1<=thru; keep1<=keep; xR1<=xR; yR1<=yR; oR1<=oR; xno1<=xno; yno1<=yno||(!clampy&&(lowy||higy)); dk1<=dk; ds1<=dsl2; noD1<=noD; rsw1<=(dk==OS)||(Ck==BT&&dk==OC); ov1<=(Ck==BT)?ci:rloc; end
  // T2: addresses
  reg v2; reg [1:0] y2s; reg [9:0] xa2,ya2; reg [12:0] ra2; reg [7:0] wa2,wb2; reg thru2,keep2,xR2,yR2,oR2,xno2,yno2; reg [1:0] dk2,ds2; reg noD2,rsw2; reg [6:0] y2; reg [8:0] ob2;
  wire [8:0] vv5={vv1,2'b00}+{2'b0,vv1};
  always @(posedge clk) begin v2<=v1&&!rst; y2s<=y1s; xa2<=x1d?{1'b1,x1s[1:0],y1}:{1'b0,{sl5(x1s),4'd0}+{2'd0,y1}}; ya2<=y1s[1]?{1'b1,y1sl[1:0],e1}:{1'b0,{sl5(y1sl),4'd0}+{2'd0,e1}}; ra2<={vv5,4'd0}+{6'd0,e1};
    wa2<=wa1; wb2<=wb1; thru2<=thru1; keep2<=keep1; xR2<=xR1; yR2<=yR1; oR2<=oR1; xno2<=xno1; yno2<=yno1; dk2<=dk1; ds2<=ds1; noD2<=noD1; rsw2<=rsw1; y2<=y1; ob2<={ov1,2'b00}+{2'b0,ov1}; end
  // memories
  wire [31:0] xb_q,yb_q; wire [27:0] rs_q; reg o_we,o_D,o_E,o_S,o_T,o_xsel,o_ysel; reg [31:0] o_w,o_xw; reg [8:0] o_a,o_xa; reg [12:0] o_ra;
  lt_ram #(.A(10)) xb(clk,o_D,o_xsel?{1'b0,o_xa}:{1'b1,o_a},o_xsel?o_xw:o_w,xa2,xb_q); // vectors from the big memory, and scratch
  lt_ram #(.A(10)) yb(clk,o_E,o_ysel?{1'b0,o_xa}:{1'b1,o_a},o_ysel?o_xw:o_w,ya2,yb_q);
  // cb spill buffer drain control during DN (half 0 -> rl, half 1 -> rp once p>=5 or !crun)
  localparam DL=8; reg [1+1+1+1+9+13-1:0] dl[0:DL-1]; integer i;
  wire dr_has0=(dr0<cnt0), dr_has1=(dr1<cnt1);
  wire rp_safe=!crun||(p>=4'd5);
  wire dr_phas0=rp_safe&&(pdr0<pcnt0), dr_phas1=rp_safe&&(pdr1<pcnt1);
  wire dr_can_b0=!dl[DL-2][24], dr_can_b1=!(dl[DL-2][24]||dl[DL-2][23]);
  wire dr_take0=dn_fifo&&dr_has0&&dr_can_b0;
  wire dr_take1=dn_fifo&&!dr_take0&&dr_has1&&dr_can_b1;
  wire dr_takep0=dn_fifo&&!dr_take0&&!dr_take1&&dr_phas0&&dr_can_b0;
  wire dr_takep1=dn_fifo&&!dr_take0&&!dr_take1&&!dr_takep0&&dr_phas1&&dr_can_b1;
  wire dr_half=!(dr_take0||dr_take1);
  wire dr_b=(dr_take1||dr_takep1);
  wire [6:0] dr_a=dr_take0?dr0[6:0]:dr_take1?dr1[6:0]:dr_takep0?pdr0[6:0]:pdr1[6:0];
  always @(posedge clk) begin
    if(rst||!busy||go) begin cnt0<=0; cnt1<=0; dr0<=0; dr1<=0; pcnt0<=0; pcnt1<=0; pdr0<=0; pdr1<=0; dr_v<=0; dr_half_q<=0; dr_b_q<=0; dr_a_q<=0; end
    else if(dn_fifo) begin
      if(in_we&&!in_p&&!in_b) cnt0<={1'b0,in_a}+8'd1;
      if(in_we&&!in_p&& in_b) cnt1<={1'b0,in_a}+8'd1;
      if(in_we&& in_p&&!in_b) pcnt0<={1'b0,in_a}+8'd1;
      if(in_we&& in_p&& in_b) pcnt1<={1'b0,in_a}+8'd1;
      if(dr_take0) begin dr0<=dr0+8'd1; dr_v<=1'b1; dr_half_q<=1'b0; dr_b_q<=1'b0; dr_a_q<=dr0[6:0]; end
      else if(dr_take1) begin dr1<=dr1+8'd1; dr_v<=1'b1; dr_half_q<=1'b0; dr_b_q<=1'b1; dr_a_q<=dr1[6:0]; end
      else if(dr_takep0) begin pdr0<=pdr0+8'd1; dr_v<=1'b1; dr_half_q<=1'b1; dr_b_q<=1'b0; dr_a_q<=pdr0[6:0]; end
      else if(dr_takep1) begin pdr1<=pdr1+8'd1; dr_v<=1'b1; dr_half_q<=1'b1; dr_b_q<=1'b1; dr_a_q<=pdr1[6:0]; end
      else dr_v<=1'b0;
    end
  end
  wire [8:0] dr_wa={sl5({1'b0,dr_half_q?rp:rl}+(dr_b_q?3'd3:3'd0)),4'd0}+{2'd0,dr_a_q};
  lt_ram cb(clk,dn_fifo?in_we:o_we,dn_fifo?{in_p,in_b,in_a}:o_a,dn_fifo?in_w:o_w,dn_fifo?{dr_half,dr_b,dr_a}:cb_ra,cb_rd);
  wire [27:0] o_28={o_w[31:26],o_T?o_w[10]:o_w[25],o_w[24:19],o_T?o_w[5]:o_w[18],o_w[17:11],o_w[9:6],o_w[2:0]};
  genvar g; generate for(g=0;g<14;g=g+1) begin:rs lt_ram #(.W(2),.A(13)) r(clk,o_S,o_ra,o_28[2*g+:2],ra2,rs_q[2*g+:2]); end endgenerate
  // T3: words arrive
  reg v3; reg [1:0] y3s; reg [7:0] wa3,wb3; reg thru3,keep3,xR3,yR3,oR3,xno3,yno3;
  always @(posedge clk) begin v3<=v2&&!rst; y3s<=y2s; wa3<=wa2; wb3<=wb2; thru3<=thru2; keep3<=keep2; xR3<=xR2; yR3<=yR2; oR3<=oR2; xno3<=xno2; yno3<=yno2; end
  wire [31:0] wx=xb_q; wire [31:0] rw3={rs_q[27:22],yR3&rs_q[21],rs_q[20:15],yR3&rs_q[14],rs_q[13:7],!yR3&rs_q[21],rs_q[6:3],!yR3&rs_q[14],2'b00,rs_q[2:0]}; wire [31:0] wy=y3s[0]?rw3:yb_q;
  function [26:0] mant(input [31:0] w, input R); mant={w[31:25],w[11:10]&{2{R}},w[24:18],w[9:8]&{2{R}},w[17:12],R?w[7:5]:{w[4],2'b00}}; endfunction
  // T4: opened up
  reg v4; reg [26:0] xm4,ym4; reg [2:0] xe4,ye4; reg [7:0] xt4,yt4,wa4,wb4; reg oR4;
  wire [7:0] xt3=(xR3||xno3)?8'd128:{1'b0,wx[11:5]}+{7'd0,wx[11]}; wire [7:0] yt3=(yR3||yno3||keep3)?8'd128:{1'b0,wy[11:5]}+{7'd0,wy[11]};
  always @(posedge clk) begin v4<=v3&&!rst; xm4<=xno3?27'd0:mant(wx,xR3); ym4<=yno3?27'd0:mant(wy,yR3); xe4<=wx[2:0]; ye4<=wy[2:0]; xt4<=xt3; yt4<=yt3; wa4<=wa3; wb4<=thru3?xt3:wb3; oR4<=oR3; end
  // T5: weights scaled
  reg v5; reg [26:0] xm5,ym5; reg [14:0] wx5,wy5; reg oR5; wire [15:0] tp5;
  always @(posedge clk) begin v5<=v4&&!rst; xm5<=xm4; ym5<=ym4; wx5<={7'd0,wa4}<<xe4; wy5<={7'd0,wb4}<<ye4; oR5<=oR4; end
  lt_mul #(8,8) mt(clk,xt4,yt4,tp5);
  // T6: X part. T7: plus Y part
  reg v6,v7,oR6,oR7; reg [26:0] ym6; reg [14:0] wy6; wire [23:0] p6[0:2],s7[0:2]; reg [7:0] t6,t7,t8,t9,t10;
  always @(posedge clk) begin v6<=v5&&!rst; v7<=v6&&!rst; oR6<=oR5; oR7<=oR6; ym6<=ym5; wy6<=wy5; t6<=(tp5+16'd64)>>7; t7<=t6; t8<=t7; t9<=t8; t10<=t9; end
  // T8: 16 bits, held at the top. T9: how far to shift. T10: shifted and rounded
  reg v8,v9,v10,oR8,oR9,oR10; reg [47:0] c8,c9; reg [7:0] sc9; reg [2:0] e9,e10; wire [24:0] k10[0:2];
  wire [15:0] or8=c8[15:0]|c8[31:16]|c8[47:32];
  wire [2:0] e8=or8[15]?3'd7:or8[14]?3'd6:or8[13]?3'd5:or8[12]?3'd4:or8[11]?3'd3:or8[10]?3'd2:or8[9]?3'd1:3'd0;
  always @(posedge clk) begin v8<=v7&&!rst; v9<=v8&&!rst; v10<=v9&&!rst; oR8<=oR7; oR9<=oR8; oR10<=oR9; c9<=c8; e9<=e8; e10<=e9; sc9<=8'd128>>e8; end
  generate for(g=0;g<3;g=g+1) begin:ch
    lt_mac #(9,15,7,24) mx(clk,xm5[26-9*g-:9],wx5,7'd64,p6[g]);
    lt_mac #(9,15,24,24) my(clk,ym6[26-9*g-:9],wy6,p6[g],s7[g]);
    always @(posedge clk) c8[16*g+:16]<=s7[g][23]?16'hffff:s7[g][22:7];
    lt_mac #(16,8,9,25) mk(clk,c9[16*g+:16],sc9,oR9?9'd64:9'd256,k10[g]);
  end endgenerate
  // T11: packed
  wire [8:0] q0=(|k10[0][24:16])?9'd511:k10[0][15:7], q1=(|k10[1][24:16])?9'd511:k10[1][15:7], q2=(|k10[2][24:16])?9'd511:k10[2][15:7];
  wire [6:0] ts=(t10[7]|(t10[6]&(|t10[5:0])))?t10[6:0]-7'd1:t10[6:0];
  // destination travels along
  wire [25:0] dl_in={v2&&dk2==OC,v2&&dk2==OD&&!noD2,v2&&dk2==OD,v2&&rsw2,(dk2==OC)?{st,ds2[0],y2}:{ds2,y2},{ob2,4'd0}+{6'd0,y2}};
  always @(posedge clk) begin dl[0]<=dl_in; for(i=1;i<DL;i=i+1) dl[i]<=dl[i-1]; if(rst) for(i=0;i<DL;i=i+1) dl[i][25:22]<=0;
    {o_we,o_D,o_E,o_S}<=dl[DL-1][25:22]; o_a<=dl[DL-1][21:13]; o_ra<=dl[DL-1][12:0]; o_T<=!oR10; o_xsel<=0; o_ysel<=0;
    o_w<={q0[8:2],q1[8:2],q2[8:3],oR10?{q0[1:0],q1[1:0],q2[2:0]}:ts,oR10?1'b0:q2[2],1'b0,e10};
    if(il[IL-1][42]) begin o_D<=1; o_xsel<=1; o_xa<=il[IL-1][40:32]; o_xw<=il[IL-1][31:0]; if(il[IL-1][41]) begin o_E<=1; o_ysel<=1; end end
    else if(dr_v) begin o_D<=1; o_xsel<=1; o_xa<=dr_wa; o_xw<=cb_rd; if(dr_b_q) begin o_E<=1; o_ysel<=1; end end
    if(rst) {o_we,o_D,o_E,o_S,o_xsel,o_ysel}<=0; end
endmodule

// ---------------------------------------------------------------------------------------------------
// Pixels in, lit pixels out, about 16 clocks later. Also gathers 2x2 pixel cells for the engine.
module light_pixel(
  input  wire clk, input wire rst,
  input  wire reg_we, input wire [7:0] reg_a, input wire [7:0] reg_d, output wire on, // 40-7F second set, 80-BF first set, C0-C2 ambient, C3 control
  input  wire fstart, input wire px_valid, input wire [14:0] px_c, input wire [6:0] px_tag, // {attribute bit 4, sprite, palette, color}
  output reg  out_valid, output reg [17:0] out_rgb,
  output reg  cap_req, output reg [6:0] cap_row, input wire [7:0] cap_ra, output wire [15:0] cap_rd,
  output reg  row_req, output reg [6:0] row_num, input wire row_we, input wire [7:0] row_wa, input wire [15:0] row_wd, input wire row_ack);
`include "tables.vh"
  // one small memory holds the two sets of 64 material bytes, the cell sums and the finished row of cells
  reg [7:0] amb[0:2]; reg ctl,two; reg mw; reg [6:0] mwa; reg [7:0] mwd; wire mtake; wire rmisc=reg_we&&reg_a[7:6]==2'b11;
  always @(posedge clk) begin if(rst) mw<=0; else if(reg_we&&(reg_a[7]^reg_a[6])) begin mw<=1; mwa<=reg_a[6:0]; mwd<=reg_d; end else if(mtake) mw<=0; if(rst) {two,ctl}<=0; else if(rmisc&&reg_a[5:0]==6'd3) {two,ctl}<=reg_d[1:0];
    if(rst) begin amb[0]<=0; amb[1]<=0; amb[2]<=0; end else begin if(rmisc&&reg_a[5:0]==6'd0) amb[0]<=reg_d; if(rmisc&&reg_a[5:0]==6'd1) amb[1]<=reg_d; if(rmisc&&reg_a[5:0]==6'd2) amb[2]<=reg_d; end end
  assign on=ctl;
  reg [7:0] x,y; reg [18:0] ph; reg [14:0] c; reg [6:0] tag; reg [7:0] m; reg plain; reg [7:0] nx,ny; // ph: one-hot step of this pixel. plain: mark 0F, own colors, no light given, blocked or received
  // rows of light: which of three slots holds the row above, this row, the row below
  reg [1:0] sp,sc,sn; reg [1:0] rq; reg [6:0] rn; reg [1:0] rs_,rw;
  wire newline=px_valid&&nx==0;
  always @(posedge clk) begin
    ph<={ph[17:0],px_valid};
    if(px_valid) begin c<=px_c; tag<=px_tag; x<=nx; y<=ny; if(nx==8'd159) begin nx<=0; ny<=ny+8'd1; end else nx<=nx+8'd1; end
    if(fstart) begin nx<=0; ny<=0; end
    if(ph[1]) begin m<=aq[7:0]; plain<=aq[7:0]==8'h0f; end
    if(rst) begin ph<=0; nx<=0; ny<=0; end end
  reg wt_; // a row is being fetched
  always @(posedge clk) begin row_req<=0;
    if(rst) begin rq<=0; wt_<=0; sp<=2; sc<=0; sn<=1; end
    else begin
      if(fstart) begin sp<=2; sc<=0; sn<=1; rq<=2; rn<=0; rs_<=0; end
      else if(newline&&!ny[0]&&ny!=0) begin sp<=sc; sc<=sn; sn<=sp; end
      else if(newline&&ny[0]&&ny[7:1]<7'd70) begin rq<=1; rn<=ny[7:1]+7'd2; rs_<=sp; end
      else if(rq!=0&&!wt_) begin row_req<=1; row_num<=rn; rw<=rs_; rn<=rn+7'd1; rs_<=rs_+2'd1; rq<=rq-2'd1; wt_<=1; end
      if(row_ack) wt_<=0; end end
  // light at the four nearest cells, weights 9 3 3 1
  function [8:0] s160(input [1:0] s); s160={s,7'd0}+{2'd0,s,5'd0}; endfunction
  wire [6:0] cx=x[7:1]; wire [6:0] ox=x[0]?((cx==7'd79) ? 7'd79 : cx+7'd1):(cx==0?7'd0:cx-7'd1);
  wire [1:0] so=y[0]?((y[7:1]==7'd71) ? sc : sn):((y[7:1]==7'd0) ? sc : sp);
  wire t0=ph[1]|ph[3]|ph[5]|ph[7], t1=ph[2]|ph[3]|ph[6]|ph[7], t2=|ph[7:4]; // ph0 near, ph2 beside, ph4 above or below, ph6 corner, two halves each
  reg gsel; reg [8:0] gidx; wire [15:0] dq; reg [15:0] dl_;
  reg row_we2; reg [8:0] row_a2; reg [15:0] row_d2; always @(posedge clk) begin row_we2<=!rst&&row_we; row_a2<=s160(rw)+{1'b0,row_wa}; row_d2<=row_wd; end
  lt_ram #(.W(16),.A(10),.INIT("dispinit.hex")) dr(clk,row_we2,{1'b0,row_a2},row_d2,gsel?{1'b1,gidx}:{1'b0,s160(t2?so:sc)+{1'b0,t1?ox:cx,t0}},dq);
  wire tv1=ph[2]|ph[4]|ph[6]|ph[8]; reg tv2,tv3,tf2,tf3; reg [26:0] um; reg [10:0] uw; wire [3:0] w0=ph[2]?4'd9:ph[8]?4'd1:4'd3;
  always @(posedge clk) begin dl_<=dq; tv2<=tv1; tv3<=tv2; tf2<=ph[2]; tf3<=tf2; um<={dq[15:9],dl_[11:10],dq[8:2],dl_[9:8],dq[1:0],dl_[15:12],dl_[7:5]}; uw<={7'd0,w0}<<dl_[2:0]; end
  wire [19:0] pr[0:2]; reg [20:0] ac[0:2]; genvar g;
  generate for(g=0;g<3;g=g+1) begin:tap lt_mul #(9,11) mu(clk,um[26-9*g-:9],uw,pr[g]); always @(posedge clk) if(tv3) ac[g]<=(tf3?21'd0:ac[g])+{1'b0,pr[g]}; end endgenerate
  // ph11,12,13: one channel each. add ambient and own glow, look up brightness, multiply the color
  wire [1:0] q7=ph[12]?2'd1:ph[13]?2'd2:2'd0; reg [14:0] cd; reg [1:0] yx; reg [15:0] v8; reg [1:0] q8,q9,q10; wire [17:0] sm={1'b0,ac[q7][20:4]}+{8'd0,amb[q7],2'b00}+((m[7:4]!=0)?18'd1024:18'd0);
  reg [3:0] ex; reg [4:0] fr; always @* begin casez(v8[15:5])
    11'b1??????????: begin ex=11; fr=v8[14:10]; end 11'b01?????????: begin ex=10; fr=v8[13:9]; end 11'b001????????: begin ex=9; fr=v8[12:8]; end 11'b0001???????: begin ex=8; fr=v8[11:7]; end
    11'b00001??????: begin ex=7; fr=v8[10:6]; end 11'b000001?????: begin ex=6; fr=v8[9:5]; end 11'b0000001????: begin ex=5; fr=v8[8:4]; end 11'b00000001???: begin ex=4; fr=v8[7:3]; end
    11'b000000001??: begin ex=3; fr=v8[6:2]; end 11'b0000000001?: begin ex=2; fr=v8[5:1]; end 11'b00000000001: begin ex=1; fr=v8[4:0]; end default: begin ex=0; fr=v8[4:0]; end endcase end
  wire [9:0] gm=dq[9:0]; wire [4:0] cq=(q10==0)?cd[4:0]:(q10==1)?cd[9:5]:cd[14:10]; wire [14:0] pg; 
  lt_mul #(5,10) mg(clk,cq,gm,pg);
  wire [1:0] dth=(yx==2'd0)?2'd0:(yx==2'd1)?2'd2:(yx==2'd2)?2'd3:2'd1;
  wire [20:0] ot={pg,6'd0}+{6'd0,pg}+{8'd0,dth,1'b1,10'd0};
  always @(posedge clk) begin if(plain) v8<=16'd1024; else v8<=(|sm[17:16])?16'hffff:sm[15:0]; q8<=q7; gidx<={ex,fr}; q9<=q8; gsel<=ph[12]|ph[13]|ph[14]; if(ph[13]) begin cd<=c; yx<={y[0],x[0]}; end q10<=q9;
    if(ph[15]) out_rgb[17:12]<=(|ot[20:19])?6'd63:ot[18:13]; if(ph[16]) out_rgb[11:6]<=(|ot[20:19])?6'd63:ot[18:13]; if(ph[17]) out_rgb[5:0]<=(|ot[20:19])?6'd63:ot[18:13]; out_valid<=ph[17]&!rst; end
  // ---- cells: glow and cover of 2x2 pixels, summed four items a cell
  wire [1:0] ci=ph[3]?2'd1:ph[4]?2'd2:ph[5]?2'd3:2'd0; reg [1:0] c2; wire cv1=|ph[5:2]; reg cv2; wire [4:0] cc=(ci==0)?c[4:0]:(ci==1)?c[9:5]:c[14:10]; wire [14:0] gk={7'd0,m[4]?8'd181:8'd128}<<m[7:5]; wire [22:0] gp;
  lt_mac #(8,15,8,23) mc(clk,(m[7:4]==0||ci==2'd3)?8'd0:f_lin(cc),gk,8'd128,gp);
  wire [17:0] aq; wire first=!x[0]&&!y[0]; wire [17:0] nw=(first?18'd0:aq)+((c2==2'd3)?{10'd0,f_tcell(plain?4'd0:m[3:0])}:{3'd0,gp[22:8]});
  wire lastp=x[0]&y[0]; reg [15:0] n0,n1,n2; reg [2:0] ne; reg [6:0] nt; wire [9:0] ta=nw[9:0]+10'd2; wire [15:0] ns=(|nw[17:16])?16'hffff:nw[15:0]; wire big=|{n0[15:9],n1[15:9],n2[15:9]};
  wire [9:0] r0={1'b0,n0[8:0]}+10'd2,r1={1'b0,n1[8:0]}+10'd2,r2={1'b0,n2[8:0]}+10'd2; wire [6:0] z0=r0[8:2]|{7{r0[9]}},z1=r1[8:2]|{7{r1[9]}},z2=r2[8:2]|{7{r2[9]}};
  wire [31:0] cw={z0,z1,z2[6:1],nt,z2[0],1'b0,ne}; wire cw_we=(ph[14]|ph[15])&lastp; assign mtake=mw&!cv2&!cw_we&!ph[0];
  lt_ram #(.W(18),.A(10)) acr(clk,cv2|cw_we|mtake,cv2?{1'b0,cx,c2}:cw_we?{2'b10,cx,ph[15]}:{3'b111,!mwa[6],mwa[5:0]},cv2?nw:cw_we?{2'd0,ph[15]?cw[31:16]:cw[15:0]}:{10'd0,mwd},
    ph[0]?{3'b111,!(two&tag[6]),tag[5:0]}:cv1?{1'b0,cx,ci}:{2'b10,cap_ra},aq);
  assign cap_rd=aq[15:0];
  always @(posedge clk) begin cv2<=!rst&&cv1; c2<=ci;
    if(cv2) begin if(c2==0) n0<=ns; if(c2==1) n1<=ns; if(c2==2) n2<=ns; if(c2==3) nt<=(ta[9]|(ta[8]&(|ta[7:2])))?ta[8:2]-7'd1:ta[8:2]; end
    if(ph[6]) ne<=0; else if(big&&(|ph[13:7])) begin n0<=n0>>1; n1<=n1>>1; n2<=n2>>1; ne<=ne+3'd1; end
    cap_req<=ph[15]&&x==8'd159&&y[0]&&!rst; cap_row<=y[7:1]; end
endmodule

// ---------------------------------------------------------------------------------------------------
module chromatic_light #(parameter [22:0] BASE=23'h400000)(
  input  wire clk, input wire rst, input wire reg_we, input wire [7:0] reg_a, input wire [7:0] reg_d, output wire on, output wire busy,
  input  wire fstart, input wire px_valid, input wire [14:0] px_c, input wire [6:0] px_tag, output wire out_valid, output wire [17:0] out_rgb,
  output wire m_req, output wire m_rnw, output wire [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din,
  input  wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
  wire cap_req,row_req,row_we,row_ack; wire [6:0] cap_row,row_num; wire [7:0] cap_ra,row_wa; wire [15:0] cap_rd,row_wd;
  light_core #(BASE) core(.clk(clk),.rst(rst),.fstart(fstart),.enable(on),.cap_req(cap_req),.cap_row(cap_row),.cap_ra(cap_ra),.cap_rd(cap_rd),.row_req(row_req),.row_num(row_num),.row_we(row_we),.row_wa(row_wa),.row_wd(row_wd),.row_ack(row_ack),.busy(busy),
    .m_req(m_req),.m_rnw(m_rnw),.m_addr(m_addr),.m_len(m_len),.m_din(m_din),.m_wnext(m_wnext),.m_done(m_done),.m_dvalid(m_dvalid),.m_dout(m_dout));
  light_pixel pix(.clk(clk),.rst(rst),.reg_we(reg_we),.reg_a(reg_a),.reg_d(reg_d),.on(on),.fstart(fstart),.px_valid(px_valid),.px_c(px_c),.px_tag(px_tag),.out_valid(out_valid),.out_rgb(out_rgb),
    .cap_req(cap_req),.cap_row(cap_row),.cap_ra(cap_ra),.cap_rd(cap_rd),.row_req(row_req),.row_num(row_num),.row_we(row_we),.row_wa(row_wa),.row_wd(row_wd),.row_ack(row_ack));
endmodule
`default_nettype wire
