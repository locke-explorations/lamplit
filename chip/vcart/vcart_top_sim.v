// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Co-simulation top level tying together:
//   - jtag_vcart_bridge (GW_JTAG USER1/USER2 -> PSRAM)
//   - table_autoload    ($3F0000 LTBL record -> light_pixel regs 0x40..0xC3)
//   - chromatic_light   (real chip/engine/light_engine.v, BASE=23'h200000)
`default_nettype none

module vcart_top_sim #(
  parameter [22:0] LIGHT_BASE = 23'h200000,
  parameter [22:0] TABLE_ADDR = 23'h3F0000
)(
  // JTAG USER1/USER2 domain (tck)
  input  wire        tck,
  input  wire        trst_n,
  input  wire        tdi,
  input  wire        shift_u1,
  input  wire        update_u1,
  input  wire        capture_u2,
  input  wire        shift_u2,
  output wire        tdo_u2,

  // System / memory clock domain (xclk)
  input  wire        clk,
  input  wire        rst,

  // Optional external autoload trigger (for testing cold-boot / corrupt LTBL)
  input  wire        al_start_ext,
  input  wire        al_en_ext,

  // External light register writes (game side, active when autoload is idle)
  input  wire        ext_reg_we,
  input  wire [7:0]  ext_reg_a,
  input  wire [7:0]  ext_reg_d,

  // Light pixel stream interface
  input  wire        fstart,
  input  wire        px_valid,
  input  wire [14:0] px_c,
  input  wire [6:0]  px_tag,
  output wire        out_valid,
  output wire [17:0] out_rgb,
  output wire        light_on,
  output wire        light_busy,

  // Shared PSRAM master port (single port to tb_vcart.cpp model)
  output wire        m_req,
  output wire        m_rnw,
  output wire [22:0] m_addr,
  output wire [10:0] m_len,
  output wire [15:0] m_din,
  input  wire        m_wnext,
  input  wire        m_done,
  input  wire        m_dvalid,
  input  wire [15:0] m_dout,

  // Observability outputs for co-simulation assertions
  output wire        vcart_hold,
  output wire        vcart_en,
  output wire        use_table,
  output wire        rom_valid,
  output wire        table_valid,
  output wire        booted,
  output wire        boot_pulse,
  output wire        al_active,
  output wire        al_done,
  output wire        al_loaded,
  output wire        al_err,
  output wire        al_reg_we,
  output wire [7:0]  al_reg_a,
  output wire [7:0]  al_reg_d,
  output wire [1:0]  m_owner_out
);

  // JTAG bridge wires
  wire        br_m_req, br_m_rnw;
  wire [22:0] br_m_addr;
  wire [10:0] br_m_len;
  wire [15:0] br_m_din;

  // Table autoload wires
  wire        al_m_req, al_m_rnw;
  wire [22:0] al_m_addr;
  wire [10:0] al_m_len;
  wire        al_writing;

  // Light engine wires
  wire        lt_m_req, lt_m_rnw;
  wire [22:0] lt_m_addr;
  wire [10:0] lt_m_len;
  wire [15:0] lt_m_din;

  // Latch owner of the in-flight PSRAM transaction (0=light, 1=bridge, 2=autoload)
  reg [1:0] m_owner;
  wire sel_br = vcart_hold;
  wire sel_al = !vcart_hold && al_active;

  assign m_req  = sel_br ? br_m_req  : sel_al ? al_m_req  : lt_m_req;
  assign m_rnw  = sel_br ? br_m_rnw  : sel_al ? al_m_rnw  : lt_m_rnw;
  assign m_addr = sel_br ? br_m_addr : sel_al ? al_m_addr : lt_m_addr;
  assign m_len  = sel_br ? br_m_len  : sel_al ? al_m_len  : lt_m_len;
  assign m_din  = sel_br ? br_m_din  : lt_m_din;
  assign m_owner_out = m_owner;

  always @(posedge clk) begin
    if (rst)
      m_owner <= 2'd0;
    else if (m_req)
      m_owner <= sel_br ? 2'd1 : sel_al ? 2'd2 : 2'd0;
  end

  wire br_m_wnext  = (m_owner == 2'd1) && m_wnext;
  wire br_m_done   = (m_owner == 2'd1) && m_done;
  wire al_m_dvalid = (m_owner == 2'd2) && m_dvalid;
  wire al_m_done   = (m_owner == 2'd2) && m_done;
  wire lt_m_wnext  = (m_owner == 2'd0) && m_wnext;
  wire lt_m_dvalid = (m_owner == 2'd0) && m_dvalid;
  wire lt_m_done   = (m_owner == 2'd0) && m_done;

  // Bridge instance
  jtag_vcart_bridge u_bridge (
    .tck         (tck),
    .trst_n      (trst_n),
    .tdi         (tdi),
    .shift_u1    (shift_u1),
    .update_u1   (update_u1),
    .capture_u2  (capture_u2),
    .shift_u2    (shift_u2),
    .tdo_u2      (tdo_u2),
    .clk         (clk),
    .rst         (rst),
    .vcart_hold  (vcart_hold),
    .vcart_en    (vcart_en),
    .use_table   (use_table),
    .rom_valid   (rom_valid),
    .table_valid (table_valid),
    .booted      (booted),
    .boot_pulse  (boot_pulse),
    .m_req       (br_m_req),
    .m_rnw       (br_m_rnw),
    .m_addr      (br_m_addr),
    .m_len       (br_m_len),
    .m_din       (br_m_din),
    .m_wnext     (br_m_wnext),
    .m_done      (br_m_done)
  );

  // Table autoload instance (shares light_core's port5 when active)
  wire al_start  = boot_pulse || al_start_ext;
  wire al_enable = boot_pulse ? use_table : al_en_ext;

  table_autoload #(
    .TABLE_ADDR (TABLE_ADDR),
    .GAP_CYCLES (5'd16)
  ) u_autoload (
    .clk     (clk),
    .rst     (rst || vcart_hold),
    .start   (al_start),
    .enable  (al_enable),
    .active  (al_active),
    .m_req   (al_m_req),
    .m_rnw   (al_m_rnw),
    .m_addr  (al_m_addr),
    .m_len   (al_m_len),
    .m_dvalid(al_m_dvalid),
    .m_dout  (m_dout),
    .m_done  (al_m_done),
    .reg_we  (al_reg_we),
    .reg_a   (al_reg_a),
    .reg_d   (al_reg_d),
    .writing (al_writing),
    .done    (al_done),
    .loaded  (al_loaded),
    .err     (al_err)
  );

  // Mux register writes: autoload writes take precedence while active/writing
  wire       lt_reg_we = al_writing ? al_reg_we : ext_reg_we;
  wire [7:0] lt_reg_a  = al_writing ? al_reg_a  : ext_reg_a;
  wire [7:0] lt_reg_d  = al_writing ? al_reg_d  : ext_reg_d;

  // Real ChromatiX light engine relocated to LIGHT_BASE=23'h200000
  chromatic_light #(
    .BASE (LIGHT_BASE)
  ) u_light (
    .clk       (clk),
    .rst       (rst || vcart_hold),
    .reg_we    (lt_reg_we),
    .reg_a     (lt_reg_a),
    .reg_d     (lt_reg_d),
    .on        (light_on),
    .busy      (light_busy),
    .fstart    (fstart),
    .px_valid  (px_valid),
    .px_c      (px_c),
    .px_tag    (px_tag),
    .out_valid (out_valid),
    .out_rgb   (out_rgb),
    .m_req     (lt_m_req),
    .m_rnw     (lt_m_rnw),
    .m_addr    (lt_m_addr),
    .m_len     (lt_m_len),
    .m_din     (lt_m_din),
    .m_wnext   (lt_m_wnext),
    .m_done    (lt_m_done),
    .m_dvalid  (lt_m_dvalid),
    .m_dout    (m_dout)
  );

endmodule
`default_nettype wire
