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
  input wire reg_we, input wire [7:0] reg_a, input wire mw, input wire mtake, input wire on,
  input wire il_valid, input wire il_b, input wire dr_valid, input wire dr_b, input wire dl_d, input wire dl_e,
  input wire fstart, input wire wt_, input wire [1:0] rq, input wire newline, input wire [7:0] ny,
  input wire row_req, input wire row_ack, input wire rowp, input wire row_we2,
  input wire t2, input wire [1:0] sc, input wire [1:0] so, input wire [1:0] rw);
  wire reading  = act && own==2'd1;            // "own" keeps its last value when nothing runs, so it says nothing without "act"
  wire fetching = act && own==2'd2;
  wire mark     = reg_we && (reg_a[7]^reg_a[6]);
  localparam int BUDGET=2672;
  reg was_rst=0;
  always @(posedge clk) begin
    if(was_rst) begin
      rst_clears_mw:    assert(!mw) else $fatal(1,"reset left a pending mark write");
      rst_clears_ctl:   assert(!on) else $fatal(1,"reset left the light switched on");
    end
    was_rst <= rst;
  end
  always @(posedge clk) if(!rst) begin
    row_in_time:      assert(!(waiting && t>BUDGET)) else $fatal(1,"a row of cells took longer than the shortest pause between two lines");
    row_read_alone:   assert(!(reading && (ph[0] || cv1))) else $fatal(1,"a row of cells was still being stored when the next line began");
    row_was_stored:   assert(!(cap_req && (reading || waiting))) else $fatal(1,"a row of cells came before the last one was stored");
    mark_not_lost:    assert(!(mark && mw && !mtake)) else $fatal(1,"two marks were written so fast that the first was lost");
    one_writer:       assert(!(cv2 && cw_we)) else $fatal(1,"two parts wrote the cell memory at once");
    pixels_far_apart: assert(!(px_valid && |ph[14:0])) else $fatal(1,"pixels came less than 16 clocks apart");
    acr_no_rdw:       assert(!(mtake && ph[0])) else $fatal(1,"material write collided with pixel mark read on acr");
    out_mux_alone:    assert(!(il_valid && (dl_d || (il_b && dl_e))) && !(dr_valid && (dl_d || (dr_b && dl_e))) && !(il_valid && dr_valid)) else $fatal(1,"incoming memory word collided with a math write on xb/yb");
    fstart_row_idle:  assert(!(fstart && (wt_ || rq!=2'd0))) else $fatal(1,"frame started while a light row fetch was still running");
    row_req_alone:    assert(!(row_req && (rowp || fetching))) else $fatal(1,"light row request arrived before the previous one finished");
    row_slot_ready:   assert(!(newline && ny!=8'd0 && (wt_ || rq!=2'd0))) else $fatal(1,"next line began before the light row fetch finished");
    row_write_alone:  assert(!((row_we2 || fetching) && |ph[7:0] && ((t2 ? so : sc)==rw))) else $fatal(1,"light row fetch wrote the slot being read by a pixel");
  end
  // how close it came
  reg waiting=0, rwait=0; int t=0, rt=0, stored=0, fetched=0, slowest=0, rmax=0, soonest=1<<30, held=0, longest=0;
  always @(posedge clk) begin
    if(rst) begin waiting<=0; rwait<=0; t<=0; rt<=0; held<=0; end else begin
      t<=t+1; if(cap_req) begin t<=1; waiting<=1; end
      if(waiting && reading && m_done) begin waiting<=0; stored<=stored+1; if(t>slowest) slowest<=t; end
      if(px_valid && ph==0 && t>300 && stored!=0 && t<soonest) soonest<=t;   // the first pixel of the line after a stored row
      rt<=rt+1; if(row_req) begin rt<=1; rwait<=1; end
      if(rwait && row_ack) begin rwait<=0; fetched<=fetched+1; if(rt>rmax) rmax<=rt; end
      held<=(mw && !mtake)?held+1:0; if(held>longest) longest<=held; end end
  final if(stored!=0) $display("checks held: %0d rows stored, %0d clocks after the line's end at most (%0d allowed), the next line came after %0d or more. %0d light rows fetched (%0d clocks at most). A mark waited %0d clocks at most",stored,slowest,BUDGET,soonest,fetched,rmax,longest+1);
endmodule
bind chromatic_light light_checks checks(.clk(clk),.rst(rst),.act(core.act),.own(core.own),.cap_req(cap_req),.m_done(m_done),
  .px_valid(px_valid),.ph(pix.ph),.cv1(pix.cv1),.cv2(pix.cv2),.cw_we(pix.cw_we),.reg_we(reg_we),.reg_a(reg_a),.mw(pix.mw),.mtake(pix.mtake),.on(on),
  .il_valid(core.il[core.IL-1][42]),.il_b(core.il[core.IL-1][41]),.dr_valid(core.dr_v),.dr_b(core.dr_b_q),.dl_d(core.dl[core.DL-1][24]),.dl_e(core.dl[core.DL-1][23]),
  .fstart(fstart),.wt_(pix.wt_),.rq(pix.rq),.newline(pix.newline),.ny(pix.ny),
  .row_req(row_req),.row_ack(row_ack),.rowp(core.rowp),.row_we2(pix.row_we2),
  .t2(pix.t2),.sc(pix.sc),.so(pix.so),.rw(pix.rw));
