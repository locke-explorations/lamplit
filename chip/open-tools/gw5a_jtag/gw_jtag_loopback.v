// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Minimal synthesizable GW_JTAG USER1 (0x42) / USER2 (0x43) loopback design
// for GW5A-EV25UG256CC1/I0 (GW5A-25A, UBGA256C).
//
// Drives ZERO external I/O pins so it is safe to load into volatile SRAM on a
// Chromatic board with an empty cartridge slot. Power-cycling reverts cleanly.
//
// Protocol:
//   USER1 (IR = 8'h42, 32-bit DR, LSB first):
//     - First scan after Test-Logic-Reset shifts out 32'h4C54_4A31 ("LTJ1").
//     - Each scan captures incoming 32 bits from tdi_o; the next USER1 scan
//       shifts out (captured ^ 32'hA5A5_5A5A), proving bidirectional USER1.
//   USER2 (IR = 8'h43, 32-bit DR, LSB first):
//     - Shifts out {16'h4C54, er1_update_cnt} ("LT" + completed USER1 updates).
//
// Build modes:
//   - Gowin EDA / synthesis: leave USE_SIM_STUB undefined. The GW_JTAG
//     primitive's *_pad_* ports are left unconnected for implicit hookup.
//   - Verilator simulation: define USE_SIM_STUB to expose sim_* JTAG pins
//     connected to a behavioral IEEE 1149.1 GW_JTAG TAP model below.

`default_nettype none

module gw_jtag_loopback (
`ifdef USE_SIM_STUB
    input  wire sim_tck_i,
    input  wire sim_tms_i,
    input  wire sim_tdi_i,
    output wire sim_tdo_o
`endif
);
    localparam [31:0] MAGIC_ID   = 32'h4C54_4A31; // "LTJ1"
    localparam [31:0] ECHO_XOR   = 32'hA5A5_5A5A;
    localparam [15:0] STATUS_TAG = 16'h4C54;      // "LT"

    wire tck_o;
    wire tdi_o;
    wire test_logic_reset_o;
    wire run_test_idle_er1_o;
    wire run_test_idle_er2_o;
    wire shift_dr_capture_dr_o;
    wire pause_dr_o;
    wire update_dr_o;
    wire enable_er1_o;
    wire enable_er2_o;
    wire tdo_er1_i;
    wire tdo_er2_i;

    // Keep unused status outputs observed without driving any external pin.
    (* keep = "true" *) wire unused_status = run_test_idle_er2_o ^ pause_dr_o;

    // Canonical Gowin GW_JTAG black-box port list (UG289 / GAO wrapper).
    // Verify on GW5A-25A in Gowin EDA: if your EDA version uses a wrapper
    // name or exposes internal pad ports differently, adjust only this
    // instantiation and keep the fabric loopback logic identical.
    GW_JTAG u_gw_jtag (
`ifdef USE_SIM_STUB
        .tck_pad_i             (sim_tck_i),
        .tms_pad_i             (sim_tms_i),
        .tdi_pad_i             (sim_tdi_i),
        .tdo_pad_o             (sim_tdo_o),
