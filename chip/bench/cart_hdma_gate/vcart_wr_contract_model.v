// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Digital simulation analysis only — NOT a physical cartridge clearance.
`default_nettype none


// Faithful write-handshake contract model of vcart_mbc_cache.v
// (origin/feat/v2-vcart-mbc-cache-rtl, commit 17b2980, lines 162-163, 307-345, 366-451).
// GUARDED == 0: exact vcart_mbc_cache.v behavior (level-sensitive wr, no wr_done).
// GUARDED == 1: adds write-phase qualification (wr & ~cpu_wr_n) and wr_done latch
//               (matching upstream vcart.py:280) so each CPU store fires once.
module vcart_wr_contract_model #(
    parameter integer GUARDED      = 0,
    parameter integer WR_LAT_HCLKS = 12
)(
    input  wire        hclk,
    input  wire        hrst,
    input  wire        enable,
    input  wire        wr,
    input  wire        cpu_wr_n,
    input  wire        dma,
    input  wire [15:0] a,
    input  wire [7:0]  din,
    input  wire [7:0]  expected_din,

    output reg  [7:0]  mbc_rom_lo,
    output reg         mbc_stale_hit,
    output reg  [31:0] mbc_wr_events,
    output reg  [31:0] mbc_wrong_events,
    output reg  [31:0] ram_wr_starts,
    output reg  [31:0] ram_wr_wrong,
    output reg  [31:0] ram_wr_repeats,
    output reg  [7:0]  ram_last_byte
);
    wire is_rom_area = !a[15];
    wire is_ram_area = (a[15:13] == 3'b101);
    wire is_mbc_reg  = is_rom_area && (a[14:13] == 2'b01); // $2000-$3FFF
    wire _unused_a   = &{1'b0, a[12:0]};

    reg       wr_done;
    reg       busy;
    reg [5:0] lat_cnt;
    reg       wrote_this_pulse;

    wire wr_qual = (GUARDED != 0) ? (wr && ~cpu_wr_n) : wr;
    wire wr_eff  = (GUARDED != 0) ? (wr_qual && !wr_done) : wr_qual;

    wire mbc_wr_req = enable && wr_eff && !dma && is_mbc_reg;
    wire ram_wr_req = enable && wr_eff && !dma && is_ram_area;

    reg prev_mbc_wr_ok;

    always @(posedge hclk) begin
        if (hrst) begin
            mbc_rom_lo       <= 8'd1;
            mbc_stale_hit    <= 1'b0;
            mbc_wr_events    <= 32'd0;
            mbc_wrong_events <= 32'd0;
            ram_wr_starts    <= 32'd0;
            ram_wr_wrong     <= 32'd0;
            ram_wr_repeats   <= 32'd0;
            ram_last_byte    <= 8'd0;
            wr_done          <= 1'b0;
            busy             <= 1'b0;
            lat_cnt          <= 6'd0;
            wrote_this_pulse <= 1'b0;
            prev_mbc_wr_ok   <= 1'b0;
        end else begin
            if (!wr_qual) begin
                wr_done          <= 1'b0;
                wrote_this_pulse <= 1'b0;
            end

            // MBC register write (immediate, never stalls CPU)
            if (mbc_wr_req) begin
                mbc_rom_lo <= din;
                if (!prev_mbc_wr_ok) begin
                    mbc_wr_events <= mbc_wr_events + 32'd1;
                end
                if (din != expected_din) begin
                    mbc_wrong_events <= mbc_wrong_events + 32'd1;
                    mbc_stale_hit    <= 1'b1;
                end
                if (GUARDED != 0)
                    wr_done <= 1'b1;
                prev_mbc_wr_ok <= 1'b1;
            end else begin
                prev_mbc_wr_ok <= 1'b0;
            end

            // Save-RAM write-through FSM (models H_IDLE -> H_WAIT_WR -> H_WR_REL -> H_IDLE)
            if (!busy) begin
                if (ram_wr_req) begin
                    ram_wr_starts <= ram_wr_starts + 32'd1;
                    ram_last_byte <= din;
                    if (din != expected_din)
                        ram_wr_wrong <= ram_wr_wrong + 32'd1;
                    if (wrote_this_pulse)
                        ram_wr_repeats <= ram_wr_repeats + 32'd1;
                    wrote_this_pulse <= 1'b1;
                    busy             <= 1'b1;
                    lat_cnt          <= WR_LAT_HCLKS[5:0];
                    if (GUARDED != 0)
                        wr_done <= 1'b1;
                end
            end else begin
                if (lat_cnt == 6'd0)
                    busy <= 1'b0;
                else
                    lat_cnt <= lat_cnt - 6'd1;
            end
        end
    end
endmodule
`default_nettype wire
