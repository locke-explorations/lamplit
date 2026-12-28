// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Unified Lamplit 2.0 Virtual-Cartridge + Live-Light Hardware System Top.
// SIMULATED ONLY — NOT YET SYNTHESIZED OR RUN ON A REAL CHROMATIC.
//
// Wires together all three verified Lamplit 2.0 RTL subsystems on ONE shared
// 8 MB MultiPortRAMCtrl-compatible PSRAM port (strict-priority burst-atomic arbiter):
//   1. jtag_vcart_bridge (USER1/USER2 async tck -> xclk, ROM $400000..$77FFFF, Table $3F0000)
//   2. table_autoload    ($3F0000 "LTBL" CRC-16/CCITT-FALSE -> regs 0x40..0xC3)
//   3. vcart_mbc_cache   (0-BRAM LUT-RAM MBC1/2/3/5 + 128 KB SRAM cache, hclk <-> xclk)
//   4. light_cdc (from light_tap.v) + chromatic_light #(.BASE(23'h200000)) (fast 23.45 ms core)
//
// PSRAM Address Map (strictly non-overlapping, enforced by hardware & testbench):
//   0x000000 - 0x1FFFFF  Stock / console (screen traffic)
//   0x200000 - 0x37FFFF  chromatic_light working buffers (1.5 MB)
//   0x3F0000 - 0x3F008F  .table "LTBL" auto-boot record (144 B)
//   0x400000 - 0x77FFFF  Virtual cartridge ROM (3.5 MB, 224 x 16 KB banks)
//   0x780000 - 0x79FFFF  Virtual cartridge Save RAM (128 KB, 16 x 8 KB banks)
//
// Arbiter Priority (when PSRAM is idle):
//   0: jtag_vcart_bridge (only while vcart_hold=1)
//   1: vcart_mbc_cache
//   2: screen_ext (simulated stock ChromatiX display traffic)
//   3: table_autoload
//   4: chromatic_light
//
// Burst-atomic arbitration keeps psram_owner locked until m_done so even if
// warm reset or vcart_hold fires mid-burst, the orphaned burst drains cleanly
// back to its original owner (light_core's m_drain) with zero protocol errors.
`default_nettype none

module vcart_system_top #(
  parameter [22:0]  LIGHT_BASE = 23'h200000,
  parameter [22:0]  TABLE_ADDR = 23'h3F0000,
  parameter [22:0]  ROM_BASE   = 23'h400000,
  parameter [22:0]  ROM_END    = 23'h780000,
  parameter [22:0]  RAM_BASE   = 23'h780000,
  parameter [22:0]  RAM_END    = 23'h7A0000,
  parameter integer LINES      = 64
)(
  // JTAG USER1/USER2 clock domain (tck ~6 MHz, async)
  input  wire        tck,
  input  wire        trst_n,
  input  wire        tdi,
  input  wire        shift_u1,
  input  wire        update_u1,
  input  wire        capture_u2,
  input  wire        shift_u2,
  output wire        tdo_u2,

  // Game Boy clock domain (hclk = 16.78 MHz) & memory clock domain (xclk = 67.11 MHz)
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

  // Game Boy video + light register write interface (hclk domain, fed through hardened light_cdc)
  input  wire        lcd_clkena,
  input  wire [14:0] lcd_data,
  input  wire [6:0]  lcd_tag,
  input  wire        lcd_vsync,
  input  wire        lt_wr,
  input  wire [7:0]  lt_a,
  input  wire [7:0]  lt_d,

  // Optional external table_autoload trigger (xclk domain)
  input  wire        al_start_ext,
  input  wire        al_en_ext,

  // Simulated stock screen traffic port (xclk domain, priority between vcart and autoload)
  input  wire        sc_req,
  input  wire        sc_rnw,
  input  wire [22:0] sc_addr,
  input  wire [10:0] sc_len,
  output wire        sc_done,

  // Lit pixel outputs (xclk domain)
  output wire        out_valid,
  output wire [17:0] out_rgb,
  output wire        light_on,
  output wire        light_busy,

  // Unified single PSRAM master port (xclk domain, MultiPortRAMCtrl handshake)
  input  wire        m_ready,
  output reg         m_req,
  output reg         m_rnw,
  output reg  [22:0] m_addr,
  output reg  [10:0] m_len,
  output wire [15:0] m_din,
  input  wire        m_wnext,
  input  wire        m_done,
  input  wire        m_dvalid,
  input  wire [15:0] m_dout,

  // Observability outputs for co-simulation proofs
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
  output wire        cdc_reg_we,
  output wire [7:0]  cdc_reg_a,
  output wire [7:0]  cdc_reg_d,
  output wire        cdc_fstart,
  output wire        cdc_px_valid,
  output wire [2:0]  m_owner_out,
  output wire        m_busy_out,
  output wire        arb_req_valid,
  output wire [2:0]  arb_req_owner
);

  // Arbiter owner IDs
  localparam [2:0] OWN_BRIDGE   = 3'd0;
  localparam [2:0] OWN_VCART    = 3'd1;
  localparam [2:0] OWN_SCREEN   = 3'd2;
  localparam [2:0] OWN_AUTOLOAD = 3'd3;
  localparam [2:0] OWN_LIGHT    = 3'd4;

  // Sync vcart_hold into hclk domain for warm reset of Game Boy-side logic
  reg hold_h1, hold_h2;
  always @(posedge hclk) begin
    hold_h1 <= vcart_hold;
    hold_h2 <= hold_h1;
  end
  wire gb_hrst = hrst || hold_h2;
  wire gb_xrst = xrst || vcart_hold;

  // ------------------------------------------------------------------
  // 1. GW_JTAG USER1/USER2 -> PSRAM bridge
  // ------------------------------------------------------------------
  wire        br_m_req, br_m_rnw;
  wire [22:0] br_m_addr;
  wire [10:0] br_m_len;
  wire [15:0] br_m_din;

  // ------------------------------------------------------------------
  // 2. External .table auto-boot loader ($3F0000 "LTBL")
  // ------------------------------------------------------------------
  wire        al_m_req, al_m_rnw;
  wire [22:0] al_m_addr;
  wire [10:0] al_m_len;
  wire        al_writing;

  // ------------------------------------------------------------------
  // 3. Zero-BRAM distributed-LUT-RAM Virtual Cartridge controller
  // ------------------------------------------------------------------
  wire        vc_m_req, vc_m_rnw;
  wire [22:0] vc_m_addr;
  wire [10:0] vc_m_len;
  wire [15:0] vc_m_din;

  // ------------------------------------------------------------------
  // 4. Hardened light_cdc + fast chromatic_light (BASE=23'h200000)
  // ------------------------------------------------------------------
  wire        lt_m_req, lt_m_rnw;
  wire [22:0] lt_m_addr;
  wire [10:0] lt_m_len;
  wire [15:0] lt_m_din;

  wire [14:0] cdc_px_c;
  wire [6:0]  cdc_px_tag;

  // ------------------------------------------------------------------
  // Strict-priority, burst-atomic, non-dropping 5-port PSRAM arbiter
  // ------------------------------------------------------------------
  reg        psram_busy;
  reg [2:0]  psram_owner;

  reg        pend_br, pend_vc, pend_sc, pend_al, pend_lt;
  reg        p_br_rnw, p_vc_rnw, p_sc_rnw, p_al_rnw, p_lt_rnw;
  reg [22:0] p_br_addr, p_vc_addr, p_sc_addr, p_al_addr, p_lt_addr;
  reg [10:0] p_br_len, p_vc_len, p_sc_len, p_al_len, p_lt_len;

  wire vc_drain_busy = psram_busy && (psram_owner == OWN_VCART);
  wire vc_xrst       = xrst || (vcart_hold && !vc_drain_busy);

  // Effective ready requests (either newly pulsed or latched)
  wire eff_br = pend_br || br_m_req;
  wire eff_vc = !vc_xrst && (pend_vc || vc_m_req);
  wire eff_sc = pend_sc || sc_req;
  wire eff_al = !gb_xrst && (pend_al || al_m_req);
  wire eff_lt = !gb_xrst && (pend_lt || lt_m_req);

  wire can_launch = !psram_busy && m_ready;

  wire take_br = can_launch && vcart_hold && eff_br;
  wire take_vc = can_launch && !take_br && eff_vc;
  wire take_sc = can_launch && !take_br && !take_vc && eff_sc;
  wire take_al = can_launch && !take_br && !take_vc && !take_sc && eff_al;
  wire take_lt = can_launch && !take_br && !take_vc && !take_sc && !take_al && eff_lt;

  always @(posedge xclk) begin
    m_req <= 1'b0;
    if (xrst) begin
      psram_busy  <= 1'b0;
      psram_owner <= OWN_LIGHT;
      m_rnw       <= 1'b1;
      m_addr      <= 23'd0;
      m_len       <= 11'd0;
      pend_br     <= 1'b0;
      pend_vc     <= 1'b0;
      pend_sc     <= 1'b0;
      pend_al     <= 1'b0;
      pend_lt     <= 1'b0;
      p_br_rnw    <= 1'b0; p_br_addr <= 23'd0; p_br_len <= 11'd0;
      p_vc_rnw    <= 1'b1; p_vc_addr <= 23'd0; p_vc_len <= 11'd0;
      p_sc_rnw    <= 1'b1; p_sc_addr <= 23'd0; p_sc_len <= 11'd0;
      p_al_rnw    <= 1'b1; p_al_addr <= 23'd0; p_al_len <= 11'd0;
      p_lt_rnw    <= 1'b1; p_lt_addr <= 23'd0; p_lt_len <= 11'd0;
    end else begin
      // Track burst lifetime: locked until m_done (then m_ready guards GAP)
      if (psram_busy && m_done)
        psram_busy <= 1'b0;

      // Latch any incoming request that is not immediately launched
      if (br_m_req && !take_br) begin
        pend_br   <= 1'b1;
        p_br_rnw  <= br_m_rnw;
        p_br_addr <= br_m_addr;
        p_br_len  <= br_m_len;
      end else if (take_br) begin
        pend_br <= 1'b0;
      end

      if (vc_xrst) begin
        pend_vc <= 1'b0;
      end else if (vc_m_req && !take_vc) begin
        pend_vc   <= 1'b1;
        p_vc_rnw  <= vc_m_rnw;
        p_vc_addr <= vc_m_addr;
        p_vc_len  <= vc_m_len;
      end else if (take_vc) begin
        pend_vc <= 1'b0;
      end

      if (sc_req && !take_sc) begin
        pend_sc   <= 1'b1;
        p_sc_rnw  <= sc_rnw;
        p_sc_addr <= sc_addr;
        p_sc_len  <= sc_len;
      end else if (take_sc) begin
        pend_sc <= 1'b0;
      end

      if (gb_xrst) begin
        pend_al <= 1'b0;
      end else if (al_m_req && !take_al) begin
        pend_al   <= 1'b1;
        p_al_rnw  <= al_m_rnw;
        p_al_addr <= al_m_addr;
        p_al_len  <= al_m_len;
      end else if (take_al) begin
        pend_al <= 1'b0;
      end

      if (gb_xrst) begin
        pend_lt <= 1'b0;
      end else if (lt_m_req && !take_lt) begin
        pend_lt   <= 1'b1;
        p_lt_rnw  <= lt_m_rnw;
        p_lt_addr <= lt_m_addr;
        p_lt_len  <= lt_m_len;
      end else if (take_lt) begin
        pend_lt <= 1'b0;
      end

      // Issue highest-priority ready burst when PSRAM is idle
      if (take_br) begin
        psram_busy  <= 1'b1;
        psram_owner <= OWN_BRIDGE;
        m_req       <= 1'b1;
        m_rnw       <= pend_br ? p_br_rnw  : br_m_rnw;
        m_addr      <= pend_br ? p_br_addr : br_m_addr;
        m_len       <= pend_br ? p_br_len  : br_m_len;
      end else if (take_vc) begin
        psram_busy  <= 1'b1;
        psram_owner <= OWN_VCART;
        m_req       <= 1'b1;
        m_rnw       <= pend_vc ? p_vc_rnw  : vc_m_rnw;
        m_addr      <= pend_vc ? p_vc_addr : vc_m_addr;
        m_len       <= pend_vc ? p_vc_len  : vc_m_len;
      end else if (take_sc) begin
        psram_busy  <= 1'b1;
        psram_owner <= OWN_SCREEN;
        m_req       <= 1'b1;
        m_rnw       <= pend_sc ? p_sc_rnw  : sc_rnw;
        m_addr      <= pend_sc ? p_sc_addr : sc_addr;
        m_len       <= pend_sc ? p_sc_len  : sc_len;
      end else if (take_al) begin
        psram_busy  <= 1'b1;
        psram_owner <= OWN_AUTOLOAD;
        m_req       <= 1'b1;
        m_rnw       <= pend_al ? p_al_rnw  : al_m_rnw;
        m_addr      <= pend_al ? p_al_addr : al_m_addr;
        m_len       <= pend_al ? p_al_len  : al_m_len;
      end else if (take_lt) begin
        psram_busy  <= 1'b1;
        psram_owner <= OWN_LIGHT;
        m_req       <= 1'b1;
        m_rnw       <= pend_lt ? p_lt_rnw  : lt_m_rnw;
        m_addr      <= pend_lt ? p_lt_addr : lt_m_addr;
        m_len       <= pend_lt ? p_lt_len  : lt_m_len;
      end
    end
  end

  // Write data mux follows locked psram_owner (live stream for bridge/light, constant for vcart)
  assign m_din = (psram_owner == OWN_BRIDGE) ? br_m_din :
                 (psram_owner == OWN_VCART)  ? vc_m_din :
                 (psram_owner == OWN_LIGHT)  ? lt_m_din : 16'd0;

  // Return handshakes strictly routed to locked psram_owner while psram_busy
  wire br_m_wnext  = psram_busy && (psram_owner == OWN_BRIDGE)   && m_wnext;
  wire br_m_done   = psram_busy && (psram_owner == OWN_BRIDGE)   && m_done;
  wire vc_m_wnext  = psram_busy && (psram_owner == OWN_VCART)    && m_wnext;
  wire vc_m_dvalid = psram_busy && (psram_owner == OWN_VCART)    && m_dvalid;
  wire vc_m_done   = psram_busy && (psram_owner == OWN_VCART)    && m_done;
  assign sc_done   = psram_busy && (psram_owner == OWN_SCREEN)   && m_done;
  wire al_m_dvalid = psram_busy && (psram_owner == OWN_AUTOLOAD) && m_dvalid;
  wire al_m_done   = psram_busy && (psram_owner == OWN_AUTOLOAD) && m_done;
  wire lt_m_wnext  = psram_busy && (psram_owner == OWN_LIGHT)    && m_wnext;
  wire lt_m_dvalid = psram_busy && (psram_owner == OWN_LIGHT)    && m_dvalid;
  wire lt_m_done   = psram_busy && (psram_owner == OWN_LIGHT)    && m_done;

  assign m_owner_out   = psram_owner;
  assign m_busy_out    = psram_busy;
  assign arb_req_valid = m_req;
  assign arb_req_owner = psram_owner;

  // ------------------------------------------------------------------
  // Instantiate subsystems
  // ------------------------------------------------------------------
  jtag_vcart_bridge u_bridge (
    .tck         (tck),
    .trst_n      (trst_n),
    .tdi         (tdi),
    .shift_u1    (shift_u1),
    .update_u1   (update_u1),
    .capture_u2  (capture_u2),
    .shift_u2    (shift_u2),
    .tdo_u2      (tdo_u2),
    .clk         (xclk),
    .rst         (xrst),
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

  wire al_start  = boot_pulse || al_start_ext;
  wire al_enable = boot_pulse ? use_table : al_en_ext;

  table_autoload #(
    .TABLE_ADDR (TABLE_ADDR),
    .GAP_CYCLES (5'd16)
  ) u_autoload (
    .clk      (xclk),
    .rst      (gb_xrst),
    .start    (al_start),
    .enable   (al_enable),
    .active   (al_active),
    .m_req    (al_m_req),
    .m_rnw    (al_m_rnw),
    .m_addr   (al_m_addr),
    .m_len    (al_m_len),
    .m_dvalid (al_m_dvalid),
    .m_dout   (m_dout),
    .m_done   (al_m_done),
    .reg_we   (al_reg_we),
    .reg_a    (al_reg_a),
    .reg_d    (al_reg_d),
    .writing  (al_writing),
    .done     (al_done),
    .loaded   (al_loaded),
    .err      (al_err)
  );

  vcart_mbc_cache #(
    .ROM_BASE (ROM_BASE),
    .ROM_END  (ROM_END),
    .RAM_BASE (RAM_BASE),
    .RAM_END  (RAM_END),
    .LINES    (LINES)
  ) u_vcart (
    .hclk     (hclk),
    .hrst     (gb_hrst),
    .enable   (vc_enable && !hold_h2),
    .mbc_type (vc_mbc_type),
    .rom_mask (vc_rom_mask),
    .ram_mask (vc_ram_mask),
    .a        (vc_a),
    .rd       (vc_rd),
    .wr       (vc_wr),
    .din      (vc_din),
    .dma      (vc_dma),
    .flush    (vc_flush),
    .data     (vc_data),
    .wait_o   (vc_wait),
    .reads_o  (vc_reads),
    .misses_o (vc_misses),
    .stalls_o (vc_stalls),
    .xclk     (xclk),
    .xrst     (vc_xrst),
    .m_req    (vc_m_req),
    .m_rnw    (vc_m_rnw),
    .m_addr   (vc_m_addr),
    .m_len    (vc_m_len),
    .m_din    (vc_m_din),
    .m_wnext  (vc_m_wnext),
    .m_done   (vc_m_done),
    .m_dvalid (vc_m_dvalid),
    .m_dout   (m_dout)
  );

  light_cdc u_cdc (
    .hclk       (hclk),
    .clk        (xclk),
    .rst        (gb_xrst),
    .lcd_clkena (lcd_clkena),
    .lcd_data   (lcd_data),
    .lcd_tag    (lcd_tag),
    .lcd_vsync  (lcd_vsync),
    .lt_wr      (lt_wr),
    .lt_a       (lt_a),
    .lt_d       (lt_d),
    .fstart     (cdc_fstart),
    .px_valid   (cdc_px_valid),
    .px_c       (cdc_px_c),
    .px_tag     (cdc_px_tag),
    .reg_we     (cdc_reg_we),
    .reg_a      (cdc_reg_a),
    .reg_d      (cdc_reg_d)
  );

  // Autoload writes take precedence over game-side CDC writes while streaming .table
  wire       lt_reg_we = al_writing ? al_reg_we : cdc_reg_we;
  wire [7:0] lt_reg_a  = al_writing ? al_reg_a  : cdc_reg_a;
  wire [7:0] lt_reg_d  = al_writing ? al_reg_d  : cdc_reg_d;

  chromatic_light #(
    .BASE (LIGHT_BASE)
  ) u_light (
    .clk       (xclk),
    .rst       (gb_xrst),
    .reg_we    (lt_reg_we),
    .reg_a     (lt_reg_a),
    .reg_d     (lt_reg_d),
    .on        (light_on),
    .busy      (light_busy),
    .fstart    (cdc_fstart),
    .px_valid  (cdc_px_valid),
    .px_c      (cdc_px_c),
    .px_tag    (cdc_px_tag),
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
