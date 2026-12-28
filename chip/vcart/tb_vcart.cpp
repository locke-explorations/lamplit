// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// End-to-end Verilator co-simulation testbench for:
//   - jtag_vcart_bridge.v (async tck 6 MHz -> xclk 67.1 MHz USER1/USER2 protocol)
//   - table_autoload.v    ($3F0000 LTBL record -> light_pixel regs 0x40..0xC3)
//   - chip/engine/light_engine.v (real chromatic_light at BASE=0x200000 vs uc.h)
//
// Test cases:
//   1. Stream real scenes/test-garden/glow.gbc (32,768 B) + real emulator/web/ucity-night.table
//      (68 B -> 132 B zero-prefixed) bit-by-bit across async tck -> xclk using USER1/USER2.
//   2. Verify every byte of glow.gbc landed bit-for-bit at PSRAM 0x400000..0x407FFF and the
//      144-byte "LTBL" record (with valid CRC-16/CCITT-FALSE) landed at 0x3F0000..0x3F008F.
//   3. Issue BOOT(0x03), verify table_autoload loads all 132 registers (0x40..0xC3) into
//      light_pixel with zero external reg_we writes, and verify real light_core + light_pixel
//      render frames matching uc.h with 0 wrong pixels, 0 wrong cells, 0 wrong light words.
//   4. Verify fault rejection: BAD_MAGIC (0xE1), BAD_CRC (0xE2, zero PSRAM corruption),
//      BAD_SEQ (0xE3), BAD_LEN_OR_ADDR (0xE4), BAD_STATE (0xE5), UNKNOWN_CMD (0xE6),
//      partial-bit truncation, corrupted ROM_END CRC-32, corrupted/missing LTBL in PSRAM
//      (0 reg_we strobes), autoload disabled, and BOOT with use_table=0.

#include "Vvcart_top_sim.h"
#include "verilated.h"
#include "uc.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <string>
#include <vector>

// Wire protocol constants (must match chromatic/gwu2x.js and jtag_vcart_bridge.v)
enum {
  CMD_HOLD_RESET  = 0x01,
  CMD_ROM_BEGIN   = 0x02,
  CMD_ROM_CHUNK   = 0x03,
  CMD_ROM_END     = 0x04,
  CMD_TABLE_WRITE = 0x05,
  CMD_BOOT        = 0x06,
};

enum {
  ST_IDLE            = 0x00,
  ST_OK              = 0x01,
  ST_BAD_MAGIC       = 0xE1,
  ST_BAD_CRC         = 0xE2,
  ST_BAD_SEQ         = 0xE3,
  ST_BAD_LEN_OR_ADDR = 0xE4,
  ST_BAD_STATE       = 0xE5,
  ST_UNKNOWN_CMD     = 0xE6,
};

enum {
  FLAG_RESET_HELD  = 0x01,
  FLAG_ROM_VALID   = 0x02,
  FLAG_TABLE_VALID = 0x04,
  FLAG_BOOTED      = 0x08,
};

static constexpr uint32_t LIGHT_BASE = 0x200000u;
static constexpr uint32_t LIGHT_END  = 0x380000u;
static constexpr uint32_t TABLE_ADDR = 0x3F0000u;
static constexpr uint32_t TABLE_REC  = 144u;
static constexpr uint32_t ROM_BASE   = 0x400000u;
static constexpr uint32_t ROM_END    = 0x780000u;

// Async clock half-periods in picoseconds: xclk = 67.108864 MHz, tck = 6.0 MHz
static constexpr uint64_t XCLK_HALF_PS = 7451ULL;
static constexpr uint64_t TCK_HALF_PS  = 83333ULL;

static uint8_t mem[1u << 23];
static Vvcart_top_sim *top = nullptr;

struct Job {
  bool rd;
  uint32_t addr;
  int len;
  int owner;
};
static std::deque<Job> mem_q;
static Job cur_job{};
static bool mem_act = false;
static int mem_ph = 0;
static int mem_rdl = 16, mem_wrl = 9, mem_gap = 3;

static uint64_t sim_ps = 0;
static uint64_t next_xclk_ps = XCLK_HALF_PS;
static uint64_t next_tck_ps  = TCK_HALF_PS;
static uint64_t xclk_cycles  = 0;
static uint64_t tck_cycles   = 0;

// Address / activity trackers
static uint32_t lt_min_addr = 0xFFFFFFFFu, lt_max_end = 0;
static uint32_t br_min_addr = 0xFFFFFFFFu, br_max_end = 0;
static uint32_t al_min_addr = 0xFFFFFFFFu, al_max_end = 0;
static uint64_t al_psram_reqs = 0;
static std::vector<std::pair<uint8_t, uint8_t>> al_writes;

// Frame capture callback
static uint8_t *cap_buf = nullptr;
static int cap_px_idx = 0;

static int fails = 0;
static void check(bool ok, const char *what) {
  if (!ok) {
    std::fprintf(stderr, "FAIL: %s\n", what);
    fails++;
  }
}

static uint32_t crc32_ieee(const uint8_t *data, size_t len) {
  uint32_t crc = 0xFFFFFFFFu;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (int b = 0; b < 8; b++)
      crc = (crc & 1u) ? ((crc >> 1) ^ 0xEDB88320u) : (crc >> 1);
  }
  return ~crc;
}

