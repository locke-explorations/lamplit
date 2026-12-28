// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// External .table auto-boot loader (synthesizable Verilog-2001).
// SIMULATED ONLY — NOT YET SYNTHESIZED OR RUN ON A REAL CHROMATIC.
//
// Reads a 144-byte "LTBL" record from PSRAM at 0x3F0000 once on `start`
// (after reset/BIST or JTAG BOOT), verifies:
//   [0..3]    "LTBL" (0x4C, 0x54, 0x42, 0x4C)
//   [4]       0x01 (version)
//   [5]       0x00 (reserved)
//   [6..7]    132 (u16le, table payload length)
//   [8..9]    crc16 (u16le, CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF over bytes 12..143)
//   [10..11]  0x0000 (reserved)
//   [12..143] 132-byte light register table (addresses 0x40..0xC3)
//
// If valid, strobes reg_we for addresses 0x40..0xC3 in ascending order (so ctl
// at 0xC3 is written last), spaced by GAP_CYCLES so light_pixel's 1-deep
// material write buffer never drops a byte.
// If absent, disabled, or invalid, aborts cleanly without asserting reg_we.
`default_nettype none

module table_autoload #(
  parameter [22:0] TABLE_ADDR = 23'h3F0000,
  parameter [4:0]  GAP_CYCLES = 5'd16
)(
  input  wire        clk,
  input  wire        rst,
  input  wire        start,
  input  wire        enable,

  // Muxed PSRAM read port (shared with light_core port5 while active=1)
  output reg         active,
  output reg         m_req,
  output wire        m_rnw,
  output wire [22:0] m_addr,
  output wire [10:0] m_len,
  input  wire        m_dvalid,
  input  wire [15:0] m_dout,
  input  wire        m_done,

  // Light register write port (addresses 0x40..0xC3)
  output reg         reg_we,
  output reg  [7:0]  reg_a,
  output reg  [7:0]  reg_d,
  output wire        writing,

  // Status
  output reg         done,
  output reg         loaded,
  output reg         err
);

  // CRC-16/CCITT-FALSE byte step (poly 0x1021, init 0xFFFF)
  function [15:0] crc16_byte(input [15:0] crc, input [7:0] d);
    integer b;
    reg [15:0] c;
    begin
      c = crc ^ {d, 8'd0};
      for (b = 0; b < 8; b = b + 1)
        c = c[15] ? ((c << 1) ^ 16'h1021) : (c << 1);
      crc16_byte = c;
    end
  endfunction

  localparam [2:0] S_IDLE   = 3'd0;
  localparam [2:0] S_READ   = 3'd1;
  localparam [2:0] S_CHECK  = 3'd2;
  localparam [2:0] S_WRITE  = 3'd3;
  localparam [2:0] S_FINISH = 3'd4;

  // 66 halfwords = 132 table bytes (stored in 128x16 small RAM)
  reg [15:0] tbl_mem [0:127];
  reg [15:0] tbl_rd;
  reg [2:0]  fsm;
  reg [6:0]  hw_cnt;
  reg        hdr_ok;
  reg        got_all;
  reg [15:0] exp_crc16;
  reg [15:0] crc16;
  reg [7:0]  wr_idx;
  reg [4:0]  gap;

  wire [6:0]  hw_next         = hw_cnt + {6'd0, m_dvalid};
  wire [15:0] crc16_pair_next = crc16_byte(crc16_byte(crc16, m_dout[7:0]), m_dout[15:8]);

  assign m_rnw   = 1'b1;
  assign m_addr  = TABLE_ADDR;
  assign m_len   = 11'd144;
  assign writing = (fsm == S_WRITE) || (fsm == S_FINISH);

  always @(posedge clk) begin
    m_req  <= 1'b0;
    reg_we <= 1'b0;

    if (rst) begin
      fsm       <= S_IDLE;
      active    <= 1'b0;
      hw_cnt    <= 7'd0;
      hdr_ok    <= 1'b0;
      got_all   <= 1'b0;
      exp_crc16 <= 16'd0;
      crc16     <= 16'hFFFF;
      wr_idx    <= 8'd0;
      gap       <= 5'd0;
      tbl_rd    <= 16'd0;
      reg_a     <= 8'd0;
      reg_d     <= 8'd0;
      done      <= 1'b0;
      loaded    <= 1'b0;
      err       <= 1'b0;
    end else begin
      case (fsm)
        S_IDLE: begin
          active <= 1'b0;
          if (start) begin
            done   <= 1'b0;
            loaded <= 1'b0;
            err    <= 1'b0;
            if (!enable) begin
              done <= 1'b1;
            end else begin
              active    <= 1'b1;
              m_req     <= 1'b1;
              hw_cnt    <= 7'd0;
              hdr_ok    <= 1'b1;
              got_all   <= 1'b0;
              exp_crc16 <= 16'd0;
              crc16     <= 16'hFFFF;
              fsm       <= S_READ;
            end
          end
        end

        S_READ: begin
          if (m_dvalid) begin
            hw_cnt <= hw_cnt + 7'd1;
            case (hw_cnt)
              7'd0: if (m_dout != 16'h544C) hdr_ok <= 1'b0; // "LT"
              7'd1: if (m_dout != 16'h4C42) hdr_ok <= 1'b0; // "BL"
              7'd2: if (m_dout != 16'h0001) hdr_ok <= 1'b0; // version=1, reserved=0
              7'd3: if (m_dout != 16'h0084) hdr_ok <= 1'b0; // len=132 (u16le)
              7'd4: exp_crc16 <= m_dout;
              7'd5: if (m_dout != 16'h0000) hdr_ok <= 1'b0; // reserved=0
              default: begin
                if (hw_cnt < 7'd72) begin
                  tbl_mem[hw_cnt - 7'd6] <= m_dout;
                  crc16 <= crc16_pair_next;
                end
              end
            endcase
          end
          if (m_done) begin
            got_all <= (hw_next == 7'd72);
            active  <= 1'b0;
            fsm     <= S_CHECK;
          end
        end

        S_CHECK: begin
          if (hdr_ok && got_all && (crc16 == exp_crc16)) begin
            wr_idx <= 8'd0;
            gap    <= 5'd1; // pre-read tbl_mem[0] before first reg_we
            tbl_rd <= tbl_mem[7'd0];
            fsm    <= S_WRITE;
          end else begin
            err  <= 1'b1;
            done <= 1'b1;
            fsm  <= S_IDLE;
          end
        end

        S_WRITE: begin
          if (gap == 5'd1) begin
            tbl_rd <= tbl_mem[wr_idx[7:1]];
            gap    <= 5'd0;
          end else if (gap == 5'd0) begin
            reg_we <= 1'b1;
            reg_a  <= 8'h40 + wr_idx;
            reg_d  <= wr_idx[0] ? tbl_rd[15:8] : tbl_rd[7:0];
            if (wr_idx == 8'd131) begin
              gap <= GAP_CYCLES;
              fsm <= S_FINISH;
            end else begin
              wr_idx <= wr_idx + 8'd1;
              gap    <= (GAP_CYCLES > 5'd1) ? (GAP_CYCLES - 5'd1) : 5'd1;
            end
          end else begin
            gap <= gap - 5'd1;
          end
        end

        S_FINISH: begin
          if (gap == 5'd0) begin
            loaded <= 1'b1;
            done   <= 1'b1;
            fsm    <= S_IDLE;
          end else begin
            gap <= gap - 5'd1;
          end
        end

        default: fsm <= S_IDLE;
      endcase
    end
  end

endmodule
`default_nettype wire
