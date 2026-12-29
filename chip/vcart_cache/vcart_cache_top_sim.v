// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Co-simulation top wiring vcart_mbc_cache (hclk) and real chromatic_light
// (BASE=23'h200000, xclk) to a single MultiPortRAMCtrl-priority PSRAM model
// in tb_vcart_cache.cpp (priority: vcart > screen > light).
`default_nettype none

module vcart_cache_top_sim #(
  parameter [22:0]  LIGHT_BASE = 23'h200000,
  parameter [22:0]  ROM_BASE   = 23'h400000,
  parameter [22:0]  ROM_END    = 23'h780000,
  parameter [22:0]  RAM_BASE   = 23'h780000,
  parameter [22:0]  RAM_END    = 23'h7A0000,
  parameter integer LINES      = 64
)(
  // Clocks & resets
  input  wire        hclk,
  input  wire        hrst,
  input  wire        xclk,
  input  wire        xrst,
  // Virtual cartridge Game Boy bus (hclk domain)
  input  wire        vc_enable,
  input  wire [2:0]  vc_mbc_type,
  input  wire [8:0]  vc_rom_mask,
  input  wire [3:0]  vc_ram_mask,
  input  wire [15:0] vc_a,
  input  wire        vc_rd,
  input  wire        vc_wr,
  input  wire [7:0]  vc_din,
  input  wire        vc_dma,
  input  wire        vc_flush,
  output wire [7:0]  vc_data,
  output wire        vc_wait,
  output wire [31:0] vc_reads,
  output wire [31:0] vc_misses,
  output wire [31:0] vc_stalls,
  // Virtual cartridge PSRAM port (xclk domain, priority 0)
  output wire        vc_m_req,
  output wire        vc_m_rnw,
  output wire [22:0] vc_m_addr,
  output wire [10:0] vc_m_len,
  output wire [15:0] vc_m_din,
  input  wire        vc_m_wnext,
  input  wire        vc_m_done,
  input  wire        vc_m_dvalid,
  input  wire [15:0] vc_m_dout,
  // chromatic_light control & pixel interface (xclk domain)
  input  wire        lt_reg_we,
  input  wire [7:0]  lt_reg_a,
  input  wire [7:0]  lt_reg_d,
  output wire        lt_on,
  output wire        lt_busy,
  input  wire        lt_fstart,
  input  wire        lt_px_valid,
  input  wire [14:0] lt_px_c,
  input  wire [6:0]  lt_px_tag,
  output wire        lt_out_valid,
  output wire [17:0] lt_out_rgb,
  // chromatic_light PSRAM port (xclk domain, priority 2)
  output wire        lt_m_req,
  output wire        lt_m_rnw,
  output wire [22:0] lt_m_addr,
  output wire [10:0] lt_m_len,
  output wire [15:0] lt_m_din,
  input  wire        lt_m_wnext,
  input  wire        lt_m_done,
  input  wire        lt_m_dvalid,
  input  wire [15:0] lt_m_dout
);

  vcart_mbc_cache #(
    .ROM_BASE(ROM_BASE),
    .ROM_END (ROM_END),
    .RAM_BASE(RAM_BASE),
    .RAM_END (RAM_END),
    .LINES   (LINES)
  ) u_vcart (
    .hclk    (hclk),
    .hrst    (hrst),
    .enable  (vc_enable),
    .mbc_type(vc_mbc_type),
    .rom_mask(vc_rom_mask),
    .ram_mask(vc_ram_mask),
    .a       (vc_a),
    .rd      (vc_rd),
    .wr      (vc_wr),
    .din     (vc_din),
    .dma     (vc_dma),
    .flush   (vc_flush),
    .data    (vc_data),
    .wait_o  (vc_wait),
    .reads_o (vc_reads),
    .misses_o(vc_misses),
    .stalls_o(vc_stalls),
    .xclk    (xclk),
    .xrst    (xrst),
    .m_req   (vc_m_req),
    .m_rnw   (vc_m_rnw),
    .m_addr  (vc_m_addr),
    .m_len   (vc_m_len),
    .m_din   (vc_m_din),
    .m_wnext (vc_m_wnext),
    .m_done  (vc_m_done),
    .m_dvalid(vc_m_dvalid),
    .m_dout  (vc_m_dout)
  );

  chromatic_light #(
    .BASE(LIGHT_BASE)
  ) u_light (
    .clk      (xclk),
    .rst      (xrst),
    .reg_we   (lt_reg_we),
    .reg_a    (lt_reg_a),
    .reg_d    (lt_reg_d),
    .on       (lt_on),
    .busy     (lt_busy),
    .fstart   (lt_fstart),
    .px_valid (lt_px_valid),
    .px_c     (lt_px_c),
    .px_tag   (lt_px_tag),
    .out_valid(lt_out_valid),
    .out_rgb  (lt_out_rgb),
    .m_req    (lt_m_req),
    .m_rnw    (lt_m_rnw),
    .m_addr   (lt_m_addr),
    .m_len    (lt_m_len),
    .m_din    (lt_m_din),
    .m_wnext  (lt_m_wnext),
    .m_done   (lt_m_done),
    .m_dvalid (lt_m_dvalid),
    .m_dout   (lt_m_dout)
  );

endmodule
`default_nettype wire