static uint16_t crc16_ccitt_false(const uint8_t *data, size_t len) {
  uint16_t crc = 0xFFFFu;
  for (size_t i = 0; i < len; i++) {
    crc ^= static_cast<uint16_t>(data[i]) << 8;
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x8000u) ? static_cast<uint16_t>((crc << 1) ^ 0x1021u)
                            : static_cast<uint16_t>(crc << 1);
  }
  return crc;
}

static std::vector<uint8_t> read_file(const char *path) {
  FILE *f = std::fopen(path, "rb");
  if (!f) {
    std::fprintf(stderr, "cannot open %s\n", path);
    std::exit(2);
  }
  std::vector<uint8_t> out;
  uint8_t buf[4096];
  size_t n;
  while ((n = std::fread(buf, 1, sizeof buf, f)) > 0)
    out.insert(out.end(), buf, buf + n);
  std::fclose(f);
  return out;
}

static void put_u16le(std::vector<uint8_t> &v, uint16_t x) {
  v.push_back(static_cast<uint8_t>(x & 0xFF));
  v.push_back(static_cast<uint8_t>((x >> 8) & 0xFF));
}
static void put_u32le(std::vector<uint8_t> &v, uint32_t x) {
  for (int i = 0; i < 4; i++)
    v.push_back(static_cast<uint8_t>((x >> (8 * i)) & 0xFF));
}

static std::vector<uint8_t> build_frame(uint8_t cmd, uint8_t flags, uint16_t seq,
                                        const std::vector<uint8_t> &payload,
                                        uint8_t m0 = 0x4C, uint8_t m1 = 0x54) {
  std::vector<uint8_t> f;
  f.push_back(m0);
  f.push_back(m1);
  f.push_back(cmd);
  f.push_back(flags);
  put_u16le(f, seq);
  put_u16le(f, static_cast<uint16_t>(payload.size()));
  f.insert(f.end(), payload.begin(), payload.end());
  uint32_t crc = crc32_ieee(f.data(), f.size());
  put_u32le(f, crc);
  return f;
}

// Single xclk rising+falling cycle handler (model PSRAM, capture autoload/out_rgb)
static void xclk_step_edge(int val) {
  if (val == 0) {
    top->clk = 0;
    top->eval();
    bool wn = false, dn = false, dv = false;
    uint16_t dout = 0;
    if (top->m_req) {
      int owner = top->vcart_hold ? 1 : (top->al_active ? 2 : 0);
      uint32_t a = top->m_addr;
      int len = top->m_len;
      uint32_t end = a + static_cast<uint32_t>(len);
      if (owner == 0) {
        if (a < lt_min_addr) lt_min_addr = a;
        if (end > lt_max_end) lt_max_end = end;
        if (a < LIGHT_BASE || end > LIGHT_END) {
          std::fprintf(stderr, "FATAL: light OOB [0x%06x, 0x%06x)\n", a, end);
          std::exit(1);
        }
      } else if (owner == 1) {
        if (a < br_min_addr) br_min_addr = a;
        if (end > br_max_end) br_max_end = end;
        bool in_rom = (!top->m_rnw && a >= ROM_BASE && end <= ROM_END);
        bool in_tbl = (!top->m_rnw && a == TABLE_ADDR && len == static_cast<int>(TABLE_REC));
        if (!in_rom && !in_tbl) {
          std::fprintf(stderr, "FATAL: bridge OOB/rnw=%d [0x%06x, 0x%06x)\n",
                       top->m_rnw, a, end);
          std::exit(1);
        }
      } else {
        al_psram_reqs++;
        if (a < al_min_addr) al_min_addr = a;
        if (end > al_max_end) al_max_end = end;
        if (!top->m_rnw || a != TABLE_ADDR || len != static_cast<int>(TABLE_REC)) {
          std::fprintf(stderr, "FATAL: autoload OOB/rnw=%d [0x%06x, 0x%06x)\n",
                       top->m_rnw, a, end);
          std::exit(1);
        }
      }
      mem_q.push_back({static_cast<bool>(top->m_rnw), a, len, owner});
    }
    if (!mem_act && !mem_q.empty()) {
      cur_job = mem_q.front();
      mem_q.pop_front();
      mem_act = true;
      mem_ph = -(cur_job.rd ? mem_rdl : mem_wrl);
    }
    if (mem_act) {
      if (mem_ph >= 0 && mem_ph < cur_job.len / 2) {
        uint32_t addr = cur_job.addr + static_cast<uint32_t>(2 * mem_ph);
        if (cur_job.rd) {
          dv = true;
          dout = static_cast<uint16_t>(mem[addr] | (mem[addr + 1] << 8));
        } else {
          wn = true;
          mem[addr]     = static_cast<uint8_t>(top->m_din & 0xFF);
          mem[addr + 1] = static_cast<uint8_t>((top->m_din >> 8) & 0xFF);
        }
        if (mem_ph == cur_job.len / 2 - 1) dn = true;
      }
      mem_ph++;
      if (mem_ph == cur_job.len / 2 + mem_gap) mem_act = false;
    }
    top->m_wnext  = wn ? 1 : 0;
    top->m_done   = dn ? 1 : 0;
    top->m_dvalid = dv ? 1 : 0;
    top->m_dout   = dout;
    top->eval();
  } else {
    top->clk = 1;
    top->eval();
    xclk_cycles++;
    if (top->al_reg_we)
      al_writes.push_back({top->al_reg_a, top->al_reg_d});
    if (top->out_valid && cap_buf && cap_px_idx < 23040) {
      uint32_t rgb = top->out_rgb;
      cap_buf[3 * cap_px_idx + 0] = static_cast<uint8_t>((rgb >> 12) & 63);
      cap_buf[3 * cap_px_idx + 1] = static_cast<uint8_t>((rgb >> 6) & 63);
      cap_buf[3 * cap_px_idx + 2] = static_cast<uint8_t>(rgb & 63);
      cap_px_idx++;
    }
    top->fstart = 0;
    top->px_valid = 0;
    top->ext_reg_we = 0;
    top->al_start_ext = 0;
  }
}

