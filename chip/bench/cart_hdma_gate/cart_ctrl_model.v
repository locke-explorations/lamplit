// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Digital simulation analysis only — NOT a physical cartridge clearance.
`default_nettype none


// Faithful timing model of upstream ChromatiX 81ce565 cart.v (lines 49-185).
// MODE_TIMING_FIX == 0: exact upstream cart.v counter / CART_WR / CART_RD logic.
// MODE_TIMING_FIX == 1: independent timing hardening — freezes/realigns counter
//                       while cpu_stall is asserted, gates CART_WR <= 0 on
//                       (wr & ~cpu_wr_n) so stale T1 DO can never be pulsed,
//                       and deasserts CART_WR / CART_DATA_DIR cleanly on stall.
module cart_ctrl_model #(
    parameter integer MODE_TIMING_FIX = 0
)(
    input  wire        hclk,
    input  wire        ce,
    input  wire        ce_2x,
    input  wire        gbreset,
    input  wire        cpu_speed,
    input  wire        cpu_halt,
    input  wire        cpu_stop,
    input  wire        DMA_on,
    input  wire        hdma_active,
    input  wire        cpu_stall,
    input  wire        cpu_wr_n,
    input  wire        wr,
    input  wire [15:0] a,
    input  wire [7:0]  CART_DOUT,
    input  wire        nCS,
    input  wire [2:0]  TSTATEo,

    output reg  [15:0] CART_A,
    output reg         CART_CLK,
    output reg         CART_CS,
    output reg         CART_RD,
    output reg         CART_WR,
    output reg  [7:0]  CART_DOUT_r1,
    output reg         CART_DATA_DIR,
    output reg  [3:0]  counter_o
);
    wire auplow  = (counter == 4'd3) & ~cpu_speed;
    wire auphigh = (counter == 4'd1) &  cpu_speed;
    wire aup     = auplow | auphigh;

    reg [3:0] counter;
    reg       p2;
    reg [1:0] phiCnt;

    always @* counter_o = counter;

    // CART_A latch (matches cart.v:58-60; sampled in hclk where a updates).
    always @(posedge hclk) begin
        if (gbreset)
            CART_A <= 16'd0;
        else if (aup | cpu_stop | ~cpu_halt | DMA_on)
            CART_A <= a;
    end

    always @(posedge hclk) begin
        if (gbreset) begin
            CART_RD       <= 1'd1;
            CART_WR       <= 1'd1;
            CART_CS       <= 1'd1;
            CART_DATA_DIR <= 1'd0;
            CART_DOUT_r1  <= 8'd0;
            counter       <= 4'd9;
            CART_CLK      <= 1'd0;
            p2            <= 1'd0;
            phiCnt        <= 2'd0;
        end else begin
            p2           <= ce_2x & ce;
            CART_DOUT_r1 <= CART_DOUT;

            if (MODE_TIMING_FIX != 0 && cpu_stall) begin
                // Independent timing fix: do not let counter drift modulo 16
                // while TSTATEo is frozen in T1/T4 by hdma_cpu_stop.
                // Realign counter into pre-T1 state when stalled in T1, and
                // release write drivers safely.
                if (TSTATEo == 3'd1)
                    counter <= cpu_speed ? 4'd1 : 4'd2;
                else if (TSTATEo == 3'd4)
                    counter <= 4'd0;
                CART_WR       <= 1'd1;
                CART_DATA_DIR <= 1'd0;
                CART_CS       <= 1'd1;
                CART_RD       <= 1'd0;
            end else if (~cpu_speed) begin
                if (~cpu_halt | ((TSTATEo == 3'd4) & p2)) begin
                    counter <= 4'd0;
                    if (MODE_TIMING_FIX != 0) begin
                        CART_WR       <= 1'd1;
                        CART_DATA_DIR <= 1'd0;
                    end
                end else begin
                    counter <= counter + 4'd1;
                end

                case (counter)
                    4'd0: begin
                        if (cpu_halt)
                            CART_CLK <= 1'd1;
                        CART_RD <= 1'd0;
                        CART_CS <= 1'd1;
                    end
                    4'd3: begin
                        if (wr)
                            CART_RD <= 1'd1;
                    end
                    4'd4: begin
                        CART_CS <= nCS;
                    end
                    4'd7: begin
                        if (MODE_TIMING_FIX != 0) begin
                            if (wr && ~cpu_wr_n)
                                CART_DATA_DIR <= 1'd1;
                        end else if (wr) begin
                            CART_DATA_DIR <= 1'd1;
                        end
                    end
                    4'd8: begin
                        CART_CLK <= 1'd0;
                        if (MODE_TIMING_FIX != 0) begin
                            if (wr && ~cpu_wr_n)
                                CART_WR <= 1'd0;
                        end else if (wr) begin
                            CART_WR <= 1'd0;
                        end
                    end
                    4'd14: begin
                        CART_WR       <= 1'd1;
                        CART_DATA_DIR <= 1'd0;
                    end
                    default: ;
                endcase
            end else begin
                if (~cpu_halt | cpu_stop | ((TSTATEo == 3'd4) & ~ce_2x)) begin
                    counter <= 4'd0;
                    if (MODE_TIMING_FIX != 0) begin
                        CART_WR       <= 1'd1;
                        CART_DATA_DIR <= 1'd0;
                    end
                end else begin
                    counter <= counter + 4'd1;
                end

                phiCnt <= phiCnt + 2'd1;

                case (counter)
                    4'd0: begin
                        if (cpu_halt & ~cpu_stop) begin
                            if (~hdma_active) begin
                                CART_CLK <= 1'd1;
                                phiCnt   <= 2'd0;
                            end else if (phiCnt == 2'd3) begin
                                CART_CLK <= ~CART_CLK;
                            end
                        end
                        CART_RD <= 1'd0;
                        CART_CS <= 1'd1;
                    end
                    4'd1: begin
                        CART_CS <= nCS;
                        if (wr)
                            CART_RD <= 1'd1;
                    end
                    4'd3: begin
                        if (MODE_TIMING_FIX != 0) begin
                            if (wr && ~cpu_wr_n)
                                CART_DATA_DIR <= 1'd1;
                        end else if (wr) begin
                            CART_DATA_DIR <= 1'd1;
                        end
                    end
                    4'd4: begin
                        CART_CLK <= 1'd0;
                        if (MODE_TIMING_FIX != 0) begin
                            if (wr && ~cpu_wr_n)
                                CART_WR <= 1'd0;
                        end else if (wr) begin
                            CART_WR <= 1'd0;
                        end
                    end
                    4'd7: begin
                        CART_WR       <= 1'd1;
                        CART_DATA_DIR <= 1'd0;
                    end
                    default: ;
                endcase
            end
        end
    end
endmodule
`default_nettype wire
