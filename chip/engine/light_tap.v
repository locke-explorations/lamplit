// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Joins the light engine to the Game Boy core: takes pixels, labels and register writes over from the
// core's clock (16.8 MHz) to the memory clock (67.1 MHz). Both come from the same clock source.
// A pixel or a table byte flips a bit and then stays put for at least 16 memory clocks. The flip is seen after 2 to 3 of them, and
// only then the value is taken over. During a reset flips are followed but not reported. The three histories themselves (ps, vq, wq)
// must not be reset: the bits they follow keep their value, so a history set to 0 would report a flip that never happened.
// If clock jitter lets a pixel cross in 2 clocks right after one that took 3, gap holds it by 1 clock so px_valid stays >= 16 clocks apart.
`default_nettype none
module light_cdc(input wire hclk, input wire clk, input wire rst,
  input wire lcd_clkena, input wire [14:0] lcd_data, input wire [6:0] lcd_tag, input wire lcd_vsync, input wire lt_wr, input wire [7:0] lt_a, input wire [7:0] lt_d,
  output wire fstart, output wire px_valid, output wire [14:0] px_c, output wire [6:0] px_tag,
  output wire reg_we, output wire [7:0] reg_a, output wire [7:0] reg_d);
  reg pt=0; reg [14:0] pd; reg [6:0] pg; reg vs; always @(posedge hclk) begin vs<=lcd_vsync; if(lcd_clkena) begin pt<=~pt; pd<=lcd_data; pg<=lcd_tag; end end
  reg [2:0] ps,vq,wq; reg [14:0] pd2; reg [6:0] pg2; reg pv,fs,rw; reg [7:0] ra; reg [7:0] rd; reg [3:0] gap; reg pend; reg [2:0] rst_blank;
  wire quiet=rst|rst_blank[2];
  wire new_px=(ps[2]^ps[1])&~quiet, new_byte=(wq[2]^wq[1])&~quiet, fire_px=(new_px|pend)&(gap==4'd0);
  always @(posedge clk) begin ps<={ps[1:0],pt}; vq<={vq[1:0],vs}; wq<={wq[1:0],lt_wr};
    pv<=fire_px&~rst; fs<=vq[1]&~vq[2]&~quiet; rw<=new_byte&~rst;
    if(rst) begin rst_blank<=3'b111; gap<=4'd0; pend<=1'b0; end
    else begin rst_blank<={rst_blank[1:0],1'b0};
      if(fire_px) begin gap<=4'd15; pend<=1'b0; end
      else begin if(gap!=4'd0) gap<=gap-4'd1; if(new_px) pend<=1'b1; end end
    if(new_px) begin pd2<=pd; pg2<=pg; end
    if(new_byte) begin ra<=lt_a; rd<=lt_d; end end
  assign fstart=fs; assign px_valid=pv; assign px_c=pd2; assign px_tag=pg2;
  assign reg_we=rw; assign reg_a=ra; assign reg_d=rd;
endmodule

module light_tap(input wire hclk, input wire clk, input wire rst,
  input wire lcd_clkena, input wire [14:0] lcd_data, input wire [6:0] lcd_tag, input wire lcd_vsync, input wire lt_wr, input wire [7:0] lt_a, input wire [7:0] lt_d,
  output wire on, output wire busy, output wire out_valid, output wire [17:0] out_rgb,
  output wire m_req, output wire m_rnw, output wire [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din, input wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
  wire fs,pv,rw; wire [14:0] pd2; wire [6:0] pg2; wire [7:0] ra,rd;
  light_cdc c(.hclk(hclk),.clk(clk),.rst(rst),.lcd_clkena(lcd_clkena),.lcd_data(lcd_data),.lcd_tag(lcd_tag),.lcd_vsync(lcd_vsync),.lt_wr(lt_wr),.lt_a(lt_a),.lt_d(lt_d),
    .fstart(fs),.px_valid(pv),.px_c(pd2),.px_tag(pg2),.reg_we(rw),.reg_a(ra),.reg_d(rd));
  chromatic_light l(.clk(clk),.rst(rst),.reg_we(rw),.reg_a(ra),.reg_d(rd),.on(on),.busy(busy),.fstart(fs),.px_valid(pv),.px_c(pd2),.px_tag(pg2),.out_valid(out_valid),.out_rgb(out_rgb),
    .m_req(m_req),.m_rnw(m_rnw),.m_addr(m_addr),.m_len(m_len),.m_din(m_din),.m_wnext(m_wnext),.m_done(m_done),.m_dvalid(m_dvalid),.m_dout(m_dout));
endmodule
`default_nettype wire