// Advance simulation until next clock edge (xclk or tck), keeping them truly async
static void advance_until_tck_edge() {
  while (next_xclk_ps < next_tck_ps) {
    sim_ps = next_xclk_ps;
    xclk_step_edge(top->clk ? 0 : 1);
    next_xclk_ps += XCLK_HALF_PS;
  }
}

static void tck_tick() {
  // Falling edge
  advance_until_tck_edge();
  sim_ps = next_tck_ps;
  top->tck = 0;
  top->eval();
  next_tck_ps += TCK_HALF_PS;
  // Rising edge
  advance_until_tck_edge();
  sim_ps = next_tck_ps;
  top->tck = 1;
  top->eval();
  next_tck_ps += TCK_HALF_PS;
  tck_cycles++;
}

static void xclk_run(int cycles) {
  uint64_t target = xclk_cycles + static_cast<uint64_t>(cycles);
  while (xclk_cycles < target) {
    if (next_tck_ps <= next_xclk_ps) {
      sim_ps = next_tck_ps;
      top->tck = top->tck ? 0 : 1;
      top->eval();
      if (top->tck) tck_cycles++;
      next_tck_ps += TCK_HALF_PS;
    } else {
      sim_ps = next_xclk_ps;
      xclk_step_edge(top->clk ? 0 : 1);
      next_xclk_ps += XCLK_HALF_PS;
    }
  }
}

struct U2Status {
  uint8_t status;
  uint16_t last_seq;
  uint8_t flags;
  uint32_t raw;
};

static U2Status read_user2() {
  top->capture_u2 = 1;
  top->shift_u2 = 0;
  tck_tick();
  top->capture_u2 = 0;
  top->shift_u2 = 1;
  uint32_t w = 0;
  for (int i = 0; i < 32; i++) {
    // Sample TDO before rising edge (tdo_u2 updates on posedge tck during shift_u2)
    advance_until_tck_edge();
    sim_ps = next_tck_ps;
    top->tck = 0;
    top->eval();
    next_tck_ps += TCK_HALF_PS;
    uint32_t bit = top->tdo_u2 & 1u;
    w |= (bit << i);
    advance_until_tck_edge();
    sim_ps = next_tck_ps;
    top->tck = 1;
    top->eval();
    next_tck_ps += TCK_HALF_PS;
    tck_cycles++;
  }
  top->shift_u2 = 0;
  tck_tick();
  return {static_cast<uint8_t>(w & 0xFF),
          static_cast<uint16_t>((w >> 8) & 0xFFFF),
          static_cast<uint8_t>((w >> 24) & 0xFF),
          w};
}

static void shift_user1(const std::vector<uint8_t> &frame, int extra_bits = 0, uint8_t extra_val = 0) {
  top->shift_u1 = 1;
  top->update_u1 = 0;
  for (uint8_t byte : frame) {
    for (int b = 0; b < 8; b++) {
      top->tdi = (byte >> b) & 1u;
      tck_tick();
    }
  }
  for (int b = 0; b < extra_bits; b++) {
    top->tdi = (extra_val >> b) & 1u;
    tck_tick();
  }
  top->shift_u1 = 0;
  top->tdi = 0;
  // Exit1-DR -> Update-DR
  tck_tick();
  top->update_u1 = 1;
  tck_tick();
  top->update_u1 = 0;
  // Black-box settle time: max 1024 B PSRAM write (~540 xclk = ~48 tck) + CDC sync
  for (int i = 0; i < 68; i++) tck_tick();
}

static U2Status send_cmd(uint8_t cmd, uint16_t seq, const std::vector<uint8_t> &payload,
                         uint8_t flags = 0, uint8_t m0 = 0x4C, uint8_t m1 = 0x54) {
  auto frame = build_frame(cmd, flags, seq, payload, m0, m1);
  shift_user1(frame);
  return read_user2();
}

static void reset_dut() {
  top->rst = 1;
  top->trst_n = 0;
  top->tck = 0;
  top->clk = 0;
  top->tdi = 0;
  top->shift_u1 = 0;
  top->update_u1 = 0;
  top->capture_u2 = 0;
  top->shift_u2 = 0;
  top->al_start_ext = 0;
  top->al_en_ext = 0;
  top->ext_reg_we = 0;
  top->ext_reg_a = 0;
  top->ext_reg_d = 0;
  top->fstart = 0;
  top->px_valid = 0;
  top->px_c = 0;
  top->px_tag = 0;
  mem_q.clear();
  mem_act = false;
  al_writes.clear();
  for (int i = 0; i < 16; i++) xclk_run(1);
  top->trst_n = 1;
  top->rst = 0;
  for (int i = 0; i < 4; i++) tck_tick();
}

