// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Cycle-exact Verilator reproduction and fix-verification harness for the
// ChromatiX (81ce565) HBlank-DMA / stalled cartridge write-strobe hazard and
// the vcart_mbc_cache.v (commit 17b2980) write-handshake audit.
//
// Digital simulation analysis only — NOT a physical cartridge clearance.
`default_nettype none

// Top-level harness comparing all 4 gb.v/cart.v write-gate variants and
// all 3 vcart_mbc_cache.v write-handshake variants under identical stimulus.
module cart_hdma_gate_top (
    input  wire        hclk,
    input  wire        gbreset,
    input  wire        cpu_speed,
    input  wire        ce,
    input  wire        ce_2x,

    // Driven by cycle-exact GBse/T80 + hdma stimulus in tb_cart_hdma_gate.cpp
    input  wire        isGBC,
    input  wire        cpu_halt,
    input  wire        cpu_stop,
    input  wire        cpu_rd_n,
    input  wire        cpu_wr_n,
    input  wire        WRITE_CYCLE,
    input  wire [2:0]  TSTATEo,
    input  wire [15:0] cpu_addr,
    input  wire [7:0]  cpu_do,
    input  wire [7:0]  expected_din,

    input  wire        hdma_active,
    input  wire        hdma_rd,
    input  wire        hdma_sel_ext_bus,
    input  wire        hdma_sel_cram,
    input  wire [15:0] hdma_source_addr,
    input  wire        dma_read_ext_bus,

    output wire        hdma_cpu_stop,
    output wire        cpu_clken,
    output wire        DMA_on,
    output wire        cart_wr_ungated,
    output wire        cart_wr_gate_only,
    output wire        cart_wr_naive_hdma,

    // DUT 0: exact upstream 81ce565 (ungated cart_wr + unmodified cart.v)
    output wire        d0_wr_n,
    output wire        d0_rd_n,
    output wire        d0_cs_n,
    output wire        d0_dir,
    output wire [15:0] d0_a,
    output wire [7:0]  d0_dout,

    // DUT 1: 1-line write gate (~hdma_cpu_stop) + unmodified cart.v
    output wire        d1_wr_n,
    output wire        d1_rd_n,
    output wire        d1_cs_n,
    output wire        d1_dir,
    output wire [15:0] d1_a,
    output wire [7:0]  d1_dout,

    // DUT 2: 1-line write gate (~hdma_cpu_stop) + independent cart.v timing fix
    output wire        d2_wr_n,
    output wire        d2_rd_n,
    output wire        d2_cs_n,
    output wire        d2_dir,
    output wire [15:0] d2_a,
    output wire [7:0]  d2_dout,

    // DUT 3: naive gate (~hdma_active) + unmodified cart.v (shows dropped T2/T3 writes)
    output wire        d3_wr_n,
    output wire        d3_rd_n,
    output wire        d3_dir,
    output wire [7:0]  d3_dout,

    // Virtual cartridge audit outputs (commit 17b2980 contract)
    output wire [7:0]  vc0_mbc_rom_lo,
    output wire [31:0] vc0_mbc_wr_events,
    output wire [31:0] vc0_mbc_wrong_events,
    output wire [31:0] vc0_ram_wr_starts,
    output wire [31:0] vc0_ram_wr_wrong,
    output wire [31:0] vc0_ram_wr_repeats,

    output wire [7:0]  vc1_mbc_rom_lo,
    output wire [31:0] vc1_mbc_wr_events,
    output wire [31:0] vc1_mbc_wrong_events,
    output wire [31:0] vc1_ram_wr_starts,
    output wire [31:0] vc1_ram_wr_wrong,
    output wire [31:0] vc1_ram_wr_repeats,

    output wire [7:0]  vc2_mbc_rom_lo,
    output wire [31:0] vc2_mbc_wr_events,
    output wire [31:0] vc2_mbc_wrong_events,
    output wire [31:0] vc2_ram_wr_starts,
    output wire [31:0] vc2_ram_wr_wrong,
    output wire [31:0] vc2_ram_wr_repeats
);
    // Exact upstream gb.v:348-351
    wire ce_cpu = cpu_speed ? ce_2x : ce;
    assign hdma_cpu_stop = isGBC & hdma_active & cpu_rd_n & cpu_wr_n;
    assign cpu_clken     = ~hdma_cpu_stop & ce_cpu;

    // Exact upstream gb.v:1134-1161
    wire hdma_read_ext_bus = isGBC & hdma_rd & hdma_sel_ext_bus;
    assign DMA_on          = hdma_read_ext_bus | dma_read_ext_bus;

    wire sel_cram = (cpu_addr[15:13] == 3'b101);
    wire sel_wram = (cpu_addr[15:14] == 2'b11) && (~&cpu_addr[13:9]);

    wire nCS              = ~(hdma_read_ext_bus ? hdma_sel_cram : (sel_cram | sel_wram));
    wire [15:0] ext_bus_i = hdma_read_ext_bus ? hdma_source_addr : cpu_addr;
    wire ext_bus_a15      = ext_bus_i[15];
    wire ext_bus_cram_sel = ~nCS & ~ext_bus_i[14];
    wire ext_bus_rom_sel  = ~ext_bus_a15;
    wire cart_sel         = ext_bus_rom_sel | ext_bus_cram_sel;

    // Upstream gb.v:1158 (ungated by hdma_cpu_stop!)
    assign cart_wr_ungated    = cart_sel & WRITE_CYCLE & ~hdma_read_ext_bus & ~dma_read_ext_bus;
    // Proposed 1-line write gate (gb.v:1158)
    assign cart_wr_gate_only  = cart_sel & WRITE_CYCLE & ~hdma_cpu_stop & ~hdma_read_ext_bus & ~dma_read_ext_bus;
    // Naive alternative (~hdma_active) — shown to drop in-flight T2/T3 writes
    assign cart_wr_naive_hdma = cart_sel & WRITE_CYCLE & ~hdma_active & ~hdma_read_ext_bus & ~dma_read_ext_bus;

    wire d0_clk_unused, d1_clk_unused, d2_clk_unused, d3_clk_unused, d3_cs_unused;
    wire [3:0] d0_cnt_unused, d1_cnt_unused, d2_cnt_unused, d3_cnt_unused;
    wire [15:0] d3_a_unused;

    // DUT 0: Exact upstream ChromatiX 81ce565
    cart_ctrl_model #(.MODE_TIMING_FIX(0)) u_cart_ungated (
        .hclk(hclk), .ce(ce), .ce_2x(ce_2x), .gbreset(gbreset),
        .cpu_speed(cpu_speed), .cpu_halt(cpu_halt), .cpu_stop(cpu_stop),
        .DMA_on(DMA_on), .hdma_active(hdma_active),
        .cpu_stall(hdma_cpu_stop), .cpu_wr_n(cpu_wr_n),
        .wr(cart_wr_ungated), .a(ext_bus_i), .CART_DOUT(cpu_do), .nCS(nCS), .TSTATEo(TSTATEo),
        .CART_A(d0_a), .CART_CLK(d0_clk_unused), .CART_CS(d0_cs_n), .CART_RD(d0_rd_n),
        .CART_WR(d0_wr_n), .CART_DOUT_r1(d0_dout), .CART_DATA_DIR(d0_dir), .counter_o(d0_cnt_unused)
    );

    // DUT 1: 1-line write gate only (~hdma_cpu_stop)
    cart_ctrl_model #(.MODE_TIMING_FIX(0)) u_cart_gate_only (
        .hclk(hclk), .ce(ce), .ce_2x(ce_2x), .gbreset(gbreset),
        .cpu_speed(cpu_speed), .cpu_halt(cpu_halt), .cpu_stop(cpu_stop),
        .DMA_on(DMA_on), .hdma_active(hdma_active),
        .cpu_stall(hdma_cpu_stop), .cpu_wr_n(cpu_wr_n),
        .wr(cart_wr_gate_only), .a(ext_bus_i), .CART_DOUT(cpu_do), .nCS(nCS), .TSTATEo(TSTATEo),
        .CART_A(d1_a), .CART_CLK(d1_clk_unused), .CART_CS(d1_cs_n), .CART_RD(d1_rd_n),
        .CART_WR(d1_wr_n), .CART_DOUT_r1(d1_dout), .CART_DATA_DIR(d1_dir), .counter_o(d1_cnt_unused)
    );

    // DUT 2: 1-line write gate + independent cart.v timing fix
    cart_ctrl_model #(.MODE_TIMING_FIX(1)) u_cart_gate_timing (
        .hclk(hclk), .ce(ce), .ce_2x(ce_2x), .gbreset(gbreset),
        .cpu_speed(cpu_speed), .cpu_halt(cpu_halt), .cpu_stop(cpu_stop),
        .DMA_on(DMA_on), .hdma_active(hdma_active),
        .cpu_stall(hdma_cpu_stop), .cpu_wr_n(cpu_wr_n),
        .wr(cart_wr_gate_only), .a(ext_bus_i), .CART_DOUT(cpu_do), .nCS(nCS), .TSTATEo(TSTATEo),
        .CART_A(d2_a), .CART_CLK(d2_clk_unused), .CART_CS(d2_cs_n), .CART_RD(d2_rd_n),
        .CART_WR(d2_wr_n), .CART_DOUT_r1(d2_dout), .CART_DATA_DIR(d2_dir), .counter_o(d2_cnt_unused)
    );

    // DUT 3: Naive ~hdma_active gate (demonstrates dropped in-flight T2/T3 writes)
    cart_ctrl_model #(.MODE_TIMING_FIX(0)) u_cart_naive (
        .hclk(hclk), .ce(ce), .ce_2x(ce_2x), .gbreset(gbreset),
        .cpu_speed(cpu_speed), .cpu_halt(cpu_halt), .cpu_stop(cpu_stop),
        .DMA_on(DMA_on), .hdma_active(hdma_active),
        .cpu_stall(hdma_cpu_stop), .cpu_wr_n(cpu_wr_n),
        .wr(cart_wr_naive_hdma), .a(ext_bus_i), .CART_DOUT(cpu_do), .nCS(nCS), .TSTATEo(TSTATEo),
        .CART_A(d3_a_unused), .CART_CLK(d3_clk_unused), .CART_CS(d3_cs_unused), .CART_RD(d3_rd_n),
        .CART_WR(d3_wr_n), .CART_DOUT_r1(d3_dout), .CART_DATA_DIR(d3_dir), .counter_o(d3_cnt_unused)
    );

    // Virtual cartridge write-handshake models (commit 17b2980 contract)
    wire vc0_stale_unused, vc1_stale_unused, vc2_stale_unused;
    wire [7:0] vc0_ram_unused, vc1_ram_unused, vc2_ram_unused;

    vcart_wr_contract_model #(.GUARDED(0), .WR_LAT_HCLKS(12)) u_vc_ungated (
        .hclk(hclk), .hrst(gbreset), .enable(1'b1),
        .wr(cart_wr_ungated), .cpu_wr_n(cpu_wr_n), .dma(DMA_on),
        .a(ext_bus_i), .din(cpu_do), .expected_din(expected_din),
        .mbc_rom_lo(vc0_mbc_rom_lo), .mbc_stale_hit(vc0_stale_unused),
        .mbc_wr_events(vc0_mbc_wr_events), .mbc_wrong_events(vc0_mbc_wrong_events),
        .ram_wr_starts(vc0_ram_wr_starts), .ram_wr_wrong(vc0_ram_wr_wrong),
        .ram_wr_repeats(vc0_ram_wr_repeats), .ram_last_byte(vc0_ram_unused)
    );

    vcart_wr_contract_model #(.GUARDED(0), .WR_LAT_HCLKS(12)) u_vc_gate_only (
        .hclk(hclk), .hrst(gbreset), .enable(1'b1),
        .wr(cart_wr_gate_only), .cpu_wr_n(cpu_wr_n), .dma(DMA_on),
        .a(ext_bus_i), .din(cpu_do), .expected_din(expected_din),
        .mbc_rom_lo(vc1_mbc_rom_lo), .mbc_stale_hit(vc1_stale_unused),
        .mbc_wr_events(vc1_mbc_wr_events), .mbc_wrong_events(vc1_mbc_wrong_events),
        .ram_wr_starts(vc1_ram_wr_starts), .ram_wr_wrong(vc1_ram_wr_wrong),
        .ram_wr_repeats(vc1_ram_wr_repeats), .ram_last_byte(vc1_ram_unused)
    );

    vcart_wr_contract_model #(.GUARDED(1), .WR_LAT_HCLKS(12)) u_vc_guarded (
        .hclk(hclk), .hrst(gbreset), .enable(1'b1),
        .wr(cart_wr_gate_only), .cpu_wr_n(cpu_wr_n), .dma(DMA_on),
        .a(ext_bus_i), .din(cpu_do), .expected_din(expected_din),
        .mbc_rom_lo(vc2_mbc_rom_lo), .mbc_stale_hit(vc2_stale_unused),
        .mbc_wr_events(vc2_mbc_wr_events), .mbc_wrong_events(vc2_mbc_wrong_events),
        .ram_wr_starts(vc2_ram_wr_starts), .ram_wr_wrong(vc2_ram_wr_wrong),
        .ram_wr_repeats(vc2_ram_wr_repeats), .ram_last_byte(vc2_ram_unused)
    );

    wire _unused_ok = &{
        1'b0,
        d0_clk_unused, d1_clk_unused, d2_clk_unused, d3_clk_unused, d3_cs_unused,
        d0_cnt_unused, d1_cnt_unused, d2_cnt_unused, d3_cnt_unused, d3_a_unused,
        vc0_stale_unused, vc1_stale_unused, vc2_stale_unused,
        vc0_ram_unused, vc1_ram_unused, vc2_ram_unused
    };
endmodule
`default_nettype wire
