// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Zero-BRAM distributed-LUT-RAM Virtual Cartridge controller for ChromatiX.
// Supports ROM-only (0), MBC1 (1), MBC2 (2), MBC3 without RTC (3), and MBC5 (5).
// All cache storage (data + tags) uses (* ram_style="distributed" *) LUT-RAM
// so it consumes 0 Gowin BSRAM blocks on GW5A-25.
`default_nettype none

module vcart_mbc_cache #(
  parameter [22:0]  ROM_BASE = 23'h400000,
  parameter [22:0]  ROM_END  = 23'h780000,
  parameter [22:0]  RAM_BASE = 23'h780000,
  parameter [22:0]  RAM_END  = 23'h7A0000,
  parameter integer LINES    = 64
)(
  // Game Boy clock domain (16.78 MHz)
  input  wire        hclk,
  input  wire        hrst,
  input  wire        enable,
  input  wire [2:0]  mbc_type,
  input  wire [8:0]  rom_mask,
  input  wire [3:0]  ram_mask,
  input  wire [15:0] a,
  input  wire        rd,
  input  wire        wr,
  input  wire [7:0]  din,
  input  wire        dma,
  input  wire        flush,
  output reg  [7:0]  data,
  output wire        wait_o,
  // Performance counters (hclk domain)
  output reg  [31:0] reads_o,
  output reg  [31:0] misses_o,
  output reg  [31:0] stalls_o,
  // PSRAM clock domain (67.11 MHz, MultiPortRAMCtrl handshake)
  input  wire        xclk,
  input  wire        xrst,
  output reg         m_req,
  output reg         m_rnw,
  output reg  [22:0] m_addr,
  output reg  [10:0] m_len,
  output reg  [15:0] m_din,
  input  wire        m_wnext,
  input  wire        m_done,
  input  wire        m_dvalid,
  input  wire [15:0] m_dout
);
  function integer clog2(input integer value);
    integer v;
    begin
      v = value - 1;
      for (clog2 = 0; v > 0; clog2 = clog2 + 1)
        v = v >> 1;
    end
  endfunction

  localparam integer LINE_BITS = clog2(LINES);
  localparam integer TAG_BITS  = 23 - LINE_BITS - 4; // 13 bits for LINES=64 (+ 1 valid bit = 14)

  // MBC types (matching ChromatiX vcart.py)
  localparam [2:0] MBC_ROM_ONLY = 3'd0;
  localparam [2:0] MBC_MBC1     = 3'd1;
  localparam [2:0] MBC_MBC2     = 3'd2;
  localparam [2:0] MBC_MBC3     = 3'd3;
  localparam [2:0] MBC_MBC5     = 3'd5;

  // Max 16 KB ROM banks in [ROM_BASE, ROM_END): (0x780000 - 0x400000) / 0x4000 = 224
  localparam [8:0] MAX_ROM_BANKS = 9'd224;

  // hclk FSM states
  localparam [1:0] H_IDLE      = 2'd0;
  localparam [1:0] H_WAIT_FILL = 2'd1;
  localparam [1:0] H_WAIT_WR   = 2'd2;
  localparam [1:0] H_WR_REL    = 2'd3;

  // ---- MBC registers (hclk domain) ----
  reg       ram_en;
  reg [4:0] mbc1_rom_lo;
  reg [1:0] mbc1_hi;
  reg       mbc1_mode;
  reg [3:0] mbc2_rom;
  reg [6:0] mbc3_rom;
  reg [3:0] mbc3_ram;
  reg [8:0] mbc5_rom;
  reg [3:0] mbc5_ram;

  // Address decode
  wire is_rom_area = !a[15];                    // $0000-$7FFF
  wire is_rom_lo   = !a[15] && !a[14];          // $0000-$3FFF
  wire is_ram_area = (a[15:13] == 3'b101);      // $A000-$BFFF

  // Bank mapping
  wire [4:0] mbc1_lo_nz = (mbc1_rom_lo == 5'd0) ? 5'd1 : mbc1_rom_lo;
  wire [3:0] mbc2_nz    = (mbc2_rom == 4'd0) ? 4'd1 : mbc2_rom;
  wire [6:0] mbc3_nz    = (mbc3_rom == 7'd0) ? 7'd1 : mbc3_rom;

  reg [8:0] raw_rom_bank;
  reg [3:0] raw_ram_bank;
  reg       ram_accessible;

  always @* begin
    raw_rom_bank   = 9'd0;
    raw_ram_bank   = 4'd0;
    ram_accessible = 1'b0;
    case (mbc_type)
      MBC_ROM_ONLY: begin
        raw_rom_bank   = is_rom_lo ? 9'd0 : 9'd1;
        raw_ram_bank   = 4'd0;
        ram_accessible = 1'b0;
      end
      MBC_MBC1: begin
        if (is_rom_lo)
          raw_rom_bank = mbc1_mode ? {2'd0, mbc1_hi, 5'd0} : 9'd0;
        else
          raw_rom_bank = {2'd0, mbc1_hi, mbc1_lo_nz};
        raw_ram_bank   = mbc1_mode ? {2'd0, mbc1_hi} : 4'd0;
        ram_accessible = ram_en;
      end
      MBC_MBC2: begin
        raw_rom_bank   = is_rom_lo ? 9'd0 : {5'd0, mbc2_nz};
        raw_ram_bank   = 4'd0;
        ram_accessible = ram_en;
      end
      MBC_MBC3: begin
        raw_rom_bank   = is_rom_lo ? 9'd0 : {2'd0, mbc3_nz};
        raw_ram_bank   = mbc3_ram;
        ram_accessible = ram_en && !mbc3_ram[3];
      end
      MBC_MBC5: begin
        raw_rom_bank   = is_rom_lo ? 9'd0 : mbc5_rom;
        raw_ram_bank   = mbc5_ram;
        ram_accessible = ram_en;
      end
      default: begin
        raw_rom_bank   = is_rom_lo ? 9'd0 : 9'd1;
        raw_ram_bank   = 4'd0;
        ram_accessible = 1'b0;
      end
    endcase
  end

  // Hardware bounds clamping: ROM in [ROM_BASE, ROM_END), RAM in [RAM_BASE, RAM_END)
  wire [8:0]  masked_rom_bank = raw_rom_bank & rom_mask;
  wire [8:0]  rom_bank_m1     = (masked_rom_bank >= MAX_ROM_BANKS) ? (masked_rom_bank - MAX_ROM_BANKS) : masked_rom_bank;
  wire [8:0]  rom_bank_m2     = (rom_bank_m1 >= MAX_ROM_BANKS) ? (rom_bank_m1 - MAX_ROM_BANKS) : rom_bank_m1;
  wire [7:0]  safe_rom_bank   = rom_bank_m2[8] ? 8'd0 : rom_bank_m2[7:0];
  wire [22:0] rom_psram_addr  = ROM_BASE + {1'b0, safe_rom_bank, a[13:0]};

  wire [3:0]  safe_ram_bank   = raw_ram_bank & ram_mask;
  wire [22:0] ram_psram_addr  = (mbc_type == MBC_MBC2)
                                ? (RAM_BASE + {14'd0, a[8:0]})
                                : (RAM_BASE + {6'd0, safe_ram_bank, a[12:0]});

  wire [22:0] psram_addr = is_ram_area ? ram_psram_addr : rom_psram_addr;

  // Bus request classification
  wire bus_rd        = enable && (rd || dma);
  wire rom_rd_req    = bus_rd && is_rom_area;
  wire ram_rd_req    = bus_rd && is_ram_area;
  wire ram_rd_en_req = ram_rd_req && ram_accessible;
  wire active_rd     = rom_rd_req || ram_rd_en_req;
  wire ram_wr_req    = enable && wr && !dma && is_ram_area && ram_accessible;
  wire mbc_wr_req    = enable && wr && !dma && is_rom_area;

  wire [7:0] wr_byte = (mbc_type == MBC_MBC2) ? {4'hF, din[3:0]} : din;

  // ---- Distributed LUT-RAM cache (0 BSRAMs) ----
  wire [LINE_BITS-1:0] line_idx = psram_addr[LINE_BITS+3:4];
  wire [2:0]           word_idx = psram_addr[3:1];
  wire                 byte_sel = psram_addr[0];
  wire [TAG_BITS-1:0]  req_tag  = psram_addr[22:LINE_BITS+4];

  reg  [LINES-1:0]     valid;
  reg  [1:0]           hstate;
  reg                  flush_pend;
  reg                  wr_after_fill;
  reg                  just_filled;
  reg  [22:0]          req_addr_lat;
  reg  [7:0]           wr_byte_lat;

  wire [LINE_BITS-1:0] req_line     = req_addr_lat[LINE_BITS+3:4];
  wire [2:0]           req_word     = req_addr_lat[3:1];
  wire                 req_byte_sel = req_addr_lat[0];
  wire [TAG_BITS-1:0]  req_tag_lat  = req_addr_lat[22:LINE_BITS+4];

  // CDC handshake regs (hclk -> xclk and xclk -> hclk)
  reg        h_req_tog;
  reg        h_rnw;
  reg        h_is_ram;
  reg [22:0] h_addr;
  reg [10:0] h_len;
  reg [15:0] h_wdata;

  reg        x_ack_tog;
  reg [15:0] fill_buf [0:7];

  reg x_ack_s1, x_ack_s2, h_ack_seen;
  wire x_ack_edge = (x_ack_s2 != h_ack_seen);

  wire tag_we = (hstate == H_WAIT_FILL) && x_ack_edge && !flush_pend;
  (* ram_style="distributed" *) reg [TAG_BITS-1:0] tag_mem [0:LINES-1];
  always @(posedge hclk) begin
    if (tag_we)
      tag_mem[req_line] <= req_tag_lat;
  end
  wire [TAG_BITS-1:0] tag_rd = tag_mem[line_idx];

  wire tag_hit = valid[line_idx] && (tag_rd == req_tag);

  // Write-hit vs fill-commit data RAM write controls
  wire wr_hit_go   = (hstate == H_IDLE) && ram_wr_req && tag_hit;
  wire fill_commit = (hstate == H_WAIT_FILL) && x_ack_edge;

  wire [LINE_BITS-1:0] data_wa = fill_commit ? req_line : line_idx;

  wire [15:0] bank_rd [0:7];
  reg  [15:0] hit_hw;
  always @* begin
    case (word_idx)
      3'd0: hit_hw = bank_rd[0];
      3'd1: hit_hw = bank_rd[1];
      3'd2: hit_hw = bank_rd[2];
      3'd3: hit_hw = bank_rd[3];
      3'd4: hit_hw = bank_rd[4];
      3'd5: hit_hw = bank_rd[5];
      3'd6: hit_hw = bank_rd[6];
      default: hit_hw = bank_rd[7];
    endcase
  end

  wire [15:0] wr_hit_hw = byte_sel ? {wr_byte, hit_hw[7:0]} : {hit_hw[15:8], wr_byte};

  wire [15:0] fill_target_hw = fill_buf[req_word];
  wire [15:0] merged_wr_hw   = req_byte_sel ? {wr_byte_lat, fill_target_hw[7:0]}
                                            : {fill_target_hw[15:8], wr_byte_lat};

  genvar gb;
  generate
    for (gb = 0; gb < 8; gb = gb + 1) begin : gen_data_bank
      wire        bank_we = (fill_commit && (!flush_pend || wr_after_fill))
                            || (wr_hit_go && (word_idx == gb[2:0]));
      wire [15:0] bank_wd = fill_commit
                            ? ((wr_after_fill && (req_word == gb[2:0])) ? merged_wr_hw : fill_buf[gb])
                            : wr_hit_hw;
      (* ram_style="distributed" *) reg [15:0] data_mem [0:LINES-1];
      always @(posedge hclk) begin
        if (bank_we)
          data_mem[data_wa] <= bank_wd;
      end
      assign bank_rd[gb] = data_mem[line_idx];
    end
  endgenerate

  // Combinational read data & stall signal
  wire [7:0] hit_byte = byte_sel ? hit_hw[15:8] : hit_hw[7:0];
  wire [7:0] rd_byte  = (is_ram_area && (mbc_type == MBC_MBC2)) ? {4'hF, hit_byte[3:0]} : hit_byte;

  wire miss_rd_start = active_rd && !tag_hit;
  assign wait_o = (hstate == H_WAIT_FILL) || (hstate == H_WAIT_WR)
                  || ((hstate == H_IDLE) && (miss_rd_start || ram_wr_req));

  always @* begin
    if (ram_rd_req && !ram_accessible)
      data = 8'hFF;
    else if (active_rd && (hstate == H_IDLE) && tag_hit)
      data = rd_byte;
    else
      data = 8'hFF;
  end

  // ---- hclk sequential logic ----
  always @(posedge hclk) begin
    if (hrst) begin
      ram_en        <= 1'b0;
      mbc1_rom_lo   <= 5'd0;
      mbc1_hi       <= 2'd0;
      mbc1_mode     <= 1'b0;
      mbc2_rom      <= 4'd0;
      mbc3_rom      <= 7'd0;
      mbc3_ram      <= 4'd0;
      mbc5_rom      <= 9'd1;
      mbc5_ram      <= 4'd0;
      valid         <= {LINES{1'b0}};
      hstate        <= H_IDLE;
      flush_pend    <= 1'b0;
      wr_after_fill <= 1'b0;
      just_filled   <= 1'b0;
      req_addr_lat  <= 23'd0;
      wr_byte_lat   <= 8'd0;
      h_req_tog     <= 1'b0;
      h_rnw         <= 1'b1;
      h_is_ram      <= 1'b0;
      h_addr        <= ROM_BASE;
      h_len         <= 11'd16;
      h_wdata       <= 16'd0;
      x_ack_s1      <= 1'b0;
      x_ack_s2      <= 1'b0;
      h_ack_seen    <= 1'b0;
      reads_o       <= 32'd0;
      misses_o      <= 32'd0;
      stalls_o      <= 32'd0;
    end else begin
      // Synchronize xclk acknowledge toggle into hclk
      x_ack_s1 <= x_ack_tog;
      x_ack_s2 <= x_ack_s1;

      // MBC register writes (immediate, never stall CPU)
      if (mbc_wr_req) begin
        case (mbc_type)
          MBC_MBC1: begin
            case (a[14:13])
              2'b00: ram_en      <= (din[3:0] == 4'hA);
              2'b01: mbc1_rom_lo <= din[4:0];
              2'b10: mbc1_hi     <= din[1:0];
              2'b11: mbc1_mode   <= din[0];
            endcase
          end
          MBC_MBC2: begin
            if (!a[14]) begin
              if (!a[8])
                ram_en   <= (din[3:0] == 4'hA);
              else
                mbc2_rom <= din[3:0];
            end
          end
          MBC_MBC3: begin
            case (a[14:13])
              2'b00: ram_en   <= (din[3:0] == 4'hA);
              2'b01: mbc3_rom <= din[6:0];
              2'b10: mbc3_ram <= din[3:0];
              default: ; // $6000-$7FFF RTC latch ignored (no RTC)
            endcase
          end
          MBC_MBC5: begin
            case (a[14:12])
              3'b000, 3'b001: ram_en        <= (din[3:0] == 4'hA);
              3'b010:         mbc5_rom[7:0] <= din;
              3'b011:         mbc5_rom[8]   <= din[0];
              3'b100, 3'b101: mbc5_ram      <= din[3:0];
              default: ;
            endcase
          end
          default: ;
        endcase
      end

      // Performance counters: count every read once (hit or miss), regardless of
      // whether the CPU drops rd immediately when wait_o falls or one hclk later.
      if (wait_o)
        stalls_o <= stalls_o + 32'd1;
      if ((hstate == H_IDLE) && active_rd && !(just_filled && (psram_addr == req_addr_lat)))
        reads_o <= reads_o + 32'd1;

      // Flush handling
      if (flush) begin
        if ((hstate == H_IDLE) && !ram_wr_req && !miss_rd_start) begin
          valid      <= {LINES{1'b0}};
          flush_pend <= 1'b0;
        end else begin
          valid      <= {LINES{1'b0}};
          flush_pend <= 1'b1;
        end
      end

      // Main cache FSM
      case (hstate)
        H_IDLE: begin
          just_filled <= 1'b0;
          if (ram_wr_req) begin
            req_addr_lat <= psram_addr;
            wr_byte_lat  <= wr_byte;
            if (tag_hit) begin
              // Write-through hit: cache updated via wr_hit_go, now write 16-bit halfword to PSRAM
              wr_after_fill <= 1'b0;
              h_addr        <= {psram_addr[22:1], 1'b0};
              h_rnw         <= 1'b0;
              h_is_ram      <= 1'b1;
              h_len         <= 11'd2;
              h_wdata       <= wr_hit_hw;
              h_req_tog     <= ~h_req_tog;
              hstate        <= H_WAIT_WR;
            end else begin
              // Write-through miss: fill 16-byte line first, then merge & write 16-bit halfword
              wr_after_fill <= 1'b1;
              h_addr        <= {psram_addr[22:4], 4'd0};
              h_rnw         <= 1'b1;
              h_is_ram      <= 1'b1;
              h_len         <= 11'd16;
              h_wdata       <= 16'd0;
              h_req_tog     <= ~h_req_tog;
              hstate        <= H_WAIT_FILL;
            end
          end else if (miss_rd_start) begin
            req_addr_lat  <= psram_addr;
            wr_after_fill <= 1'b0;
            h_addr        <= {psram_addr[22:4], 4'd0};
            h_rnw         <= 1'b1;
            h_is_ram      <= is_ram_area;
            h_len         <= 11'd16;
            h_wdata       <= 16'd0;
            h_req_tog     <= ~h_req_tog;
            misses_o      <= misses_o + 32'd1;
            hstate        <= H_WAIT_FILL;
          end
        end

        H_WAIT_FILL: begin
          if (x_ack_edge) begin
            h_ack_seen <= x_ack_s2;
            if (flush_pend) begin
              valid      <= {LINES{1'b0}};
              flush_pend <= 1'b0;
            end else begin
              valid[req_line] <= 1'b1;
            end
            if (wr_after_fill) begin
              // Proceed to write-through of the merged halfword (never drop the write)
              wr_after_fill <= 1'b0;
              h_addr        <= {req_addr_lat[22:1], 1'b0};
              h_rnw         <= 1'b0;
              h_is_ram      <= 1'b1;
              h_len         <= 11'd2;
              h_wdata       <= merged_wr_hw;
              h_req_tog     <= ~h_req_tog;
              hstate        <= H_WAIT_WR;
            end else begin
              just_filled <= !flush_pend;
              hstate      <= H_IDLE;
            end
          end
        end

        H_WAIT_WR: begin
          if (x_ack_edge) begin
            h_ack_seen <= x_ack_s2;
            if (flush_pend) begin
              valid      <= {LINES{1'b0}};
              flush_pend <= 1'b0;
            end
            hstate <= H_WR_REL;
          end
        end

        H_WR_REL: begin
          if (flush_pend) begin
            valid      <= {LINES{1'b0}};
            flush_pend <= 1'b0;
          end
          hstate <= H_IDLE;
        end
      endcase
    end
  end

  // ---- xclk PSRAM request engine (67.11 MHz) ----
  reg       h_req_s1, h_req_s2, x_req_seen;
  reg       x_busy;
  reg [2:0] x_idx;

  // Defense-in-depth hardware PSRAM bounds check
  wire [23:0] end_addr      = {1'b0, h_addr} + {13'd0, h_len};
  wire        rom_bounds_ok = h_rnw && (h_addr >= ROM_BASE) && (end_addr <= {1'b0, ROM_END});
  wire        ram_bounds_ok = (h_addr >= RAM_BASE) && (end_addr <= {1'b0, RAM_END});
  wire        req_bounds_ok = h_is_ram ? ram_bounds_ok : rom_bounds_ok;

  integer fi;
  always @(posedge xclk) begin
    m_req <= 1'b0;
    if (xrst) begin
      h_req_s1   <= 1'b0;
      h_req_s2   <= 1'b0;
      x_req_seen <= 1'b0;
      x_ack_tog  <= 1'b0;
      x_busy     <= 1'b0;
      x_idx      <= 3'd0;
      m_rnw      <= 1'b1;
      m_addr     <= ROM_BASE;
      m_len      <= 11'd16;
      m_din      <= 16'd0;
      for (fi = 0; fi < 8; fi = fi + 1)
        fill_buf[fi] <= 16'd0;
    end else begin
      h_req_s1 <= h_req_tog;
      h_req_s2 <= h_req_s1;

      if (!x_busy) begin
        if (h_req_s2 != x_req_seen) begin
          x_req_seen <= h_req_s2;
          x_idx      <= 3'd0;
          if (req_bounds_ok) begin
            x_busy <= 1'b1;
            m_req  <= 1'b1;
            m_rnw  <= h_rnw;
            m_addr <= h_addr;
            m_len  <= h_len;
            m_din  <= h_wdata;
          end else begin
            // Block out-of-bounds or illegal ROM write in hardware
            for (fi = 0; fi < 8; fi = fi + 1)
              fill_buf[fi] <= 16'hFFFF;
            x_ack_tog <= ~x_ack_tog;
          end
        end
      end else begin
        if (m_rnw && m_dvalid) begin
          fill_buf[x_idx] <= m_dout;
          x_idx           <= x_idx + 3'd1;
        end
        if (m_done) begin
          x_busy    <= 1'b0;
          x_ack_tog <= ~x_ack_tog;
        end
      end
    end
  end

  // Silence unused m_wnext (single-halfword write keeps m_din constant)
  wire _unused_ok = &{1'b0, m_wnext};
endmodule
`default_nettype wire