static void build_test_frame(uint16_t px[23040], uint8_t tag[23040]) {
  // Deterministic indoor-lit test frame using tags present in ucity-night.table:
  //   label 2 (cover 1), label 5 (glow 1), label 9 (glow 5, cover 1),
  //   label 10 (glow 3, cover 1), label 22 (glow 4, cover 1), label 28 (PLAIN 0x0F).
  for (int y = 0; y < 144; y++) {
    for (int x = 0; x < 160; x++) {
      int i = y * 160 + x;
      uint16_t r = static_cast<uint16_t>((x * 31) / 159);
      uint16_t g = static_cast<uint16_t>((y * 31) / 143);
      uint16_t b = static_cast<uint16_t>(((x + y) * 31) / 302);
      uint8_t tg = 0;
      if (x >= 24 && x < 40 && y >= 24 && y < 40) {
        tg = 9; r = 31; g = 24; b = 10; // bright warm lamp
      } else if (x >= 110 && x < 126 && y >= 80 && y < 96) {
        tg = 22; r = 10; g = 22; b = 31; // cool blue lantern
      } else if (x >= 68 && x < 84 && y >= 16 && y < 120) {
        tg = 2; r = 20; g = 18; b = 16; // soft wall/occluder
      } else if (x >= 12 && x < 28 && y >= 116 && y < 132) {
        tg = 28; r = 31; g = 31; b = 0; // PLAIN UI badge
      } else if ((x / 16 + y / 16) & 1) {
        tg = 5; // faint glow floor tile
      } else {
        tg = 10;
      }
      px[i] = static_cast<uint16_t>((b << 10) | (g << 5) | r);
      tag[i] = tg;
    }
  }
}

