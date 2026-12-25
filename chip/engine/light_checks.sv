// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Watches light_engine.v in simulation and stops at the first broken promise. It is attached from outside with "bind",
// so light_engine.v stays exactly the source the chip file was built from, and nothing here can reach a chip.
//
// The small memory "acr" in light_pixel has one read port and three readers: the mark of a new pixel (ph[0]), the sums
// of its 2x2 cell (cv1), and the finished row of cells on its way to the big memory (own==1). The first two win, so the
// third has to be done before the next pixel comes. Time for that, one dot being 16 clocks: a line is 456 dots and drawing
// takes 289 of them at most, so at least 167 dots, 2,672 clocks, lie between two lines. The row is 160 words. Most of the
// wait is for other traffic: the memory finishes what it is doing, and others may come first.
module light_checks(input wire clk, input wire rst, input wire act, input wire [1:0] own, input wire cap_req, input wire m_done,
  input wire px_valid, input wire [18:0] ph, input wire cv1, input wire cv2, input wire cw_we,
  input wire reg_we, input wire [7:0] reg_a, input wire mw, input wire mtake);
  wire reading = act && own==2'd1;             // "own" keeps its last value when nothing runs, so it says nothing without "act"
  wire mark    = reg_we && (reg_a[7]^reg_a[6]);
  localparam int BUDGET=2672;
  always @(posedge clk) if(!rst) begin
    row_in_time:      assert(!(waiting && t>BUDGET)) else $fatal(1,"a row of cells took longer than the shortest pause between two lines");
    row_read_alone:   assert(!(reading && (ph[0] || cv1))) else $fatal(1,"a row of cells was still being stored when the next line began");
    row_was_stored:   assert(!(cap_req && (reading || waiting))) else $fatal(1,"a row of cells came before the last one was stored");
    mark_not_lost:    assert(!(mark && mw && !mtake)) else $fatal(1,"two marks were written so fast that the first was lost");
    one_writer:       assert(!(cv2 && cw_we)) else $fatal(1,"two parts wrote the cell memory at once");
    pixels_far_apart: assert(!(px_valid && |ph[14:0])) else $fatal(1,"pixels came less than 16 clocks apart");
  end
  // how close it came
  reg waiting=0; int t=0, stored=0, slowest=0, soonest=1<<30, held=0, longest=0;
  always @(posedge clk) begin
    if(rst) begin waiting<=0; t<=0; held<=0; end else begin
      t<=t+1; if(cap_req) begin t<=1; waiting<=1; end
      if(waiting && reading && m_done) begin waiting<=0; stored<=stored+1; if(t>slowest) slowest<=t; end
      if(px_valid && ph==0 && t>300 && stored!=0 && t<soonest) soonest<=t;   // the first pixel of the line after a stored row
      held<=(mw && !mtake)?held+1:0; if(held>longest) longest<=held; end end
  final if(stored!=0) $display("checks held: %0d rows stored, %0d clocks after the line's end at most (%0d allowed), the next line came after %0d or more. A mark waited %0d clocks at most",stored,slowest,BUDGET,soonest,longest+1);
endmodule
bind chromatic_light light_checks checks(.clk(clk),.rst(rst),.act(core.act),.own(core.own),.cap_req(cap_req),.m_done(m_done),
  .px_valid(px_valid),.ph(pix.ph),.cv1(pix.cv1),.cv2(pix.cv2),.cw_we(pix.cw_we),.reg_we(reg_we),.reg_a(reg_a),.mw(pix.mw),.mtake(pix.mtake));