`else
        .tck_pad_i             (),
        .tms_pad_i             (),
        .tdi_pad_i             (),
        .tdo_pad_o             (),
`endif
        .tck_o                 (tck_o),
        .tdi_o                 (tdi_o),
        .test_logic_reset_o    (test_logic_reset_o),
        .run_test_idle_er1_o   (run_test_idle_er1_o),
        .run_test_idle_er2_o   (run_test_idle_er2_o),
        .shift_dr_capture_dr_o (shift_dr_capture_dr_o),
        .pause_dr_o            (pause_dr_o),
        .update_dr_o           (update_dr_o),
        .enable_er1_o          (enable_er1_o),
        .enable_er2_o          (enable_er2_o),
        .tdo_er1_i             (tdo_er1_i),
        .tdo_er2_i             (tdo_er2_i)
    );

    // ------------------------------------------------------------------
    // USER1 (IR = 0x42): 32-bit bidirectional magic/echo shift register
    // ------------------------------------------------------------------
    reg [31:0] er1_sr;
    reg [31:0] er1_captured;
    reg        er1_has_data;
    reg        er1_shifting;
    reg [15:0] er1_update_cnt;
    reg        tdo_er1_q;

    always @(posedge tck_o or posedge test_logic_reset_o) begin
        if (test_logic_reset_o) begin
            er1_sr         <= MAGIC_ID;
            er1_captured   <= 32'd0;
            er1_has_data   <= 1'b0;
            er1_shifting   <= 1'b0;
            er1_update_cnt <= 16'd0;
        end else if (!enable_er1_o) begin
            er1_shifting <= 1'b0;
        end else if (update_dr_o) begin
            if (er1_shifting) begin
                er1_captured   <= er1_sr;
                er1_has_data   <= 1'b1;
                er1_update_cnt <= er1_update_cnt + 16'd1;
            end
            er1_shifting <= 1'b0;
        end else if (run_test_idle_er1_o) begin
            er1_shifting <= 1'b0;
        end else if (shift_dr_capture_dr_o) begin
            if (!er1_shifting) begin
                // Capture-DR: first clock with shift_dr_capture_dr_o high.
                er1_sr       <= er1_has_data ? (er1_captured ^ ECHO_XOR) : MAGIC_ID;
                er1_shifting <= 1'b1;
            end else begin
                // Shift-DR: shift out LSB first, sample incoming bit at MSB.
                er1_sr <= {tdi_o, er1_sr[31:1]};
            end
        end
    end

    // IEEE 1149.1 drives TDO on the falling edge of TCK.
    always @(negedge tck_o or posedge test_logic_reset_o) begin
        if (test_logic_reset_o) begin
            tdo_er1_q <= 1'b0;
        end else if (enable_er1_o) begin
            tdo_er1_q <= er1_sr[0];
        end else begin
            tdo_er1_q <= 1'b0;
        end
    end

    assign tdo_er1_i = tdo_er1_q;

    // ------------------------------------------------------------------
    // USER2 (IR = 0x43): 32-bit status counter readback
    // ------------------------------------------------------------------
    reg [31:0] er2_sr;
    reg        er2_shifting;
    reg        tdo_er2_q;

    always @(posedge tck_o or posedge test_logic_reset_o) begin
        if (test_logic_reset_o) begin
            er2_sr       <= {STATUS_TAG, 16'd0};
            er2_shifting <= 1'b0;
        end else if (!enable_er2_o) begin
            er2_shifting <= 1'b0;
        end else if (update_dr_o || run_test_idle_er2_o) begin
            er2_shifting <= 1'b0;
        end else if (shift_dr_capture_dr_o) begin
            if (!er2_shifting) begin
                // Capture-DR: latch {"LT", er1_update_cnt}.
                er2_sr       <= {STATUS_TAG, er1_update_cnt};
                er2_shifting <= 1'b1;
            end else begin
                er2_sr <= {tdi_o, er2_sr[31:1]};
            end
        end
    end

    always @(negedge tck_o or posedge test_logic_reset_o) begin
        if (test_logic_reset_o) begin
            tdo_er2_q <= 1'b0;
        end else if (enable_er2_o) begin
            tdo_er2_q <= er2_sr[0];
        end else begin
            tdo_er2_q <= 1'b0;
        end
    end

    assign tdo_er2_i = tdo_er2_q;

endmodule

`ifdef USE_SIM_STUB
// Behavioral IEEE 1149.1 GW_JTAG model for Verilator simulation only.
// Implements an 8-bit IR with USER1 = 8'h42, USER2 = 8'h43, and BYPASS.
/* verilator lint_off DECLFILENAME */
module GW_JTAG (
    input  wire tck_pad_i,
    input  wire tms_pad_i,
    input  wire tdi_pad_i,
    output wire tdo_pad_o,
    output wire tck_o,
    output wire tdi_o,
    output wire test_logic_reset_o,
    output wire run_test_idle_er1_o,
    output wire run_test_idle_er2_o,
    output wire shift_dr_capture_dr_o,
    output wire pause_dr_o,
    output wire update_dr_o,
    output wire enable_er1_o,
    output wire enable_er2_o,
    input  wire tdo_er1_i,
    input  wire tdo_er2_i
);
    localparam [7:0] IR_USER1  = 8'h42;
    localparam [7:0] IR_USER2  = 8'h43;
    localparam [7:0] IR_BYPASS = 8'hFF;

    localparam [3:0]
        ST_TLR        = 4'd0,
        ST_RTI        = 4'd1,
        ST_SEL_DR     = 4'd2,
        ST_CAP_DR     = 4'd3,
        ST_SHIFT_DR   = 4'd4,
        ST_EXIT1_DR   = 4'd5,
        ST_PAUSE_DR   = 4'd6,
        ST_EXIT2_DR   = 4'd7,
        ST_UPDATE_DR  = 4'd8,
        ST_SEL_IR     = 4'd9,
        ST_CAP_IR     = 4'd10,
        ST_SHIFT_IR   = 4'd11,
        ST_EXIT1_IR   = 4'd12,
        ST_PAUSE_IR   = 4'd13,
        ST_EXIT2_IR   = 4'd14,
        ST_UPDATE_IR  = 4'd15;

    reg [3:0] state = ST_TLR;
    reg [7:0] ir_sr = 8'h00;
    reg [7:0] ir    = IR_BYPASS;
    reg       bypass_reg = 1'b0;
    reg       ir_tdo_q   = 1'b0;
    reg       byp_tdo_q  = 1'b0;

    always @(posedge tck_pad_i) begin
        case (state)
            ST_TLR:       state <= tms_pad_i ? ST_TLR       : ST_RTI;
            ST_RTI:       state <= tms_pad_i ? ST_SEL_DR    : ST_RTI;
            ST_SEL_DR:    state <= tms_pad_i ? ST_SEL_IR    : ST_CAP_DR;
            ST_CAP_DR:    state <= tms_pad_i ? ST_EXIT1_DR  : ST_SHIFT_DR;
            ST_SHIFT_DR:  state <= tms_pad_i ? ST_EXIT1_DR  : ST_SHIFT_DR;
            ST_EXIT1_DR:  state <= tms_pad_i ? ST_UPDATE_DR : ST_PAUSE_DR;
            ST_PAUSE_DR:  state <= tms_pad_i ? ST_EXIT2_DR  : ST_PAUSE_DR;
            ST_EXIT2_DR:  state <= tms_pad_i ? ST_UPDATE_DR : ST_SHIFT_DR;
            ST_UPDATE_DR: state <= tms_pad_i ? ST_SEL_DR    : ST_RTI;
            ST_SEL_IR:    state <= tms_pad_i ? ST_TLR       : ST_CAP_IR;
            ST_CAP_IR:    state <= tms_pad_i ? ST_EXIT1_IR  : ST_SHIFT_IR;
            ST_SHIFT_IR:  state <= tms_pad_i ? ST_EXIT1_IR  : ST_SHIFT_IR;
            ST_EXIT1_IR:  state <= tms_pad_i ? ST_UPDATE_IR : ST_PAUSE_IR;
            ST_PAUSE_IR:  state <= tms_pad_i ? ST_EXIT2_IR  : ST_PAUSE_IR;
            ST_EXIT2_IR:  state <= tms_pad_i ? ST_UPDATE_IR : ST_SHIFT_IR;
            ST_UPDATE_IR: state <= tms_pad_i ? ST_SEL_DR    : ST_RTI;
        endcase

        if (state == ST_TLR) begin
            ir         <= IR_BYPASS;
            bypass_reg <= 1'b0;
        end else begin
            if (state == ST_CAP_IR)   ir_sr <= 8'h01;
            if (state == ST_SHIFT_IR) ir_sr <= {tdi_pad_i, ir_sr[7:1]};
            if (state == ST_UPDATE_IR) ir <= ir_sr;
            if (state == ST_CAP_DR && ir != IR_USER1 && ir != IR_USER2) bypass_reg <= 1'b0;
            if (state == ST_SHIFT_DR && ir != IR_USER1 && ir != IR_USER2) bypass_reg <= tdi_pad_i;
        end
    end

    always @(negedge tck_pad_i) begin
        ir_tdo_q  <= ir_sr[0];
        byp_tdo_q <= bypass_reg;
    end

    wire is_ir = (state == ST_SHIFT_IR);
    assign tck_o                 = tck_pad_i;
    assign tdi_o                 = tdi_pad_i;
    assign test_logic_reset_o    = (state == ST_TLR);
    assign enable_er1_o          = (ir == IR_USER1);
    assign enable_er2_o          = (ir == IR_USER2);
    assign run_test_idle_er1_o   = (state == ST_RTI) && enable_er1_o;
    assign run_test_idle_er2_o   = (state == ST_RTI) && enable_er2_o;
    assign shift_dr_capture_dr_o = (state == ST_CAP_DR) || (state == ST_SHIFT_DR);
    assign pause_dr_o            = (state == ST_PAUSE_DR);
    assign update_dr_o           = (state == ST_UPDATE_DR);

    assign tdo_pad_o = is_ir        ? ir_tdo_q  :
                       enable_er1_o ? tdo_er1_i :
                       enable_er2_o ? tdo_er2_i :
                                      byp_tdo_q;
endmodule
/* verilator lint_on DECLFILENAME */
`endif

`default_nettype wire