int main(int argc, char **argv) {
  Verilated::commandArgs(argc, argv);
  const char *rom_path   = (argc > 1) ? argv[1] : "scenes/test-garden/glow.gbc";
  const char *table_path = (argc > 2) ? argv[2] : "emulator/web/ucity-night.table";

  auto rom = read_file(rom_path);
  auto tbl_short = read_file(table_path);
  check(rom.size() == 32768, "glow.gbc is 32,768 bytes");
  check(tbl_short.size() == 68, "ucity-night.table is 68 bytes");

  // Expand 68-byte short table -> 132 bytes (zero-prefixed 0x40..0x7F, matching GB_set_light_table)
  std::vector<uint8_t> tbl132(132, 0);
  std::memcpy(tbl132.data() + 64, tbl_short.data(), 68);
  uint32_t rom_crc   = crc32_ieee(rom.data(), rom.size());
  uint16_t tbl_crc16 = crc16_ccitt_false(tbl132.data(), tbl132.size());

  // Poison PSRAM so any untouched byte or stray corruption is immediately caught
  std::memset(mem, 0xA5, sizeof mem);

  top = new Vvcart_top_sim;
  reset_dut();

  // =========================================================================
  // TEST 1: Stream real glow.gbc + expanded 132 B ucity-night.table over JTAG
  // =========================================================================
  std::printf("[1] Streaming %zu B ROM (CRC-32 0x%08x) + 132 B table (CRC-16 0x%04x) at async 6 MHz -> 67.1 MHz\n",
              rom.size(), rom_crc, tbl_crc16);
  uint16_t seq = 0;
  U2Status st = send_cmd(CMD_HOLD_RESET, seq, {});
  check(st.status == ST_OK && st.last_seq == seq && st.flags == FLAG_RESET_HELD,
        "HOLD_RESET returns OK with RESET_HELD flag");
  check(top->vcart_hold == 1 && top->rom_valid == 0 && top->booted == 0,
        "HOLD_RESET asserts vcart_hold and clears rom_valid/booted");

  std::vector<uint8_t> begin_p;
  put_u32le(begin_p, static_cast<uint32_t>(rom.size()));
  put_u32le(begin_p, ROM_BASE);
  put_u32le(begin_p, rom_crc);
  st = send_cmd(CMD_ROM_BEGIN, ++seq, begin_p);
  check(st.status == ST_OK && st.last_seq == seq, "ROM_BEGIN returns OK");

  int nchunks = 0;
  for (size_t off = 0; off < rom.size(); ) {
    size_t n = std::min<size_t>(1020, rom.size() - off);
    std::vector<uint8_t> cp;
    put_u32le(cp, static_cast<uint32_t>(off));
    cp.insert(cp.end(), rom.begin() + static_cast<ptrdiff_t>(off),
              rom.begin() + static_cast<ptrdiff_t>(off + n));
    st = send_cmd(CMD_ROM_CHUNK, ++seq, cp);
    if (st.status != ST_OK || st.last_seq != seq) {
      std::fprintf(stderr, "FAIL: ROM_CHUNK off=%zu len=%zu got st=0x%02x seq=%u (want %u)\n",
                   off, n, st.status, st.last_seq, seq);
      fails++;
      break;
    }
    off += n;
    nchunks++;
  }
  std::printf("    sent %d ROM_CHUNK frames, final seq=%u\n", nchunks, seq);

  std::vector<uint8_t> end_p;
  put_u32le(end_p, static_cast<uint32_t>(rom.size()));
  put_u32le(end_p, rom_crc);
  st = send_cmd(CMD_ROM_END, ++seq, end_p);
  check(st.status == ST_OK && st.last_seq == seq &&
        st.flags == (FLAG_RESET_HELD | FLAG_ROM_VALID),
        "ROM_END returns OK and sets ROM_VALID");

  st = send_cmd(CMD_TABLE_WRITE, ++seq, tbl132);
  check(st.status == ST_OK && st.last_seq == seq &&
        st.flags == (FLAG_RESET_HELD | FLAG_ROM_VALID | FLAG_TABLE_VALID),
        "TABLE_WRITE returns OK and sets TABLE_VALID");

  // Verify every single ROM byte landed bit-for-bit at 0x400000..0x407FFF
  size_t rom_mismatch = 0;
  for (size_t i = 0; i < rom.size(); i++) {
    if (mem[ROM_BASE + i] != rom[i]) {
      if (rom_mismatch == 0)
        std::fprintf(stderr, "    ROM mismatch at +0x%zx: got 0x%02x want 0x%02x\n",
                     i, mem[ROM_BASE + i], rom[i]);
      rom_mismatch++;
    }
  }
  check(rom_mismatch == 0, "all 32,768 bytes of glow.gbc match bit-for-bit at PSRAM 0x400000");

  // Verify sentinel bytes outside ROM are untouched
  check(mem[ROM_BASE - 1] == 0xA5 && mem[ROM_BASE + rom.size()] == 0xA5,
        "PSRAM guard bytes outside ROM range remain untouched");

  // Verify 144-byte "LTBL" record at PSRAM 0x3F0000
  check(std::memcmp(mem + TABLE_ADDR, "LTBL", 4) == 0, "LTBL magic at 0x3F0000");
  check(mem[TABLE_ADDR + 4] == 0x01 && mem[TABLE_ADDR + 5] == 0x00, "LTBL version=1, reserved=0");
  check((mem[TABLE_ADDR + 6] | (mem[TABLE_ADDR + 7] << 8)) == 132, "LTBL length=132 u16le");
  uint16_t stored_crc16 = static_cast<uint16_t>(mem[TABLE_ADDR + 8] | (mem[TABLE_ADDR + 9] << 8));
  check(stored_crc16 == tbl_crc16, "LTBL CRC-16/CCITT-FALSE matches payload");
  check(mem[TABLE_ADDR + 10] == 0x00 && mem[TABLE_ADDR + 11] == 0x00, "LTBL reserved word=0");
  check(std::memcmp(mem + TABLE_ADDR + 12, tbl132.data(), 132) == 0,
        "LTBL payload matches expanded 132 B ucity-night.table bit-for-bit");
  check(mem[TABLE_ADDR - 1] == 0xA5 && mem[TABLE_ADDR + TABLE_REC] == 0xA5,
        "PSRAM guard bytes outside LTBL record remain untouched");

  // =========================================================================
  // TEST 2: BOOT -> table_autoload -> real light_engine.v vs uc.h (0 wrong px)
  // =========================================================================
  std::printf("[2] Issuing BOOT(0x03) -> table_autoload -> chromatic_light(BASE=0x200000) vs uc.h\n");
  al_writes.clear();
  st = send_cmd(CMD_BOOT, ++seq, {0x03});
  check(st.status == ST_OK && st.last_seq == seq &&
        st.flags == (FLAG_ROM_VALID | FLAG_TABLE_VALID | FLAG_BOOTED),
        "BOOT returns OK, clears RESET_HELD, sets BOOTED");
  check(top->vcart_hold == 0 && top->vcart_en == 1 && top->use_table == 1 && top->booted == 1,
        "BOOT sets vcart_en=1, use_table=1, booted=1, vcart_hold=0");

  // Wait for table_autoload to complete (in case it didn't finish within the 68 tck settle)
  int guard = 0;
  while (!top->al_done && guard++ < 10000) xclk_run(1);
  check(top->al_done == 1 && top->al_loaded == 1 && top->al_err == 0,
        "table_autoload completed with loaded=1, err=0");
  check(al_writes.size() == 132, "table_autoload emitted exactly 132 reg_we strobes");
  bool reg_match = (al_writes.size() == 132);
  for (size_t i = 0; i < al_writes.size() && i < 132; i++) {
    if (al_writes[i].first != static_cast<uint8_t>(0x40 + i) ||
        al_writes[i].second != tbl132[i]) {
      reg_match = false;
      break;
    }
  }
  check(reg_match, "table_autoload wrote addresses 0x40..0xC3 in ascending order with exact values");
  check(top->light_on == 1, "light_pixel.on asserted solely from table_autoload (no external reg_we)");

  // Now render 3 frames through real chromatic_light with ZERO external reg_we writes
  static uint16_t px[23040];
  static uint8_t tag[23040];
  static uint8_t got[69120];
  static uint8_t ref[69120];
  static uc::Mem M;
  static uint32_t Fd[72][80], Fn[72][80];
  std::memset(Fd, 0, sizeof Fd);
  std::memset(Fn, 0, sizeof Fn);
  uc::init();
  uc::Regs u;
  std::memcpy(&u, tbl132.data(), 132);
  build_test_frame(px, tag);

  // Run a couple idle cycles for final acr write to settle
  xclk_run(200);
  uint64_t bad_px = 0, bad_raw = 0, bad_F = 0, checked_F = 0;
  bool nr = false;
  int rot = 0;
  for (int f = 0; f < 3; f++) {
    uc::compose(px, tag, u, Fd, ref);
    cap_buf = got;
    cap_px_idx = 0;
    for (int y = 0; y < 144; y++) {
      xclk_run(80 * 16);
      for (int x = 0; x < 160; x++) {
        int idx = y * 160 + x;
        top->px_c = px[idx];
        top->px_tag = tag[idx];
        top->px_valid = 1;
        xclk_run(16);
      }
      xclk_run(200 * 16);
    }
    cap_buf = nullptr;

    uc::capture(px, tag, u, M.raw);
    long braw = 0;
    for (int y = 0; y < 72; y++) {
      for (int x = 0; x < 80; x++) {
        uint32_t w2;
        std::memcpy(&w2, &mem[LIGHT_BASE + (8u << 17) + (y << 9) + x * 4], 4);
        if (w2 != M.raw[y][x]) braw++;
      }
    }
    bad_raw += static_cast<uint64_t>(braw);

    long bpx = 0;
    for (int i = 0; i < 69120; i++)
      if (got[i] != ref[i]) bpx++;
    if (rot > 0) bad_px += static_cast<uint64_t>(bpx);
    std::printf("    frame %d: %d pixels, wrong channels %ld%s, wrong raw cells %ld\n",
                f, cap_px_idx, bpx, rot > 0 ? "" : " (before first light swap)", braw);

    bool idle = !top->light_busy;
    top->fstart = 1;
    if (idle) {
      if (nr) { std::memcpy(Fd, Fn, sizeof Fd); rot++; }
      uc::light(M);
      std::memcpy(Fn, M.F, sizeof Fn);
      nr = true;
    }
    xclk_run(1);
    bool running = top->light_busy;
    uint64_t t0 = xclk_cycles;
    int wait_cyc = 0;
    while (running && wait_cyc < 3000000) {
      xclk_run(1);
      wait_cyc++;
      if (!top->light_busy) {
        running = false;
        long bf = 0;
        int pg = (rot & 1) ? 0 : 1;
        for (int y = 0; y < 72; y++) {
          for (int x = 0; x < 80; x++) {
            uint32_t w2;
            std::memcpy(&w2, &mem[LIGHT_BASE + ((8u + 2u + pg) << 17) + (y << 9) + x * 4], 4);
            if (w2 != Fn[y][x]) bf++;
            checked_F++;
          }
        }
        bad_F += static_cast<uint64_t>(bf);
        std::printf("    light pass done in %.2f ms, wrong light words %ld\n",
                    (xclk_cycles - t0) / 67108.864, bf);
      }
    }
    check(!running, "light engine completed pass within timeout");
  }
  check(bad_raw == 0, "all captured raw cells match uc.h bit-for-bit");
  check(checked_F > 0 && bad_F == 0, "all light words match uc.h bit-for-bit");
  check(bad_px == 0, "all lit pixel channels match uc.h bit-for-bit (0 wrong pixels)");
  std::printf("    PSRAM ranges: light [0x%06x, 0x%06x), autoload [0x%06x, 0x%06x), bridge [0x%06x, 0x%06x)\n",
              lt_min_addr, lt_max_end, al_min_addr, al_max_end, br_min_addr, br_max_end);

  // =========================================================================
  // TEST 3: Fault rejection & negative cases
  // =========================================================================
  std::printf("[3] Running fault rejection suite\n");

  // 3e (early): ROM_BEGIN before HOLD_RESET -> BAD_STATE (0xE5)
  st = send_cmd(CMD_ROM_BEGIN, static_cast<uint16_t>(seq + 1), begin_p);
  check(st.status == ST_BAD_STATE && st.last_seq == seq,
        "ROM_BEGIN while vcart_hold=0 rejected with BAD_STATE (0xE5)");

  // Re-enter reset hold cleanly
  seq = 0;
  st = send_cmd(CMD_HOLD_RESET, seq, {});
  check(st.status == ST_OK && st.flags == (FLAG_RESET_HELD | FLAG_TABLE_VALID),
        "second HOLD_RESET returns OK and preserves TABLE_VALID");

  // 3a: BAD_MAGIC (0xE1)
  st = send_cmd(CMD_ROM_BEGIN, static_cast<uint16_t>(seq + 1), begin_p, 0x00, 'X', 'X');
  check(st.status == ST_BAD_MAGIC && st.last_seq == seq,
        "bad magic rejected with BAD_MAGIC (0xE1)");

  // 3c: BAD_SEQ (0xE3) - repeated and skipped
  st = send_cmd(CMD_ROM_BEGIN, seq, begin_p);
  check(st.status == ST_BAD_SEQ && st.last_seq == seq,
        "repeated seq rejected with BAD_SEQ (0xE3)");
  st = send_cmd(CMD_ROM_BEGIN, static_cast<uint16_t>(seq + 5), begin_p);
  check(st.status == ST_BAD_SEQ && st.last_seq == seq,
        "skipped seq rejected with BAD_SEQ (0xE3)");

  // 3e: BOOT before ROM_END -> BAD_STATE (0xE5)
  st = send_cmd(CMD_BOOT, static_cast<uint16_t>(seq + 1), {0x03});
  check(st.status == ST_BAD_STATE && st.last_seq == seq,
        "BOOT before ROM_END rejected with BAD_STATE (0xE5)");

  // 3e: ROM_CHUNK before ROM_BEGIN -> BAD_STATE (0xE5)
  std::vector<uint8_t> ch0;
  put_u32le(ch0, 0);
  ch0.insert(ch0.end(), rom.begin(), rom.begin() + 16);
  st = send_cmd(CMD_ROM_CHUNK, static_cast<uint16_t>(seq + 1), ch0);
  check(st.status == ST_BAD_STATE && st.last_seq == seq,
        "ROM_CHUNK before ROM_BEGIN rejected with BAD_STATE (0xE5)");

  // 3f: UNKNOWN_CMD (0xE6)
  st = send_cmd(0x55, static_cast<uint16_t>(seq + 1), {});
  check(st.status == ST_UNKNOWN_CMD && st.last_seq == seq,
        "unknown command 0x55 rejected with UNKNOWN_CMD (0xE6)");

  // 3d: ROM_BEGIN bad base, >3.5MB, odd size, <32KB -> BAD_LEN_OR_ADDR (0xE4)
  auto try_bad_begin = [&](uint32_t len, uint32_t base, const char *label) {
    std::vector<uint8_t> p;
    put_u32le(p, len);
    put_u32le(p, base);
    put_u32le(p, rom_crc);
    auto r = send_cmd(CMD_ROM_BEGIN, static_cast<uint16_t>(seq + 1), p);
    check(r.status == ST_BAD_LEN_OR_ADDR && r.last_seq == seq, label);
  };
  try_bad_begin(32768, 0x300000, "ROM_BEGIN base=0x300000 rejected with BAD_LEN_OR_ADDR (0xE4)");
  try_bad_begin(0x380002, ROM_BASE, "ROM_BEGIN len>3.5MB rejected with BAD_LEN_OR_ADDR (0xE4)");
  try_bad_begin(0x8001, ROM_BASE, "ROM_BEGIN odd len rejected with BAD_LEN_OR_ADDR (0xE4)");
  try_bad_begin(0x4000, ROM_BASE, "ROM_BEGIN len<32KB rejected with BAD_LEN_OR_ADDR (0xE4)");

  // 3d: TABLE_WRITE wrong len (68 instead of 132) -> BAD_LEN_OR_ADDR (0xE4)
  st = send_cmd(CMD_TABLE_WRITE, static_cast<uint16_t>(seq + 1), tbl_short);
  check(st.status == ST_BAD_LEN_OR_ADDR && st.last_seq == seq,
        "TABLE_WRITE len=68 rejected with BAD_LEN_OR_ADDR (0xE4)");

  // 3g: Truncated partial-bit frame -> BAD_LEN_OR_ADDR (0xE4)
  {
    auto partial = build_frame(CMD_HOLD_RESET, 0, 0, {});
    shift_user1(partial, 3, 0x05);
    st = read_user2();
    check(st.status == ST_BAD_LEN_OR_ADDR && st.last_seq == seq,
          "partial-bit frame rejected with BAD_LEN_OR_ADDR (0xE4)");
  }

  // Valid ROM_BEGIN for chunk CRC-32 & offset fault tests
  st = send_cmd(CMD_ROM_BEGIN, ++seq, begin_p);
  check(st.status == ST_OK && st.last_seq == seq, "ROM_BEGIN accepted for fault-chunk tests");

  // 3b: Corrupted frame CRC-32 on ROM_CHUNK -> BAD_CRC (0xE2), ZERO PSRAM corruption!
  std::vector<uint8_t> snap(mem + ROM_BASE, mem + ROM_BASE + 16);
  {
    std::vector<uint8_t> bad_chunk;
    put_u32le(bad_chunk, 0);
    for (int i = 0; i < 16; i++) bad_chunk.push_back(static_cast<uint8_t>(rom[i] ^ 0xFF));
    auto bf = build_frame(CMD_ROM_CHUNK, 0, static_cast<uint16_t>(seq + 1), bad_chunk);
    bf[12] ^= 0x01; // corrupt payload byte without recomputing frame CRC-32
    shift_user1(bf);
    st = read_user2();
    check(st.status == ST_BAD_CRC && st.last_seq == seq,
          "corrupted ROM_CHUNK CRC-32 rejected with BAD_CRC (0xE2)");
    check(std::memcmp(snap.data(), mem + ROM_BASE, 16) == 0,
          "corrupted ROM_CHUNK caused ZERO PSRAM corruption");
  }

  // 3d: ROM_CHUNK wrong offset & odd length -> BAD_LEN_OR_ADDR (0xE4)
  {
    std::vector<uint8_t> bad_off;
    put_u32le(bad_off, 16);
    bad_off.insert(bad_off.end(), rom.begin(), rom.begin() + 16);
    st = send_cmd(CMD_ROM_CHUNK, static_cast<uint16_t>(seq + 1), bad_off);
    check(st.status == ST_BAD_LEN_OR_ADDR && st.last_seq == seq,
          "ROM_CHUNK mismatched offset rejected with BAD_LEN_OR_ADDR (0xE4)");

    std::vector<uint8_t> odd_len;
    put_u32le(odd_len, 0);
    odd_len.insert(odd_len.end(), rom.begin(), rom.begin() + 3);
    st = send_cmd(CMD_ROM_CHUNK, static_cast<uint16_t>(seq + 1), odd_len);
    check(st.status == ST_BAD_LEN_OR_ADDR && st.last_seq == seq,
          "ROM_CHUNK odd length rejected with BAD_LEN_OR_ADDR (0xE4)");
  }

  // 3d: ROM_END before full ROM transferred -> BAD_LEN_OR_ADDR (0xE4)
  st = send_cmd(CMD_ROM_END, static_cast<uint16_t>(seq + 1), end_p);
  check(st.status == ST_BAD_LEN_OR_ADDR && st.last_seq == seq,
        "ROM_END with cursor < rom_len rejected with BAD_LEN_OR_ADDR (0xE4)");

  // 3d: Bad expected ROM CRC-32 detected on ROM_END -> BAD_CRC (0xE2), rom_valid stays 0
  {
    uint32_t wrong_crc = rom_crc ^ 0x12345678u;
    std::vector<uint8_t> bp;
    put_u32le(bp, static_cast<uint32_t>(rom.size()));
    put_u32le(bp, ROM_BASE);
    put_u32le(bp, wrong_crc);
    st = send_cmd(CMD_ROM_BEGIN, ++seq, bp);
    check(st.status == ST_OK, "ROM_BEGIN with wrong expected CRC accepted (verified at ROM_END)");
    for (size_t off = 0; off < rom.size(); ) {
      size_t n = std::min<size_t>(1020, rom.size() - off);
      std::vector<uint8_t> cp;
      put_u32le(cp, static_cast<uint32_t>(off));
      cp.insert(cp.end(), rom.begin() + static_cast<ptrdiff_t>(off),
                rom.begin() + static_cast<ptrdiff_t>(off + n));
      st = send_cmd(CMD_ROM_CHUNK, ++seq, cp);
      if (st.status != ST_OK) { check(false, "ROM_CHUNK in bad-CRC test"); break; }
      off += n;
    }
    std::vector<uint8_t> ep;
    put_u32le(ep, static_cast<uint32_t>(rom.size()));
    put_u32le(ep, wrong_crc);
    st = send_cmd(CMD_ROM_END, static_cast<uint16_t>(seq + 1), ep);
    check(st.status == ST_BAD_CRC && st.last_seq == seq && top->rom_valid == 0,
          "ROM_END detects mismatched running ROM CRC-32 with BAD_CRC (0xE2)");
  }

  // Re-send valid ROM_BEGIN/CHUNKs/END and BOOT with use_table=0 (3k)
  st = send_cmd(CMD_ROM_BEGIN, ++seq, begin_p);
  check(st.status == ST_OK, "ROM_BEGIN for use_table=0 test");
  for (size_t off = 0; off < rom.size(); ) {
    size_t n = std::min<size_t>(1020, rom.size() - off);
    std::vector<uint8_t> cp;
    put_u32le(cp, static_cast<uint32_t>(off));
    cp.insert(cp.end(), rom.begin() + static_cast<ptrdiff_t>(off),
              rom.begin() + static_cast<ptrdiff_t>(off + n));
    st = send_cmd(CMD_ROM_CHUNK, ++seq, cp);
    if (st.status != ST_OK) { check(false, "ROM_CHUNK in use_table=0 test"); break; }
    off += n;
  }
  st = send_cmd(CMD_ROM_END, ++seq, end_p);
  check(st.status == ST_OK, "ROM_END for use_table=0 test");

  al_writes.clear();
  uint64_t reqs_before = al_psram_reqs;
  st = send_cmd(CMD_BOOT, ++seq, {0x02 /* vcart_en=1, use_table=0 */});
  check(st.status == ST_OK && top->vcart_en == 1 && top->use_table == 0 && top->vcart_hold == 0,
        "BOOT(0x02) sets vcart_en=1, use_table=0, clears vcart_hold");
  xclk_run(200);
  check(top->al_done == 1 && top->al_loaded == 0 && top->al_err == 0 &&
        al_writes.empty() && al_psram_reqs == reqs_before,
        "BOOT(use_table=0) skips PSRAM read and emits 0 reg_we strobes");

  // 3h: Corrupted "LTBL" CRC-16 in PSRAM -> autoload aborts with 0 reg_we strobes
  al_writes.clear();
  mem[TABLE_ADDR + 12 + 10] ^= 0x01;
  top->al_en_ext = 1;
  top->al_start_ext = 1;
  xclk_run(1);
  guard = 0;
  while (!top->al_done && guard++ < 5000) xclk_run(1);
  check(top->al_done == 1 && top->al_err == 1 && top->al_loaded == 0 && al_writes.empty(),
        "corrupted LTBL CRC-16 aborts cleanly with err=1 and 0 reg_we strobes");
  mem[TABLE_ADDR + 12 + 10] ^= 0x01; // restore

  // 3i: Missing "LTBL" magic in PSRAM -> autoload aborts with 0 reg_we strobes
  al_writes.clear();
  mem[TABLE_ADDR] ^= 0xFF;
  top->al_en_ext = 1;
  top->al_start_ext = 1;
  xclk_run(1);
  guard = 0;
  while (!top->al_done && guard++ < 5000) xclk_run(1);
  check(top->al_done == 1 && top->al_err == 1 && top->al_loaded == 0 && al_writes.empty(),
        "missing LTBL magic aborts cleanly with err=1 and 0 reg_we strobes");
  mem[TABLE_ADDR] ^= 0xFF; // restore

  // 3j: External autoload disabled -> 0 PSRAM reads, 0 reg_we strobes
  al_writes.clear();
  reqs_before = al_psram_reqs;
  top->al_en_ext = 0;
  top->al_start_ext = 1;
  xclk_run(1);
  xclk_run(50);
  check(top->al_done == 1 && top->al_err == 0 && top->al_loaded == 0 &&
        al_writes.empty() && al_psram_reqs == reqs_before,
        "autoload disabled emits 0 PSRAM reads and 0 reg_we strobes");

  // Summary
  std::printf("TOTAL: %llu xclk cycles, %llu tck cycles, %d failures\n",
              static_cast<unsigned long long>(xclk_cycles),
              static_cast<unsigned long long>(tck_cycles), fails);
  top->final();
  delete top;
  return fails ? 1 : 0;
}
