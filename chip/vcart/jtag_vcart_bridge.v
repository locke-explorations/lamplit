// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// GW_JTAG USER1/USER2 -> PSRAM virtual-cartridge bridge (synthesizable Verilog-2001).
// SIMULATED ONLY — NOT YET SYNTHESIZED OR RUN ON A REAL CHROMATIC.
//
// Wire protocol (matches chromatic/gwu2x.js bit for bit):
//   USER1 (0x42), shifted LSB-first per byte:
//     [0..1]       magic "LT" (0x4C, 0x54)
//     [2]          cmd: HOLD_RESET=0x01, ROM_BEGIN=0x02, ROM_CHUNK=0x03,
//                       ROM_END=0x04, TABLE_WRITE=0x05, BOOT=0x06
//     [3]          flags (0x00)
//     [4..5]       seq (u16le)
//     [6..7]       len (u16le, <= 1024)
//     [8..8+len-1] payload
//     [8+len..+3]  crc32 (u32le, IEEE 802.3 poly 0xEDB88320 over bytes 0..8+len-1)
//
//   USER2 (0x43), 32-bit status word captured on capture_u2, shifted LSB-first on tdo_u2:
//     [7:0]   status: IDLE=0x00, OK=0x01, BAD_MAGIC=0xE1, BAD_CRC=0xE2,
//                     BAD_SEQ=0xE3, BAD_LEN_OR_ADDR=0xE4, BAD_STATE=0xE5, UNKNOWN_CMD=0xE6
//     [23:8]  lastSeq (u16le, last accepted frame sequence number)
//     [31:24] flags: bit0=RESET_HELD, bit1=ROM_VALID, bit2=TABLE_VALID, bit3=BOOTED
//
//   TABLE_WRITE writes a 144-byte "LTBL" record to PSRAM at 0x3F0000:
//     [0..3]   "LTBL" (0x4C, 0x54, 0x42, 0x4C)
//     [4]      0x01 (version)
//     [5]      0x00 (reserved)
//     [6..7]   132 (u16le, table payload length)
//     [8..9]   crc16 (u16le, CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF over bytes 12..143)
//     [10..11] 0x0000 (reserved)
//     [12..143] 132-byte light register table (addresses 0x40..0xC3)
//
//   ROM writes are strictly clamped in hardware to [0x400000, 0x780000).
//   Every frame is fully buffered (1024-byte dual-byte RAM) and validated
//   (magic, length, CRC-32, flags, seq, state, address/size) before any PSRAM write.
//
// Clock domain crossing:
//   tck -> xclk: 2-FF toggle handshake per byte (rx_tog_tck) and per Update-DR
//                (upd_tog_tck), with rx_byte_tck/upd_partial_tck held stable until next edge.
//   xclk -> tck: 2-FF toggle handshake (st_tog_x) latching the 32-bit status snapshot
//                into status_tck whenever status changes.
`default_nettype none

module jtag_vcart_bridge (
  // JTAG USER1 / USER2 domain (tck, ~6 MHz, async to xclk)
  input  wire        tck,
  input  wire        trst_n,
  input  wire        tdi,
  input  wire        shift_u1,
  input  wire        update_u1,
  input  wire        capture_u2,
  input  wire        shift_u2,
  output wire        tdo_u2,

  // System / memory clock domain (xclk, ~67.1 MHz)
  input  wire        clk,
  input  wire        rst,

  // Control / status outputs (xclk domain)
  output reg         vcart_hold,
  output reg         vcart_en,
  output reg         use_table,
  output reg         rom_valid,
  output reg         table_valid,
  output reg         booted,
  output reg         boot_pulse,

  // PSRAM master port (MultiPortRAMCtrl-compatible handshake, xclk domain)
  output reg         m_req,
  output wire        m_rnw,
  output reg  [22:0] m_addr,
  output reg  [10:0] m_len,
  output wire [15:0] m_din,
  input  wire        m_wnext,
  input  wire        m_done
);

  // Commands
  localparam [7:0] CMD_HOLD_RESET  = 8'h01;
  localparam [7:0] CMD_ROM_BEGIN   = 8'h02;
  localparam [7:0] CMD_ROM_CHUNK   = 8'h03;
  localparam [7:0] CMD_ROM_END     = 8'h04;
  localparam [7:0] CMD_TABLE_WRITE = 8'h05;
  localparam [7:0] CMD_BOOT        = 8'h06;

  // Status codes
  localparam [7:0] ST_IDLE            = 8'h00;
  localparam [7:0] ST_OK              = 8'h01;
  localparam [7:0] ST_BAD_MAGIC       = 8'hE1;
  localparam [7:0] ST_BAD_CRC         = 8'hE2;
  localparam [7:0] ST_BAD_SEQ         = 8'hE3;
  localparam [7:0] ST_BAD_LEN_OR_ADDR = 8'hE4;
  localparam [7:0] ST_BAD_STATE       = 8'hE5;
  localparam [7:0] ST_UNKNOWN_CMD     = 8'hE6;

  // PSRAM layout constants
  localparam [23:0] ROM_BASE_ADDR   = 24'h400000;
  localparam [23:0] ROM_END_LIMIT   = 24'h780000;
  localparam [22:0] TABLE_SLOT_ADDR = 23'h3F0000;
  localparam [31:0] ROM_LEN_MIN     = 32'h00008000;
  localparam [31:0] ROM_LEN_MAX     = 32'h00380000;

  // IEEE 802.3 CRC-32 byte step (reflected poly 0xEDB88320)
  function [31:0] crc32_byte(input [31:0] crc, input [7:0] d);
    integer b;
    reg [31:0] c;
    begin
      c = crc ^ {24'd0, d};
      for (b = 0; b < 8; b = b + 1)
        c = c[0] ? ((c >> 1) ^ 32'hEDB88320) : (c >> 1);
      crc32_byte = c;
    end
  endfunction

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

  // =========================================================================
  // tck domain: LSB-first USER1 byte assembler and USER2 status shifter
  // =========================================================================
  reg [2:0]  rx_bit_cnt;
  reg [6:0]  rx_sh;
  reg [7:0]  rx_byte_tck;
  reg        rx_tog_tck;
  reg        upd_tog_tck;
  reg        upd_partial_tck;

  reg [2:0]  st_sync_tck;
  reg [31:0] status_tck;
  reg [31:0] u2_sh;

  // Synchronized status snapshot registers (updated in xclk domain)
  reg [31:0] status_word_x;
  reg        st_tog_x;

  always @(posedge tck or negedge trst_n) begin
    if (!trst_n) begin
      rx_bit_cnt      <= 3'd0;
      rx_sh           <= 7'd0;
      rx_byte_tck     <= 8'd0;
      rx_tog_tck      <= 1'b0;
      upd_tog_tck     <= 1'b0;
      upd_partial_tck <= 1'b0;
      st_sync_tck     <= 3'd0;
      status_tck      <= 32'd0;
      u2_sh           <= 32'd0;
    end else begin
      // USER1 receive (LSB-first per byte)
      if (shift_u1) begin
        rx_sh <= {tdi, rx_sh[6:1]};
        if (rx_bit_cnt == 3'd7) begin
          rx_byte_tck <= {tdi, rx_sh};
          rx_tog_tck  <= ~rx_tog_tck;
          rx_bit_cnt  <= 3'd0;
        end else begin
          rx_bit_cnt <= rx_bit_cnt + 3'd1;
        end
      end

      if (update_u1) begin
        upd_partial_tck <= (rx_bit_cnt != 3'd0);
        upd_tog_tck     <= ~upd_tog_tck;
        rx_bit_cnt      <= 3'd0;
      end

      // xclk -> tck status snapshot CDC
      st_sync_tck <= {st_sync_tck[1:0], st_tog_x};
      if (st_sync_tck[2] ^ st_sync_tck[1])
        status_tck <= status_word_x;

      // USER2 status shift (LSB-first)
      if (capture_u2)
        u2_sh <= status_tck;
      else if (shift_u2)
        u2_sh <= {1'b0, u2_sh[31:1]};
    end
  end

  assign tdo_u2 = u2_sh[0];

  // =========================================================================
  // xclk domain: toggle synchronizers
  // =========================================================================
  reg [2:0] rx_sync_x;
  reg [2:0] upd_sync_x;
  reg [7:0] rx_byte_x;
  reg       rx_pulse_raw_d;
  reg       upd_do_r;
  reg       upd_partial_do;
  reg       upd_wait;

  wire rx_pulse_raw  = rx_sync_x[2] ^ rx_sync_x[1];
  wire upd_pulse_raw = upd_sync_x[2] ^ upd_sync_x[1];
  wire rx_do         = rx_pulse_raw_d;
  wire upd_do        = upd_do_r;

  always @(posedge clk) begin
    if (rst) begin
      rx_sync_x      <= 3'd0;
      upd_sync_x     <= 3'd0;
      rx_byte_x      <= 8'd0;
      rx_pulse_raw_d <= 1'b0;
      upd_do_r       <= 1'b0;
      upd_partial_do <= 1'b0;
      upd_wait       <= 1'b0;
    end else begin
      rx_sync_x      <= {rx_sync_x[1:0], rx_tog_tck};
      upd_sync_x     <= {upd_sync_x[1:0], upd_tog_tck};
      rx_pulse_raw_d <= rx_pulse_raw;
      upd_do_r       <= 1'b0;

      if (rx_pulse_raw)
        rx_byte_x <= rx_byte_tck;

      if (upd_pulse_raw) begin
        upd_partial_do <= upd_partial_tck;
        if (rx_pulse_raw)
          upd_wait <= 1'b1;
        else
          upd_do_r <= 1'b1;
      end else if (upd_wait && !rx_pulse_raw) begin
        upd_wait <= 1'b0;
        upd_do_r <= 1'b1;
      end
    end
  end

  // =========================================================================
  // xclk domain: 1024-byte payload buffer (512 x {hi, lo}, 16-bit write read)
  // =========================================================================
  (* ram_style = "block" *) reg [7:0] rx_lo [0:511];
  (* ram_style = "block" *) reg [7:0] rx_hi [0:511];
  reg [7:0] rx_lo_q;
  reg [7:0] rx_hi_q;

  reg        buf_we_lo;
  reg        buf_we_hi;
  reg [8:0]  buf_wa;
  reg [7:0]  buf_wd;
  reg [8:0]  buf_ra;

  always @(posedge clk) begin
    if (buf_we_lo) rx_lo[buf_wa] <= buf_wd;
    if (buf_we_hi) rx_hi[buf_wa] <= buf_wd;
    rx_lo_q <= rx_lo[buf_ra];
    rx_hi_q <= rx_hi[buf_ra];
  end

  // =========================================================================
  // xclk domain: frame receiver, validator, and PSRAM writer FSM
  // =========================================================================
  localparam [2:0] S_RX      = 3'd0;
  localparam [2:0] S_VALID   = 3'd1;
  localparam [2:0] S_WR_PRE  = 3'd2;
  localparam [2:0] S_WR_REQ  = 3'd3;
  localparam [2:0] S_WR_RUN  = 3'd4;

  reg [2:0]  fsm;
  reg        wr_is_table;
  reg [8:0]  wr_idx;
  reg [22:0] wr_addr_lat;
  reg [10:0] wr_len_lat;

  // Header & frame accumulator
  reg [11:0] rx_cnt;          // bytes received in current frame (capped at 1040)
  reg        rx_overflow;
  reg [7:0]  hdr_m0, hdr_m1;
  reg [7:0]  hdr_cmd, hdr_flags;
  reg [15:0] hdr_seq, hdr_len;
  reg [11:0] pay_idx;
  reg [31:0] pay_crc_acc;
  reg [31:0] frame_crc;       // IEEE CRC-32 over bytes 0..8+len-1
  reg [31:0] rx_crc_field;    // trailing 4 bytes (u32le)
  reg [1:0]  crc_cnt;
  reg        in_crc;
  reg        frame_partial;

  // Captured ROM_BEGIN / ROM_CHUNK / ROM_END / BOOT parameters from payload bytes
  reg [31:0] p_word0;         // offset (ROM_CHUNK) or rom_len (ROM_BEGIN/END)
  reg [31:0] p_word1;         // base (ROM_BEGIN) or expected_crc (ROM_END)
  reg [31:0] p_word2;         // expected_crc (ROM_BEGIN)
  reg [7:0]  p_byte0;         // bootFlags (BOOT)
  reg [15:0] tbl_crc16_tmp;   // CRC-16/CCITT-FALSE over TABLE_WRITE's 132 payload bytes
  reg [15:0] tbl_crc16_lat;

  // Session state
  reg        seq_started;
  reg [15:0] last_seq;
  reg [15:0] exp_seq;
  reg        rom_begun;
  reg [31:0] rom_len;
  reg [31:0] rom_cursor;
  reg [31:0] rom_crc;
  reg [31:0] rom_crc_tmp;
  reg [31:0] rom_exp_crc;

  // Pending post-write commits
  reg [15:0] pend_seq;
  reg [31:0] pend_rom_cursor;
  reg [31:0] pend_rom_crc;
  reg [7:0]  last_status;

  // Helpers for validation
  wire [10:0] chunk_n       = hdr_len[10:0] - 11'd4;
  wire [23:0] chunk_addr24  = ROM_BASE_ADDR + {1'b0, p_word0[22:0]};
  wire [23:0] chunk_end24   = chunk_addr24 + {13'd0, chunk_n};
  wire [32:0] chunk_end_rom = {1'b0, rom_cursor} + {22'd0, chunk_n};
  wire [31:0] frame_crc_fin = ~frame_crc;

  // Combinational write port controls for payload buffer
  always @* begin
    buf_we_lo = 1'b0;
    buf_we_hi = 1'b0;
    buf_wa    = pay_idx[9:1];
    buf_wd    = rx_byte_x;
    if (fsm == S_RX && rx_do && rx_cnt >= 12'd8 && !in_crc && pay_idx < {1'b0, hdr_len[10:0]} && pay_idx < 12'd1024) begin
      if (!pay_idx[0]) buf_we_lo = 1'b1;
      else             buf_we_hi = 1'b1;
    end
  end

  // Combinational CRC step wires (avoids calling blocking-loop functions inside always @(posedge clk))
  wire [31:0] frame_crc_next = crc32_byte(frame_crc, rx_byte_x);
  wire [31:0] pay_crc_next   = crc32_byte(pay_crc_acc, rx_byte_x);
  wire [15:0] tbl_crc16_next = crc16_byte(tbl_crc16_tmp, rx_byte_x);

  // Combinational read address for payload buffer (pre-fetches next halfword on m_wnext)
  wire [8:0] wr_next_idx = (fsm == S_WR_RUN && m_wnext) ? (wr_idx + 9'd1) : wr_idx;
  always @* begin
    if (wr_is_table)
      buf_ra = (wr_next_idx >= 9'd6) ? (wr_next_idx - 9'd6) : 9'd0;
    else
      buf_ra = wr_next_idx + 9'd2; // skip 4-byte offset at payload[0..3]
  end

  // Output word mux for PSRAM writes
  reg [15:0] tbl_hdr_word;
  always @* begin
    case (wr_idx)
      9'd0:    tbl_hdr_word = 16'h544C; // "LT"
      9'd1:    tbl_hdr_word = 16'h4C42; // "BL"
      9'd2:    tbl_hdr_word = 16'h0001; // version=1, reserved=0
      9'd3:    tbl_hdr_word = 16'h0084; // length=132 (u16le)
      9'd4:    tbl_hdr_word = tbl_crc16_lat;
      default: tbl_hdr_word = 16'h0000; // reserved=0
    endcase
  end

  assign m_rnw = 1'b0;
  assign m_din = (wr_is_table && wr_idx < 9'd6) ? tbl_hdr_word : {rx_hi_q, rx_lo_q};

  // Next flags byte helper
  wire [7:0] cur_flags = {4'd0, booted, table_valid, rom_valid, vcart_hold};

  // Task-like inline status update via local signals inside always block
  reg        do_status;
  reg [7:0]  next_status;
  reg [15:0] next_last_seq;
  reg [7:0]  next_flags;

  always @(posedge clk) begin
    boot_pulse <= 1'b0;
    m_req      <= 1'b0;
    do_status  <= 1'b0;

    if (rst) begin
      fsm             <= S_RX;
      vcart_hold      <= 1'b0;
      vcart_en        <= 1'b0;
      use_table       <= 1'b0;
      rom_valid       <= 1'b0;
      table_valid     <= 1'b0;
      booted          <= 1'b0;
      wr_is_table     <= 1'b0;
      wr_idx          <= 9'd0;
      wr_addr_lat     <= 23'd0;
      wr_len_lat      <= 11'd0;
      m_addr          <= 23'd0;
      m_len           <= 11'd0;
      rx_cnt          <= 12'd0;
      rx_overflow     <= 1'b0;
      hdr_m0          <= 8'd0;
      hdr_m1          <= 8'd0;
      hdr_cmd         <= 8'd0;
      hdr_flags       <= 8'd0;
      hdr_seq         <= 16'd0;
      hdr_len         <= 16'd0;
      pay_idx         <= 12'd0;
      pay_crc_acc     <= 32'hFFFFFFFF;
      frame_crc       <= 32'hFFFFFFFF;
      rx_crc_field    <= 32'd0;
      crc_cnt         <= 2'd0;
      in_crc          <= 1'b0;
      frame_partial   <= 1'b0;
      p_word0         <= 32'd0;
      p_word1         <= 32'd0;
      p_word2         <= 32'd0;
      p_byte0         <= 8'd0;
      tbl_crc16_tmp   <= 16'hFFFF;
      tbl_crc16_lat   <= 16'hFFFF;
      seq_started     <= 1'b0;
      last_seq        <= 16'd0;
      exp_seq         <= 16'd0;
      rom_begun       <= 1'b0;
      rom_len         <= 32'd0;
      rom_cursor      <= 32'd0;
      rom_crc         <= 32'hFFFFFFFF;
      rom_crc_tmp     <= 32'hFFFFFFFF;
      rom_exp_crc     <= 32'd0;
      pend_seq        <= 16'd0;
      pend_rom_cursor <= 32'd0;
      pend_rom_crc    <= 32'hFFFFFFFF;
      last_status     <= ST_IDLE;
      status_word_x   <= 32'd0;
      st_tog_x        <= 1'b0;
    end else begin
      if (do_status) begin
        last_status   <= next_status;
        status_word_x <= {next_flags, next_last_seq, next_status};
        st_tog_x      <= ~st_tog_x;
      end

      case (fsm)
        // -------------------------------------------------------------------
        // Receive one complete USER1 frame into rx_lo/rx_hi while updating CRCs
        // -------------------------------------------------------------------
        S_RX: begin
          if (rx_do) begin
            if (rx_cnt < 12'd1040)
              rx_cnt <= rx_cnt + 12'd1;
            else
              rx_overflow <= 1'b1;

            if (rx_cnt < 12'd8) begin
              frame_crc <= frame_crc_next;
              case (rx_cnt[2:0])
                3'd0: hdr_m0         <= rx_byte_x;
                3'd1: hdr_m1         <= rx_byte_x;
                3'd2: hdr_cmd        <= rx_byte_x;
                3'd3: hdr_flags      <= rx_byte_x;
                3'd4: hdr_seq[7:0]   <= rx_byte_x;
                3'd5: hdr_seq[15:8]  <= rx_byte_x;
                3'd6: hdr_len[7:0]   <= rx_byte_x;
                3'd7: begin
                  hdr_len[15:8] <= rx_byte_x;
                  pay_idx       <= 12'd0;
                  crc_cnt       <= 2'd0;
                  in_crc        <= ({rx_byte_x, hdr_len[7:0]} == 16'd0);
                  pay_crc_acc   <= rom_crc;
                  tbl_crc16_tmp <= 16'hFFFF;
                end
              endcase
            end else if (!in_crc && ({4'd0, pay_idx} < hdr_len) && (hdr_len <= 16'd1024)) begin
              frame_crc <= frame_crc_next;
              // Capture fixed-position payload fields
              case (pay_idx)
                12'd0:  begin p_word0[7:0]   <= rx_byte_x; p_byte0 <= rx_byte_x; end
                12'd1:  p_word0[15:8]  <= rx_byte_x;
                12'd2:  p_word0[23:16] <= rx_byte_x;
                12'd3:  p_word0[31:24] <= rx_byte_x;
                12'd4:  p_word1[7:0]   <= rx_byte_x;
                12'd5:  p_word1[15:8]  <= rx_byte_x;
                12'd6:  p_word1[23:16] <= rx_byte_x;
                12'd7:  p_word1[31:24] <= rx_byte_x;
                12'd8:  p_word2[7:0]   <= rx_byte_x;
                12'd9:  p_word2[15:8]  <= rx_byte_x;
                12'd10: p_word2[23:16] <= rx_byte_x;
                12'd11: p_word2[31:24] <= rx_byte_x;
                default: ;
              endcase
              // Speculative running ROM CRC-32 for ROM_CHUNK bytes after 4-byte offset
              if (hdr_cmd == CMD_ROM_CHUNK && pay_idx >= 12'd4)
                pay_crc_acc <= pay_crc_next;
              // Speculative CRC-16/CCITT-FALSE for TABLE_WRITE payload
              if (hdr_cmd == CMD_TABLE_WRITE)
                tbl_crc16_tmp <= tbl_crc16_next;

              if ({4'd0, pay_idx} + 16'd1 == hdr_len)
                in_crc <= 1'b1;
              pay_idx <= pay_idx + 12'd1;
            end else begin
              // Trailing 4-byte CRC-32 (u32le)
              if (crc_cnt < 2'd3) begin
                case (crc_cnt)
                  2'd0: rx_crc_field[7:0]   <= rx_byte_x;
                  2'd1: rx_crc_field[15:8]  <= rx_byte_x;
                  2'd2: rx_crc_field[23:16] <= rx_byte_x;
                  default: ;
                endcase
                crc_cnt <= crc_cnt + 2'd1;
              end else begin
                rx_crc_field[31:24] <= rx_byte_x;
              end
            end
          end

          if (upd_do) begin
            frame_partial <= upd_partial_do;
            rom_crc_tmp   <= pay_crc_acc;
            fsm           <= S_VALID;
          end
        end

        // -------------------------------------------------------------------
        // Validate complete frame before touching PSRAM or session state
        // -------------------------------------------------------------------
        S_VALID: begin
          // Reset frame receiver counters for the next frame
          rx_cnt      <= 12'd0;
          rx_overflow <= 1'b0;
          frame_crc   <= 32'hFFFFFFFF;
          pay_idx     <= 12'd0;
          crc_cnt     <= 2'd0;
          in_crc      <= 1'b0;
          fsm         <= S_RX;

          // Prepare defaults for status update
          do_status     <= 1'b1;
          next_last_seq <= last_seq;
          next_flags    <= cur_flags;

          if (rx_cnt < 12'd2) begin
            next_status <= ST_BAD_LEN_OR_ADDR;
          end else if (hdr_m0 != 8'h4C || hdr_m1 != 8'h54) begin
            next_status <= ST_BAD_MAGIC;
          end else if (rx_cnt < 12'd12 || rx_overflow || frame_partial ||
                       hdr_len > 16'd1024 ||
                       ({4'd0, rx_cnt} != (hdr_len + 16'd12))) begin
            next_status <= ST_BAD_LEN_OR_ADDR;
          end else if (frame_crc_fin != rx_crc_field) begin
            next_status <= ST_BAD_CRC;
          end else if (hdr_flags != 8'h00) begin
            next_status <= ST_BAD_LEN_OR_ADDR;
          end else if (hdr_cmd != CMD_HOLD_RESET && seq_started && (hdr_seq != exp_seq)) begin
            next_status <= ST_BAD_SEQ;
          end else begin
            case (hdr_cmd)
              CMD_HOLD_RESET: begin
                if (hdr_len != 16'd0) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else begin
                  vcart_hold    <= 1'b1;
                  vcart_en      <= 1'b0;
                  use_table     <= 1'b0;
                  rom_valid     <= 1'b0;
                  rom_begun     <= 1'b0;
                  booted        <= 1'b0;
                  rom_len       <= 32'd0;
                  rom_cursor    <= 32'd0;
                  rom_crc       <= 32'hFFFFFFFF;
                  rom_exp_crc   <= 32'd0;
                  seq_started   <= 1'b1;
                  last_seq      <= hdr_seq;
                  exp_seq       <= hdr_seq + 16'd1;
                  next_last_seq <= hdr_seq;
                  next_flags    <= {4'd0, 1'b0, table_valid, 1'b0, 1'b1};
                  next_status   <= ST_OK;
                end
              end

              CMD_ROM_BEGIN: begin
                if (!vcart_hold) begin
                  next_status <= ST_BAD_STATE;
                end else if (hdr_len != 16'd12 ||
                             p_word0 < ROM_LEN_MIN || p_word0 > ROM_LEN_MAX || p_word0[0] ||
                             p_word1 != {8'd0, ROM_BASE_ADDR}) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else begin
                  rom_len       <= p_word0;
                  rom_exp_crc   <= p_word2;
                  rom_cursor    <= 32'd0;
                  rom_crc       <= 32'hFFFFFFFF;
                  rom_begun     <= 1'b1;
                  rom_valid     <= 1'b0;
                  seq_started   <= 1'b1;
                  last_seq      <= hdr_seq;
                  exp_seq       <= hdr_seq + 16'd1;
                  next_last_seq <= hdr_seq;
                  next_flags    <= {4'd0, booted, table_valid, 1'b0, vcart_hold};
                  next_status   <= ST_OK;
                end
              end

              CMD_ROM_CHUNK: begin
                if (!vcart_hold || !rom_begun || rom_valid) begin
                  next_status <= ST_BAD_STATE;
                end else if (hdr_len < 16'd6 || hdr_len[0] ||
                             p_word0 != rom_cursor || p_word0[0] ||
                             p_word0[31:23] != 9'd0 ||
                             chunk_end_rom > {1'b0, rom_len} ||
                             chunk_addr24 < ROM_BASE_ADDR ||
                             chunk_end24 > ROM_END_LIMIT) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else begin
                  // Defer OK status and cursor/CRC commit until PSRAM write completes
                  do_status       <= 1'b0;
                  wr_is_table     <= 1'b0;
                  wr_idx          <= 9'd0;
                  wr_addr_lat     <= chunk_addr24[22:0];
                  wr_len_lat      <= chunk_n;
                  pend_seq        <= hdr_seq;
                  pend_rom_cursor <= rom_cursor + {21'd0, chunk_n};
                  pend_rom_crc    <= rom_crc_tmp;
                  fsm             <= S_WR_PRE;
                end
              end

              CMD_ROM_END: begin
                if (!vcart_hold || !rom_begun) begin
                  next_status <= ST_BAD_STATE;
                end else if (hdr_len != 16'd8 || p_word0 != rom_len || rom_cursor != rom_len) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else if ((~rom_crc) != rom_exp_crc || p_word1 != rom_exp_crc) begin
                  next_status <= ST_BAD_CRC;
                end else begin
                  rom_valid     <= 1'b1;
                  rom_begun     <= 1'b0;
                  seq_started   <= 1'b1;
                  last_seq      <= hdr_seq;
                  exp_seq       <= hdr_seq + 16'd1;
                  next_last_seq <= hdr_seq;
                  next_flags    <= {4'd0, booted, table_valid, 1'b1, vcart_hold};
                  next_status   <= ST_OK;
                end
              end

              CMD_TABLE_WRITE: begin
                if (!vcart_hold) begin
                  next_status <= ST_BAD_STATE;
                end else if (hdr_len != 16'd132) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else begin
                  // Defer OK status and table_valid until PSRAM write completes
                  do_status     <= 1'b0;
                  wr_is_table   <= 1'b1;
                  wr_idx        <= 9'd0;
                  wr_addr_lat   <= TABLE_SLOT_ADDR;
                  wr_len_lat    <= 11'd144;
                  tbl_crc16_lat <= tbl_crc16_tmp;
                  pend_seq      <= hdr_seq;
                  fsm           <= S_WR_PRE;
                end
              end

              CMD_BOOT: begin
                if (!rom_valid) begin
                  next_status <= ST_BAD_STATE;
                end else if (hdr_len != 16'd1) begin
                  next_status <= ST_BAD_LEN_OR_ADDR;
                end else begin
                  vcart_en      <= p_byte0[1];
                  use_table     <= p_byte0[0];
                  vcart_hold    <= 1'b0;
                  booted        <= 1'b1;
                  boot_pulse    <= 1'b1;
                  seq_started   <= 1'b1;
                  last_seq      <= hdr_seq;
                  exp_seq       <= hdr_seq + 16'd1;
                  next_last_seq <= hdr_seq;
                  next_flags    <= {4'd0, 1'b1, table_valid, rom_valid, 1'b0};
                  next_status   <= ST_OK;
                end
              end

              default: begin
                next_status <= ST_UNKNOWN_CMD;
              end
            endcase
          end
        end

        // -------------------------------------------------------------------
        // One-cycle BRAM pre-read so halfword 0 is valid when m_req asserts
        // -------------------------------------------------------------------
        S_WR_PRE: begin
          fsm <= S_WR_REQ;
        end

        S_WR_REQ: begin
          m_req  <= 1'b1;
          m_addr <= wr_addr_lat;
          m_len  <= wr_len_lat;
          fsm    <= S_WR_RUN;
        end

        S_WR_RUN: begin
          if (m_wnext)
            wr_idx <= wr_idx + 9'd1;
          if (m_done) begin
            seq_started   <= 1'b1;
            last_seq      <= pend_seq;
            exp_seq       <= pend_seq + 16'd1;
            do_status     <= 1'b1;
            next_last_seq <= pend_seq;
            next_status   <= ST_OK;
            if (wr_is_table) begin
              table_valid <= 1'b1;
              next_flags  <= {4'd0, booted, 1'b1, rom_valid, vcart_hold};
            end else begin
              rom_cursor <= pend_rom_cursor;
              rom_crc    <= pend_rom_crc;
              next_flags <= cur_flags;
            end
            fsm <= S_RX;
          end
        end

        default: fsm <= S_RX;
      endcase
    end
  end

  // Keep lint happy on unused high bits / helper signals
  wire _unused_ok = &{1'b0, hdr_len[15:11], last_status[7:0],
                      chunk_n[0], p_word1[31:24], p_byte0[7:2]};
endmodule
`default_nettype wire
