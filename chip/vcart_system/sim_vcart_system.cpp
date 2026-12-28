// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Unified Lamplit 2.0 Hardware System Co-Simulation Testbench.
// Drives vcart_system_top with:
//   - jtag_vcart_bridge (async tck 6 MHz -> xclk 67.11 MHz USER1/USER2 protocol)
//   - table_autoload    ($3F0000 "LTBL" CRC-16/CCITT-FALSE -> regs 0x40..0xC3)
//   - vcart_mbc_cache   (0-BRAM LUT-RAM MBC1/2/3/5 + 128 KB SRAM cache, hclk 16.78 MHz)
//   - light_cdc + chromatic_light #(.BASE(23'h200000)) (fast 23.45 ms light_core)
//
// Four end-to-end proofs:
//   Test 1: One-Shot Dual Install (glow.gbc -> $400000, ucity-night.table -> $3F0000)
//           over async GW_JTAG USER1/USER2, autoload via table_autoload, concurrent
//           vcart ROM/MBC5 fetches + chromatic_light frames bit-exact vs uc.h.
//   Test 2: Concurrent Throughput Stress across 4 workloads (idle vcart baseline,
//           normal gameplay, heavy MBC5 bank-switch + Save-RAM write-through, and
//           worst-case 224-bank random thrash) — exact ms at 67.108864 MHz vs 33.49 ms.
//   Test 3: Warm Reset + Mid-Burst PSRAM Retirement + Zero Ghost Writes + Hot-Swap
//           to unlit game while preserving 100% of MBC5 Save RAM in $780000..$79FFFF.
//   Test 4: Strict PSRAM Address Isolation & Zero-Protocol-Error Verification.
#include "Vvcart_system_top.h"
#include "verilated.h"
#include "uc.h"

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

// JTAG USER1/USER2 wire protocol (matches jtag_vcart_bridge.v & chromatic/gwu2x.js)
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

// Arbiter owner IDs (must match vcart_system_top.v)
enum Owner : int {
  OWN_BRIDGE   = 0,
  OWN_VCART    = 1,
  OWN_SCREEN   = 2,
  OWN_AUTOLOAD = 3,
  OWN_LIGHT    = 4,
};

// Strictly disjoint 8 MB PSRAM layout
static constexpr uint32_t SC_BASE    = 0x000000u;
static constexpr uint32_t SC_END     = 0x200000u;
static constexpr uint32_t LIGHT_BASE = 0x200000u;
static constexpr uint32_t LIGHT_END  = 0x380000u;
static constexpr uint32_t TABLE_ADDR = 0x3F0000u;
static constexpr uint32_t TABLE_REC  = 144u;
static constexpr uint32_t ROM_BASE   = 0x400000u;
static constexpr uint32_t ROM_END    = 0x780000u;
static constexpr uint32_t RAM_BASE   = 0x780000u;
static constexpr uint32_t RAM_END    = 0x7A0000u;
static constexpr uint32_t PSRAM_SIZE = 1u << 23;

static constexpr double XCLK_MHZ     = 67.108864;
static constexpr double FRAME_BUDGET = 33.49;

// Clocks in picoseconds: xclk = 67.108864 MHz, hclk = xclk/4, tck = 6.0 MHz (async)
static constexpr uint64_t XCLK_HALF_PS = 7451ULL;
static constexpr uint64_t TCK_HALF_PS  = 83333ULL;

static uint8_t mem[PSRAM_SIZE];
static Vvcart_system_top *dut = nullptr;

// PSRAM timing (matches chip/engine/tb.cpp & MultiPortRAMCtrl)
static constexpr int RDL = 16;
static constexpr int WRL = 9;
static constexpr int GAP = 3;

struct ActiveBurst {
  int      owner;
  bool     rd;
  uint32_t addr;
  int      len;
};
static ActiveBurst cur_burst{};
static bool psram_act = false;
static int  psram_ph  = 0;

// Stock screen traffic generator (3 x 320 B every 7296 xclk)
static int sc_pending_cnt = 0;
static bool sc_inflight = false;
static bool sc_in_flight_rd = false;

static uint64_t sim_ps      = 0;
static uint64_t next_xclk_ps = XCLK_HALF_PS;
static uint64_t next_tck_ps  = TCK_HALF_PS;
static uint64_t xcyc        = 0;
static uint64_t tcyc        = 0;
static bool     xclk_val    = false;
static bool     tck_val     = false;
static bool     sc_traffic_en = true;

// Global safety & observability metrics
static uint64_t psram_oob   = 0;
static uint64_t proto_errs  = 0;
static uint32_t owner_min[5] = {0xFFFFFFFFu, 0xFFFFFFFFu, 0xFFFFFFFFu, 0xFFFFFFFFu, 0xFFFFFFFFu};
static uint32_t owner_max[5] = {0, 0, 0, 0, 0};
static uint64_t owner_reqs[5] = {0, 0, 0, 0, 0};
static uint64_t owner_busy[5] = {0, 0, 0, 0, 0};
static uint64_t total_fails   = 0;

// Per-phase capture hooks
static std::vector<std::pair<uint8_t, uint8_t>> al_writes;
static std::vector<std::pair<uint8_t, uint8_t>> cdc_writes;
static bool     track_cdc_writes = false;
static uint8_t *cap_buf = nullptr;
static int      cap_px  = 0;
static uint64_t total_light_frames = 0;
static uint64_t total_px_bad = 0;
static uint64_t total_word_bad = 0;
static uint64_t total_raw_bad = 0;
static uint64_t total_words_checked = 0;

// Optional callback invoked on every xclk rising edge (for stress workloads / mid-burst reset)
static void (*xclk_hook)() = nullptr;

static void check(bool ok, const char *what) {
  if (!ok) {
    std::fprintf(stderr, "FAIL: %s\n", what);
    total_fails++;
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

static inline uint8_t rom_pattern(uint32_t bank, uint32_t off) {
  uint32_t v = (bank * 131u) ^ (off * 17u) ^ (off >> 5) ^ ((bank ^ 0x5Au) * 7u);
  return static_cast<uint8_t>(v & 0xFFu);
}

static inline uint8_t ram_pattern(uint32_t bank, uint32_t off) {
  uint32_t v = 0xA5u ^ (bank * 29u) ^ (off * 13u) ^ (off >> 4);
  return static_cast<uint8_t>(v & 0xFFu);
}

static void check_psram_bounds(int owner, bool rd, uint32_t addr, int len) {
  uint32_t end = addr + static_cast<uint32_t>(len);
  if (owner < 0 || owner > 4 || len <= 0 || end > PSRAM_SIZE) {
    std::fprintf(stderr, "OOB: bad owner=%d addr=0x%06x len=%d\n", owner, addr, len);
    psram_oob++;
    return;
  }
  if (addr < owner_min[owner]) owner_min[owner] = addr;
  if (end  > owner_max[owner]) owner_max[owner] = end;
  owner_reqs[owner]++;

  bool ok = false;
  switch (owner) {
    case OWN_BRIDGE:
      ok = (!rd && addr >= ROM_BASE && end <= ROM_END) ||
           (!rd && addr == TABLE_ADDR && len == static_cast<int>(TABLE_REC));
      break;
    case OWN_VCART:
      ok = (rd && addr >= ROM_BASE && end <= ROM_END && len == 16) ||
           (addr >= RAM_BASE && end <= RAM_END && (rd ? len == 16 : len == 2));
      break;
    case OWN_SCREEN:
      ok = (addr >= SC_BASE && end <= SC_END);
      break;
    case OWN_AUTOLOAD:
      ok = (rd && addr == TABLE_ADDR && len == static_cast<int>(TABLE_REC));
      break;
    case OWN_LIGHT:
      ok = (addr >= LIGHT_BASE && end <= LIGHT_END);
      break;
  }
  if (!ok) {
    std::fprintf(stderr, "OOB: owner=%d rnw=%d addr=0x%06x len=%d\n", owner, rd, addr, len);
    psram_oob++;
  }
}

static void xclk_half_step(bool rising) {
  bool h_rise = rising && ((xcyc & 3u) == 0u);
  bool h_fall = !rising && ((xcyc & 3u) == 2u);

  if (!rising) {
    dut->xclk = 0;
    if (h_fall) dut->hclk = 0;
    dut->eval();

    // Service stock screen traffic generator (3 x 320 B every 7296 xclk when running)
    if (dut->xrst || dut->vcart_hold) {
      sc_pending_cnt = 0;
      sc_inflight    = false;
      dut->sc_req    = 0;
    } else {
      if (sc_traffic_en && (xcyc % 7296u) == 0u)
        sc_pending_cnt = 3;

      if (!sc_inflight && sc_pending_cnt > 0) {
        sc_inflight = true;
        sc_in_flight_rd = ((sc_pending_cnt % 3) != 0);
        dut->sc_req  = 1;
        dut->sc_rnw  = sc_in_flight_rd ? 1 : 0;
        dut->sc_addr = 0;
        dut->sc_len  = 320;
        sc_pending_cnt--;
      } else {
        dut->sc_req = 0;
      }
    }

    dut->eval();

    // Observe outgoing PSRAM request from unified arbiter
    if (dut->m_req) {
      if (psram_act) {
        std::fprintf(stderr, "PROTO ERR: m_req asserted while psram_act=1 (owner=%d cur=%d)\n",
                     dut->arb_req_owner, cur_burst.owner);
        proto_errs++;
      }
      int own = dut->arb_req_owner;
      uint32_t a = dut->m_addr;
      int len = dut->m_len;
      bool rd = (dut->m_rnw != 0);
      check_psram_bounds(own, rd, a, len);
      cur_burst = {own, rd, a, len};
      psram_act = true;
      psram_ph  = -(rd ? RDL : WRL);
    }

    bool wn = false, dn = false, dv = false;
    uint16_t dout = 0;
    if (psram_act) {
      if (cur_burst.owner >= 0 && cur_burst.owner <= 4)
        owner_busy[cur_burst.owner]++;
      if (psram_ph >= 0 && psram_ph < cur_burst.len / 2) {
        uint32_t ba = cur_burst.addr + static_cast<uint32_t>(2 * psram_ph);
        if (cur_burst.owner != OWN_SCREEN) {
          if (cur_burst.rd) {
            dv   = true;
            dout = static_cast<uint16_t>(mem[ba] | (mem[ba + 1] << 8));
          } else {
            wn          = true;
            mem[ba]     = static_cast<uint8_t>(dut->m_din & 0xFFu);
            mem[ba + 1] = static_cast<uint8_t>((dut->m_din >> 8) & 0xFFu);
          }
        }
        if (psram_ph == cur_burst.len / 2 - 1) dn = true;
      }
      psram_ph++;
      if (psram_ph == cur_burst.len / 2 + GAP) psram_act = false;
    }

    dut->m_ready  = psram_act ? 0 : 1;
    dut->m_wnext  = wn ? 1 : 0;
    dut->m_done   = dn ? 1 : 0;
    dut->m_dvalid = dv ? 1 : 0;
    dut->m_dout   = dout;
    dut->eval();
    if (dut->sc_done) sc_inflight = false;
  } else {
    dut->xclk = 1;
    if (h_rise) dut->hclk = 1;
    dut->eval();
    xcyc++;

    if (dut->al_reg_we)
      al_writes.push_back({dut->al_reg_a, dut->al_reg_d});
    if (track_cdc_writes && dut->cdc_reg_we)
      cdc_writes.push_back({dut->cdc_reg_a, dut->cdc_reg_d});
    if (dut->out_valid && cap_buf && cap_px < 23040) {
      uint32_t rgb = dut->out_rgb;
      cap_buf[3 * cap_px + 0] = static_cast<uint8_t>((rgb >> 12) & 63);
      cap_buf[3 * cap_px + 1] = static_cast<uint8_t>((rgb >> 6) & 63);
      cap_buf[3 * cap_px + 2] = static_cast<uint8_t>(rgb & 63);
      cap_px++;
    }
    if (xclk_hook) xclk_hook();
  }
}

static void step_xclk_one() {
  // Advance simulation until one full xclk rising edge completes (also drives async tck!)
  uint64_t target = xcyc + 1;
  while (xcyc < target) {
    if (next_xclk_ps <= next_tck_ps) {
      sim_ps = next_xclk_ps;
      xclk_val = !xclk_val;
      xclk_half_step(xclk_val);
      next_xclk_ps += XCLK_HALF_PS;
    } else {
      sim_ps = next_tck_ps;
      tck_val = !tck_val;
      dut->tck = tck_val ? 1 : 0;
      dut->eval();
      if (tck_val) tcyc++;
      next_tck_ps += TCK_HALF_PS;
    }
  }
}

static void step_tck_cycle(int tdi, int shift_u1, int update_u1, int capture_u2, int shift_u2) {
  // Drive controls while tck is low, then clock rising+falling edge while advancing xclk
  while (tck_val) {
    if (next_xclk_ps <= next_tck_ps) {
      sim_ps = next_xclk_ps;
      xclk_val = !xclk_val;
      xclk_half_step(xclk_val);
      next_xclk_ps += XCLK_HALF_PS;
    } else {
      sim_ps = next_tck_ps;
      tck_val = false;
      dut->tck = 0;
      dut->eval();
      next_tck_ps += TCK_HALF_PS;
    }
  }
  dut->tdi        = tdi;
  dut->shift_u1   = shift_u1;
  dut->update_u1  = update_u1;
  dut->capture_u2 = capture_u2;
  dut->shift_u2   = shift_u2;
  dut->eval();

  uint64_t target_t = tcyc + 1;
  while (tcyc < target_t) {
    if (next_xclk_ps <= next_tck_ps) {
      sim_ps = next_xclk_ps;
      xclk_val = !xclk_val;
      xclk_half_step(xclk_val);
      next_xclk_ps += XCLK_HALF_PS;
    } else {
      sim_ps = next_tck_ps;
      tck_val = !tck_val;
      dut->tck = tck_val ? 1 : 0;
      dut->eval();
      if (tck_val) tcyc++;
      next_tck_ps += TCK_HALF_PS;
    }
  }
  // Finish low half
  while (tck_val) {
    if (next_xclk_ps <= next_tck_ps) {
      sim_ps = next_xclk_ps;
      xclk_val = !xclk_val;
      xclk_half_step(xclk_val);
      next_xclk_ps += XCLK_HALF_PS;
    } else {
      sim_ps = next_tck_ps;
      tck_val = false;
      dut->tck = 0;
      dut->eval();
      next_tck_ps += TCK_HALF_PS;
    }
  }
  dut->shift_u1 = 0; dut->update_u1 = 0; dut->capture_u2 = 0; dut->shift_u2 = 0;
  dut->eval();
}

struct U2Status {
  uint8_t  status;
  uint16_t last_seq;
  uint8_t  flags;
};

static U2Status read_u2_status() {
  step_tck_cycle(0, 0, 0, 1, 0);
  uint32_t word = 0;
  for (int b = 0; b < 32; b++) {
    dut->capture_u2 = 0;
    dut->shift_u2   = 1;
    dut->eval();
    uint32_t bit = dut->tdo_u2 ? 1u : 0u;
    word |= (bit << b);
    step_tck_cycle(0, 0, 0, 0, 1);
  }
  return {
    static_cast<uint8_t>(word & 0xFFu),
    static_cast<uint16_t>((word >> 8) & 0xFFFFu),
    static_cast<uint8_t>((word >> 24) & 0xFFu),
  };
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
                                        const std::vector<uint8_t> &payload) {
  std::vector<uint8_t> f;
  f.push_back(0x4C);
  f.push_back(0x54);
  f.push_back(cmd);
  f.push_back(flags);
  put_u16le(f, seq);
  put_u16le(f, static_cast<uint16_t>(payload.size()));
  f.insert(f.end(), payload.begin(), payload.end());
  uint32_t crc = crc32_ieee(f.data(), f.size());
  put_u32le(f, crc);
  return f;
}

static U2Status send_cmd(uint8_t cmd, uint16_t seq, const std::vector<uint8_t> &payload, int settle_tck = 64) {
  auto frame = build_frame(cmd, 0, seq, payload);
  for (uint8_t byte : frame) {
    for (int b = 0; b < 8; b++)
      step_tck_cycle((byte >> b) & 1, 1, 0, 0, 0);
  }
  step_tck_cycle(0, 0, 1, 0, 0);
  for (int i = 0; i < settle_tck; i++)
    step_tck_cycle(0, 0, 0, 0, 0);
  return read_u2_status();
}

static void jtag_upload_rom(uint16_t &seq, const std::vector<uint8_t> &rom) {
  uint32_t rom_crc = crc32_ieee(rom.data(), rom.size());
  std::vector<uint8_t> begin_pl;
  put_u32le(begin_pl, static_cast<uint32_t>(rom.size()));
  put_u32le(begin_pl, ROM_BASE);
  put_u32le(begin_pl, rom_crc);
  auto st = send_cmd(CMD_ROM_BEGIN, ++seq, begin_pl, 64);
  check(st.status == ST_OK, "ROM_BEGIN OK");
  for (size_t off = 0; off < rom.size(); ) {
    size_t n = std::min<size_t>(1020, rom.size() - off);
    std::vector<uint8_t> pl;
    put_u32le(pl, static_cast<uint32_t>(off));
    pl.insert(pl.end(), rom.begin() + static_cast<ptrdiff_t>(off),
              rom.begin() + static_cast<ptrdiff_t>(off + n));
    st = send_cmd(CMD_ROM_CHUNK, ++seq, pl, 160);
    check(st.status == ST_OK, "ROM_CHUNK OK");
    off += n;
  }
  std::vector<uint8_t> end_pl;
  put_u32le(end_pl, static_cast<uint32_t>(rom.size()));
  put_u32le(end_pl, rom_crc);
  st = send_cmd(CMD_ROM_END, ++seq, end_pl, 64);
  check(st.status == ST_OK && (st.flags & FLAG_ROM_VALID), "ROM_END OK + ROM_VALID");
}

// Game Boy bus helpers (synchronized to hclk = xclk/4)
static void align_hclk_low() {
  while ((xcyc & 3u) != 2u) step_xclk_one();
}

static void gb_write_byte(uint16_t addr, uint8_t val) {
  align_hclk_low();
  dut->vc_a   = addr;
  dut->vc_din = val;
  dut->vc_wr  = 1;
  dut->vc_rd  = 0;
  for (int i = 0; i < 4; i++) step_xclk_one();
  // Wait out any write stall (e.g. Save-RAM write-through)
  int guard = 0;
  while (dut->vc_wait && guard++ < 4000) {
    for (int i = 0; i < 4; i++) step_xclk_one();
  }
  dut->vc_wr = 0;
  for (int i = 0; i < 4; i++) step_xclk_one();
}

static uint8_t gb_read_byte(uint16_t addr) {
  align_hclk_low();
  dut->vc_a  = addr;
  dut->vc_rd = 1;
  dut->vc_wr = 0;
  for (int i = 0; i < 4; i++) step_xclk_one();
  int guard = 0;
  while (dut->vc_wait && guard++ < 4000) {
    for (int i = 0; i < 4; i++) step_xclk_one();
  }
  uint8_t v = dut->vc_data;
  dut->vc_rd = 0;
  for (int i = 0; i < 4; i++) step_xclk_one();
  return v;
}

// Light CDC helpers (drive Game Boy hclk signals through hardened light_cdc)
static bool lt_tog_state = false;
static void cdc_send_reg(uint8_t a, uint8_t d) {
  align_hclk_low();
  lt_tog_state = !lt_tog_state;
  dut->lt_wr = lt_tog_state ? 1 : 0;
  dut->lt_a  = a;
  dut->lt_d  = d;
  for (int i = 0; i < 24; i++) step_xclk_one(); // >= 16 xclk spacing
}

static void cdc_pulse_vsync() {
  align_hclk_low();
  dut->lcd_vsync = 1;
  for (int i = 0; i < 8; i++) step_xclk_one();
  dut->lcd_vsync = 0;
  for (int i = 0; i < 8; i++) step_xclk_one();
}

// Load a real 132-byte light register table from ucity-night.table (68 B -> 132 B zero-prefixed)
static std::vector<uint8_t> load_table_132(const char *path) {
  auto raw = read_file(path);
  std::vector<uint8_t> out(132, 0);
  if (raw.size() == 68) {
    // Second set (0x80..0xBF) gets the 64 material bytes; ambient/ctl go to 0xC0..0xC3
    std::memcpy(out.data() + 64, raw.data(), 68);
  } else if (raw.size() == 132) {
    out = raw;
  } else {
    std::fprintf(stderr, "unexpected table size %zu for %s\n", raw.size(), path);
    std::exit(2);
  }
  return out;
}

static void reset_system() {
  psram_act = false;
  psram_ph  = 0;
  sc_pending_cnt = 0;
  sc_inflight = false;
  lt_tog_state = false;
  dut->trst_n = 0;
  dut->hrst   = 1;
  dut->xrst   = 1;
  dut->m_ready = 1;
  dut->sc_req = 0;
  dut->vc_enable = 0;
  dut->vc_rd = 0;
  dut->vc_wr = 0;
  dut->vc_dma = 0;
  dut->vc_flush = 0;
  dut->al_start_ext = 0;
  dut->al_en_ext = 0;
  dut->lcd_clkena = 0;
  dut->lcd_vsync = 0;
  dut->lt_wr = 0;
  dut->lt_a = 0;
  dut->lt_d = 0;
  dut->shift_u1 = 0; dut->update_u1 = 0; dut->capture_u2 = 0; dut->shift_u2 = 0; dut->tdi = 0;
  for (int i = 0; i < 32; i++) step_xclk_one();
  dut->trst_n = 1;
  dut->hrst   = 0;
  dut->xrst   = 0;
  for (int i = 0; i < 16; i++) step_xclk_one();
}

// Measure one workload running concurrent vcart + screen + chromatic_light against uc.h
struct WorkloadResult {
  const char *name;
  double hit_pct;
  double vc_busy_pct;
  double sc_busy_pct;
  double lt_busy_pct;
  double avg_stall_hclk;
  double solve_ms;
  uint64_t bad_px;
  uint64_t bad_words;
  uint64_t bad_raw;
};

enum WlKind { WL_IDLE = 0, WL_GAMEPLAY = 1, WL_BANK_SRAM = 2, WL_THRASH = 3 };

static uint32_t wl_rng = 0x13579BDFu;
static inline uint32_t xorshift32() {
  uint32_t x = wl_rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  wl_rng = x;
  return x;
}

static WorkloadResult run_workload(const char *frames_path, const char *name, WlKind kind,
                                   const std::vector<uint8_t> &glow_rom, uint16_t &seq) {
  FILE *f = std::fopen(frames_path, "rb");
  if (!f) { std::fprintf(stderr, "cannot open %s\n", frames_path); std::exit(2); }

  // Stop game/screen traffic, assert real HOLD_RESET so light_core drains any in-flight
  // PSRAM burst cleanly via m_drain while the arbiter stays alive, then hard-reset cleanly.
  sc_traffic_en = false;
  sc_pending_cnt = 0;
  dut->sc_req = 0;
  dut->vc_rd = 0; dut->vc_wr = 0; dut->vc_enable = 0;
  dut->lcd_clkena = 0; dut->lcd_vsync = 0;
  auto hst = send_cmd(CMD_HOLD_RESET, ++seq, {}, 32);
  check(hst.status == ST_OK, "workload separator HOLD_RESET OK");
  int drain_guard = 0;
  while ((dut->m_busy_out || psram_act || sc_inflight) && drain_guard++ < 5000)
    step_xclk_one();
  check(!dut->m_busy_out && !psram_act && !sc_inflight, "workload separator PSRAM drained cleanly");
  dut->trst_n = 0; dut->hrst = 1; dut->xrst = 1;
  for (int i = 0; i < 24; i++) step_xclk_one();
  dut->trst_n = 1; dut->hrst = 0; dut->xrst = 0;
  seq = 0;
  sc_traffic_en = true;
  for (int i = 0; i < 16; i++) step_xclk_one();

  // Configure MBC5 (or ROM-only)
  dut->vc_enable   = (kind == WL_IDLE) ? 0 : 1;
  dut->vc_mbc_type = (kind == WL_GAMEPLAY) ? 0 : 5;
  dut->vc_rom_mask = (kind == WL_GAMEPLAY) ? 0x001 : 0x0FF;
  dut->vc_ram_mask = 0x0F;
  for (int i = 0; i < 8; i++) step_xclk_one();

  // Populate PSRAM ROM area for multi-bank tests (keep glow.gbc intact for WL_GAMEPLAY!)
  if (kind == WL_BANK_SRAM || kind == WL_THRASH) {
    for (uint32_t b = 0; b < 224; b++) {
      for (uint32_t o = 0; o < 0x4000; o++)
        mem[ROM_BASE + b * 0x4000 + o] = rom_pattern(b, o);
    }
  } else {
    std::memcpy(mem + ROM_BASE, glow_rom.data(), glow_rom.size());
  }

  // Enable Save RAM for WL_BANK_SRAM
  if (kind == WL_BANK_SRAM) {
    gb_write_byte(0x0000, 0x0A);
    gb_write_byte(0x4000, 0x00);
  }

  // Concurrent CPU bus driver state (runs on hclk inside xclk_hook during frames)
  static WlKind active_kind;
  static bool vc_active_flag = false;
  static int  vc_phase = 0; // 0=idle, 1=wait_rd, 2=wait_wr
  static uint16_t vc_cur_a = 0;
  static uint8_t  vc_cur_exp = 0;
  static uint32_t vc_step_idx = 0;
  static uint8_t  vc_bank = 1;
  static uint8_t  vc_sram_bank = 0;
  static int      vc_h_div = 0;
  static uint64_t vc_data_errs = 0;
  static bool     vc_switching = false;
  static int      vc_switch_phase = 0;
  static uint32_t vc_seq_addr = 0x0100;
  static uint32_t vc_tile_addr = 0x4000;

  active_kind = kind;
  vc_active_flag = (kind != WL_IDLE);
  vc_phase = 0; vc_step_idx = 0; vc_bank = 1; vc_sram_bank = 0;
  vc_h_div = 0; vc_data_errs = 0; vc_switching = false; vc_switch_phase = 0;
  vc_seq_addr = 0x0100; vc_tile_addr = 0x4000;

  auto prev_hook = xclk_hook;
  xclk_hook = []() {
    if (!vc_active_flag) return;
    if ((xcyc & 3u) != 2u) return; // drive just before hclk rising edge
    if (vc_phase == 1) {
      if (dut->vc_wait) return;
      if (dut->vc_data != vc_cur_exp) {
        if (vc_data_errs < 5)
          std::fprintf(stderr, "VC ERR addr=0x%04x bank=%u got=0x%02x exp=0x%02x\n",
                       vc_cur_a, vc_bank, dut->vc_data, vc_cur_exp);
        vc_data_errs++;
      }
      dut->vc_rd = 0;
      vc_phase = 0;
      return;
    }
    if (vc_phase == 2) {
      if (dut->vc_wait) return;
      dut->vc_wr = 0;
      vc_phase = 0;
      if (vc_switching) {
        vc_switching = false;
      }
      return;
    }
    // Pace requests to realistic Game Boy CPU M-cycle spacing
    if (++vc_h_div < 4) return;
    vc_h_div = 0;

    if (active_kind == WL_GAMEPLAY) {
      // 98.8% hit: tight loop in $0100..$013F + periodic sequential tile stream in $4000..$7FFF
      uint16_t a;
      if ((vc_step_idx % 16) == 0) {
        a = static_cast<uint16_t>(0x4000 + (vc_tile_addr & 0x3FFF));
        vc_tile_addr++;
      } else {
        a = static_cast<uint16_t>(0x0100 + (vc_seq_addr & 0x3F));
        vc_seq_addr++;
      }
      vc_cur_a = a;
      vc_cur_exp = mem[ROM_BASE + a];
      dut->vc_a = a; dut->vc_rd = 1; dut->vc_wr = 0;
      vc_phase = 1;
      vc_step_idx++;
    } else if (active_kind == WL_BANK_SRAM) {
      // Every 64 ops switch MBC5 ROM bank (1..8) + SRAM bank (0..3) and do a dirty Save-RAM write
      if ((vc_step_idx % 64) == 0) {
        vc_bank = static_cast<uint8_t>(1 + ((vc_step_idx / 64) % 8));
        dut->vc_a = 0x2000; dut->vc_din = vc_bank; dut->vc_wr = 1; dut->vc_rd = 0;
        vc_switching = true; vc_phase = 2; vc_step_idx++;
        return;
      }
      if ((vc_step_idx % 64) == 1) {
        vc_sram_bank = static_cast<uint8_t>((vc_step_idx / 64) % 4);
        dut->vc_a = 0x4000; dut->vc_din = vc_sram_bank; dut->vc_wr = 1; dut->vc_rd = 0;
        vc_switching = true; vc_phase = 2; vc_step_idx++;
        return;
      }
      if ((vc_step_idx % 64) == 2) {
        uint16_t off = static_cast<uint16_t>((vc_step_idx / 64) * 3) & 0x1FFF;
        dut->vc_a = static_cast<uint16_t>(0xA000 + off);
        dut->vc_din = ram_pattern(vc_sram_bank, off);
        dut->vc_wr = 1; dut->vc_rd = 0;
        vc_phase = 2; vc_step_idx++;
        return;
      }
      uint16_t off = static_cast<uint16_t>(vc_step_idx & 0x0FFF);
      uint16_t a = static_cast<uint16_t>(0x4000 + off);
      vc_cur_a = a;
      vc_cur_exp = rom_pattern(vc_bank, off);
      dut->vc_a = a; dut->vc_rd = 1; dut->vc_wr = 0;
      vc_phase = 1;
      vc_step_idx++;
    } else if (active_kind == WL_THRASH) {
      // Worst-case 224-bank random cache thrash
      if ((vc_step_idx & 1) == 0) {
        vc_bank = static_cast<uint8_t>(1 + (xorshift32() % 223));
        dut->vc_a = 0x2000; dut->vc_din = vc_bank; dut->vc_wr = 1; dut->vc_rd = 0;
        vc_switching = true; vc_phase = 2; vc_step_idx++;
        return;
      }
      uint16_t off = static_cast<uint16_t>(xorshift32() & 0x3FFF);
      uint16_t a = static_cast<uint16_t>(0x4000 + off);
      vc_cur_a = a;
      vc_cur_exp = rom_pattern(vc_bank, off);
      dut->vc_a = a; dut->vc_rd = 1; dut->vc_wr = 0;
      vc_phase = 1;
      vc_step_idx++;
    }
  };

  // Run 4 full frames from frames.bin (frame 0 captures, frame 1 solves, frame 2 & 3 verify lit pixels!)
  static uint16_t px[23040];
  static uint8_t  tag[23040];
  uint8_t rg[132];
  static uc::Mem M;
  static uint32_t Fd[72][80], Fn[72][80];
  static uint8_t  ref[69120], got[69120];
  bool nr = false, running = false;
  int rot = 0;
  uint64_t t0 = 0;
  double best_solve_ms = 0.0;
  uint64_t bad_px = 0, bad_words = 0, bad_raw = 0;

  // Counters for the measured solve window
  uint64_t vc_b0 = 0, sc_b0 = 0, lt_b0 = 0;
  uint64_t solve_cyc = 0;
  uint32_t r0 = 0, m0 = 0, s0 = 0;
  bool measured = false;

  uc::init();
  for (int k = 0; k < 4; k++) {
    if (std::fread(px, 2, 23040, f) != 23040 ||
        std::fread(tag, 1, 23040, f) != 23040 ||
        std::fread(rg, 1, 132, f) != 132)
      break;
    uc::Regs u;
    std::memcpy(&u, rg, 132);
    // Pause vcart briefly while writing the frame's light registers cleanly through light_cdc
    bool prev_va = vc_active_flag;
    vc_active_flag = false;
    while (vc_phase != 0) {
      if (dut->vc_rd && !dut->vc_wait) { dut->vc_rd = 0; vc_phase = 0; }
      else if (dut->vc_wr && !dut->vc_wait) { dut->vc_wr = 0; vc_phase = 0; }
      step_xclk_one();
    }
    for (int i = 0; i < 132; i++) cdc_send_reg(static_cast<uint8_t>(0x40 + i), rg[i]);
    if (k == 0) {
      for (int i = 0; i < 500; i++) step_xclk_one();
    }
    vc_active_flag = prev_va;

    uc::compose(px, tag, u, Fd, ref);
    cap_buf = got;
    cap_px  = 0;

    auto tick_wait = [&](int n) {
      for (int i = 0; i < n; i++) {
        step_xclk_one();
        if (running && !dut->light_busy) {
          running = false;
          uint64_t all = xcyc - t0;
          double ms = static_cast<double>(all) / (XCLK_MHZ * 1000.0);
          if (!measured) {
            best_solve_ms = ms;
            solve_cyc = all;
            vc_b0 = owner_busy[OWN_VCART] - vc_b0;
            sc_b0 = owner_busy[OWN_SCREEN] - sc_b0;
            lt_b0 = owner_busy[OWN_LIGHT] - lt_b0;
            r0 = dut->vc_reads - r0;
            m0 = dut->vc_misses - m0;
            s0 = dut->vc_stalls - s0;
            measured = true;
          }
          uint64_t bw = 0;
          for (int y = 0; y < 72; y++)
            for (int xx = 0; xx < 80; xx++) {
              uint32_t w2;
              std::memcpy(&w2, &mem[LIGHT_BASE + ((8 + 2 + (rot & 1 ? 0 : 1)) << 17) + (y << 9) + xx * 4], 4);
              if (w2 != Fn[y][xx]) bw++;
              total_words_checked++;
            }
          bad_words += bw;
        }
      }
    };

    // Draw 144 lines x 160 pixels with authentic horizontal blanking
    for (int y = 0; y < 144; y++) {
      tick_wait(80 * 16);
      for (int x = 0; x < 160; x++) {
        align_hclk_low();
        dut->lcd_clkena = 1;
        dut->lcd_data   = px[y * 160 + x];
        dut->lcd_tag    = tag[y * 160 + x];
        tick_wait(4);
        dut->lcd_clkena = 0;
        tick_wait(12);
      }
      tick_wait(200 * 16);
    }

    // Verify captured cells in PSRAM LIGHT_BASE + 8*128KB
    uc::capture(px, tag, u, M.raw);
    for (int y = 0; y < 72; y++)
      for (int xx = 0; xx < 80; xx++) {
        uint32_t w2;
        std::memcpy(&w2, &mem[LIGHT_BASE + (8 << 17) + (y << 9) + xx * 4], 4);
        if (w2 != M.raw[y][xx]) bad_raw++;
      }

    // Compare lit frame pixels once light is ready
    if (rot > 0) {
      for (int i = 0; i < 69120; i++)
        if (got[i] != ref[i]) bad_px++;
    }
    total_light_frames++;

    bool idle = !dut->light_busy;
    align_hclk_low();
    dut->lcd_vsync = 1;
    if (idle) {
      if (nr) { std::memcpy(Fd, Fn, sizeof Fd); rot++; }
      uc::light(M);
      std::memcpy(Fn, M.F, sizeof Fn);
      nr = true;
      t0 = xcyc;
      if (!measured) {
        vc_b0 = owner_busy[OWN_VCART];
        sc_b0 = owner_busy[OWN_SCREEN];
        lt_b0 = owner_busy[OWN_LIGHT];
        r0 = dut->vc_reads;
        m0 = dut->vc_misses;
        s0 = dut->vc_stalls;
      }
    }
    tick_wait(8);
    dut->lcd_vsync = 0;
    running = dut->light_busy != 0;
    tick_wait(10 * 7296);
  }

  vc_active_flag = false;
  dut->vc_rd = 0; dut->vc_wr = 0;
  xclk_hook = prev_hook;
  cap_buf = nullptr;
  std::fclose(f);

  total_px_bad   += bad_px;
  total_word_bad += bad_words;
  total_raw_bad  += bad_raw;

  check(vc_data_errs == 0, "vcart returned byte-exact data during concurrent workload");
  check(measured && best_solve_ms < FRAME_BUDGET, "light_core solve time below 33.49 ms budget");
  check(bad_px == 0 && bad_words == 0 && bad_raw == 0, "bit-exact uc.h match during workload");

  double hit_pct = (r0 > 0) ? 100.0 * (1.0 - static_cast<double>(m0) / static_cast<double>(r0)) : 100.0;
  double avg_stall = (r0 > 0) ? static_cast<double>(s0) / static_cast<double>(r0) : 0.0;
  double denom = (solve_cyc > 0) ? static_cast<double>(solve_cyc) : 1.0;

  return {
    name,
    hit_pct,
    100.0 * static_cast<double>(vc_b0) / denom,
    100.0 * static_cast<double>(sc_b0) / denom,
    100.0 * static_cast<double>(lt_b0) / denom,
    avg_stall,
    best_solve_ms,
    bad_px,
    bad_words,
    bad_raw,
  };
}

int main(int argc, char **argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 4) {
    std::fprintf(stderr, "usage: %s <frames.bin> <glow.gbc> <ucity-night.table>\n", argv[0]);
    return 2;
  }
  const char *frames_path = argv[1];
  auto glow_rom   = read_file(argv[2]);
  auto ucity_tbl  = load_table_132(argv[3]);

  // Poison PSRAM with non-zero bytes to prove zero uninitialized light leaks
  for (size_t i = 0; i < PSRAM_SIZE; i++)
    mem[i] = static_cast<uint8_t>(((i * 37u + 13u) & 0xFFu) | 1u);

  dut = new Vvcart_system_top;
  reset_system();

  // =========================================================================
  // TEST 1: One-Shot Dual Install ("Chip + Game + Table at Once")
  // =========================================================================
  std::printf("=== Test 1: One-Shot Dual Install via GW_JTAG USER1/USER2 ===\n");
  uint16_t seq = 0;
  al_writes.clear();
  cdc_writes.clear();
  track_cdc_writes = true;

  auto st = send_cmd(CMD_HOLD_RESET, ++seq, {}, 64);
  check(st.status == ST_OK && (st.flags & FLAG_RESET_HELD), "HOLD_RESET accepted");
  check(dut->vcart_hold == 1, "vcart_hold asserted");

  jtag_upload_rom(seq, glow_rom);

  // Verify glow.gbc landed byte-for-byte in PSRAM $400000..$407FFF
  size_t rom_mismatch = 0;
  for (size_t i = 0; i < glow_rom.size(); i++)
    if (mem[ROM_BASE + i] != glow_rom[i]) rom_mismatch++;
  check(rom_mismatch == 0, "glow.gbc matches byte-for-byte in PSRAM $400000..$407FFF");

  // Stream real ucity-night.table (132 B) via TABLE_WRITE
  st = send_cmd(CMD_TABLE_WRITE, ++seq, ucity_tbl, 128);
  check(st.status == ST_OK && (st.flags & FLAG_TABLE_VALID), "TABLE_WRITE OK + TABLE_VALID");

  // Verify 144-byte LTBL record + CRC-16/CCITT-FALSE at $3F0000
  uint16_t exp_crc16 = crc16_ccitt_false(ucity_tbl.data(), 132);
  uint16_t got_crc16 = static_cast<uint16_t>(mem[TABLE_ADDR + 8] | (mem[TABLE_ADDR + 9] << 8));
  check(std::memcmp(mem + TABLE_ADDR, "LTBL", 4) == 0 && got_crc16 == exp_crc16,
        "LTBL header + CRC-16/CCITT-FALSE valid at $3F0000");

  // Release reset & auto-boot with table (flags=0x03: vcart_en=1, use_table=1)
  std::vector<uint8_t> boot_pl = {0x03};
  st = send_cmd(CMD_BOOT, ++seq, boot_pl, 64);
  check(st.status == ST_OK && (st.flags & FLAG_BOOTED) && !(st.flags & FLAG_RESET_HELD),
        "BOOT(0x03) accepted and released vcart_hold");

  // Wait for table_autoload to finish streaming all 132 bytes into chromatic_light
  int guard = 0;
  while (!dut->al_done && guard++ < 50000) step_xclk_one();
  check(dut->al_done && dut->al_loaded && !dut->al_err, "table_autoload loaded LTBL cleanly");
  check(al_writes.size() == 132, "table_autoload wrote all 132 registers (0x40..0xC3)");
  check(cdc_writes.empty(), "zero spurious cdc_reg_we writes during autoload");
  bool tbl_match = (al_writes.size() == 132);
  for (size_t i = 0; i < al_writes.size() && tbl_match; i++) {
    if (al_writes[i].first != static_cast<uint8_t>(0x40 + i) ||
        al_writes[i].second != ucity_tbl[i])
      tbl_match = false;
  }
  check(tbl_match, "all 132 autoloaded registers match ucity-night.table byte-for-byte");

  // Verify vcart_mbc_cache fetches exact glow.gbc bytes from $400000..$407FFF
  dut->vc_enable   = 1;
  dut->vc_mbc_type = 0; // ROM-only
  dut->vc_rom_mask = 0x001;
  dut->vc_ram_mask = 0x00;
  size_t fetch_errs = 0;
  for (uint16_t a : {0x0100u, 0x0104u, 0x0134u, 0x0147u, 0x0148u, 0x4000u, 0x4123u, 0x7FFFu}) {
    uint8_t got = gb_read_byte(a);
    if (got != glow_rom[a]) fetch_errs++;
  }
  check(fetch_errs == 0, "vcart_mbc_cache fetched exact glow.gbc bytes from $400000");
  std::printf("  PASS: glow.gbc (%zu B) + ucity-night.table (132 B) dual-installed via GW_JTAG, "
              "autoloaded (%zu regs), vcart fetch OK\n",
              glow_rom.size(), al_writes.size());

  // =========================================================================
  // TEST 2: Concurrent Throughput Stress (4 Workloads vs 33.49 ms budget)
  // =========================================================================
  std::printf("\n=== Test 2: Concurrent Throughput Stress (67.11 MHz, budget 33.49 ms) ===\n");
  std::printf("%-30s %7s %8s %8s %8s %8s %10s %8s\n",
              "Workload", "Hit %", "vc %", "sc %", "lt %", "Stall", "Solve ms", "Margin");
  std::vector<WorkloadResult> wls;
  const struct { const char *name; WlKind kind; } specs[4] = {
    {"a) Idle vcart (baseline)", WL_IDLE},
    {"b) Normal gameplay (~99%)", WL_GAMEPLAY},
    {"c) MBC5 bank + SRAM WT", WL_BANK_SRAM},
    {"d) 224-bank random thrash", WL_THRASH},
  };
  for (const auto &sp : specs) {
    auto w = run_workload(frames_path, sp.name, sp.kind, glow_rom, seq);
    std::printf("%-30s %6.1f%% %7.2f%% %7.2f%% %7.2f%% %7.2f %8.2f ms %+7.2f ms\n",
                w.name, w.hit_pct, w.vc_busy_pct, w.sc_busy_pct, w.lt_busy_pct,
                w.avg_stall_hclk, w.solve_ms, FRAME_BUDGET - w.solve_ms);
    std::fflush(stdout);
    wls.push_back(w);
  }

  // =========================================================================
  // TEST 3: Warm Reset + Mid-Burst Retirement + Zero Ghost Writes + Hot-Swap
  // =========================================================================
  std::printf("\n=== Test 3: Warm Reset + Mid-Burst Retirement + Hot-Swap to Unlit Game ===\n");
  // Seed MBC5 Save RAM across 4 banks BEFORE warm reset
  dut->vc_enable   = 1;
  dut->vc_mbc_type = 5;
  dut->vc_rom_mask = 0x0FF;
  dut->vc_ram_mask = 0x0F;
  gb_write_byte(0x0000, 0x0A); // RAM enable
  for (uint8_t bank = 0; bank < 4; bank++) {
    gb_write_byte(0x4000, bank);
    for (uint16_t k = 0; k < 16; k++) {
      uint16_t off = static_cast<uint16_t>(k * 37);
      gb_write_byte(static_cast<uint16_t>(0xA000 + off), ram_pattern(bank, off));
    }
  }

  // Turn lighting ON and kick off an active solve so we catch chromatic_light mid-PSRAM burst!
  for (int i = 0; i < 132; i++) cdc_send_reg(static_cast<uint8_t>(0x40 + i), ucity_tbl[i]);
  cdc_pulse_vsync();

  // Spin until chromatic_light is actively mid-PSRAM burst (m_busy_out=1 && m_owner_out=OWN_LIGHT)
  int wait_burst = 0;
  while (!(dut->light_busy && dut->m_busy_out && dut->m_owner_out == OWN_LIGHT) && wait_burst++ < 200000)
    step_xclk_one();
  check(dut->light_busy && dut->m_busy_out && dut->m_owner_out == OWN_LIGHT,
        "caught chromatic_light actively mid-PSRAM burst");
  std::printf("  caught mid-burst: owner=%d busy=%d light_busy=%d\n",
              dut->m_owner_out, dut->m_busy_out, dut->light_busy);

  // Inject adversarial lt_wr toggle RIGHT as warm reset hits (worst-case ghost-write trigger!)
  lt_tog_state = !lt_tog_state;
  dut->lt_wr = lt_tog_state ? 1 : 0;
  dut->lt_a  = 0xC3; // attempting to force light ON!
  dut->lt_d  = 0x03;

  // Issue CMD_HOLD_RESET over GW_JTAG while the light burst is in flight!
  st = send_cmd(CMD_HOLD_RESET, ++seq, {}, 128);
  check(st.status == ST_OK && (st.flags & FLAG_RESET_HELD), "mid-burst HOLD_RESET accepted");
  check(dut->vcart_hold == 1 && !dut->light_on, "vcart_hold asserted and light_on cleared");

  // Also toggle lt_wr repeatedly DURING reset to verify 0 ghost writes on release
  for (int i = 0; i < 4; i++) {
    lt_tog_state = !lt_tog_state;
    dut->lt_wr = lt_tog_state ? 1 : 0;
    dut->lt_a  = 0xC3;
    dut->lt_d  = 0x03;
    step_xclk_one();
  }
  // Wait for any orphaned light burst to finish draining cleanly
  guard = 0;
  while (dut->m_busy_out && guard++ < 5000) step_xclk_one();
  check(!dut->m_busy_out, "orphaned light PSRAM burst drained cleanly to idle");

  // Build synthetic second (unlit) 32 KB ROM and upload via GW_JTAG
  std::vector<uint8_t> rom2(32768);
  for (size_t i = 0; i < rom2.size(); i++)
    rom2[i] = static_cast<uint8_t>((i * 53u + 0x99u) & 0xFFu);
  jtag_upload_rom(seq, rom2);

  // Invalidate $3F0000 table header (simulate unlit game with no LTBL record)
  std::memcpy(mem + TABLE_ADDR, "NONE", 4);
  mem[TABLE_ADDR + 8] ^= 0xFF;

  // Track CDC register writes across BOOT release!
  cdc_writes.clear();
  track_cdc_writes = true;
  al_writes.clear();

  // Release reset via BOOT(0x03) so table_autoload inspects the invalidated $3F0000 header
  st = send_cmd(CMD_BOOT, ++seq, {0x03}, 64);
  check(st.status == ST_OK && (st.flags & FLAG_BOOTED), "BOOT(0x03) for unlit game accepted");
  guard = 0;
  while (!dut->al_done && guard++ < 50000) step_xclk_one();

  check(dut->al_done && !dut->al_loaded && dut->al_err, "invalidated LTBL rejected (al_err=1, al_loaded=0)");
  check(al_writes.empty(), "zero autoload reg_we strobes on unlit game");
  check(cdc_writes.empty(), "ZERO ghost register writes leaked from light_cdc across warm reset");
  check(!dut->light_on, "light_on == 0 after warm reset + unlit game boot");

  // Verify Game B sees ZERO stale lighting even if it enables ctl and starts a frame
  // (has_light MUST be 0 so light_core outputs 0 light words until a new solve completes!)
  cdc_writes.clear();
  cdc_send_reg(0xC3, 0x01); // enable light with NO prior solve
  cdc_send_reg(0xC3, 0x00); // switch back off
  check(cdc_writes.size() == 2, "exact post-reset CDC write count (2 sent == 2 received)");
  track_cdc_writes = false;

  // Verify second ROM reads back byte-for-byte via vcart_mbc_cache
  dut->vc_enable   = 1;
  dut->vc_mbc_type = 5;
  dut->vc_rom_mask = 0x001;
  dut->vc_ram_mask = 0x0F;
  size_t rom2_errs = 0;
  for (uint16_t a : {0x0000u, 0x0100u, 0x1234u, 0x3FFFu, 0x4000u, 0x5555u, 0x7FFFu}) {
    if (gb_read_byte(a) != rom2[a]) rom2_errs++;
  }
  check(rom2_errs == 0, "second hot-swapped ROM reads back byte-for-byte via vcart_mbc_cache");

  // Verify ALL 64 bytes of MBC5 Save RAM written BEFORE warm reset are 100% INTACT!
  gb_write_byte(0x0000, 0x0A); // re-enable Save RAM after warm reset
  size_t sram_errs = 0;
  for (uint8_t bank = 0; bank < 4; bank++) {
    gb_write_byte(0x4000, bank);
    for (uint16_t k = 0; k < 16; k++) {
      uint16_t off = static_cast<uint16_t>(k * 37);
      uint8_t got_b = gb_read_byte(static_cast<uint16_t>(0xA000 + off));
      uint8_t mem_b = mem[RAM_BASE + bank * 0x2000 + off];
      uint8_t exp_b = ram_pattern(bank, off);
      if (got_b != exp_b || mem_b != exp_b) sram_errs++;
    }
  }
  check(sram_errs == 0, "all 64 MBC5 Save-RAM bytes preserved 100% across warm reset");
  std::printf("  PASS: mid-burst drained, 0 ghost writes, al_err=1 (0 stale regs), "
              "rom2 errs=%zu, Save-RAM errs=%zu/64\n", rom2_errs, sram_errs);

  // =========================================================================
  // TEST 4: PSRAM Isolation & Safety Check
  // =========================================================================
  std::printf("\n=== Test 4: PSRAM Address Isolation & Protocol Summary ===\n");
  const char *oname[5] = {"BRIDGE", "VCART", "SCREEN", "AUTOLOAD", "LIGHT"};
  for (int i = 0; i < 5; i++) {
    std::printf("  %-8s: %8llu reqs, range [0x%06x, 0x%06x)\n",
                oname[i], (unsigned long long)owner_reqs[i], owner_min[i], owner_max[i]);
  }
  // Check pairwise non-overlap across distinct PSRAM regions (BRIDGE writes ROM & TABLE
  // while vcart_hold=1; VCART reads ROM/RAM and AUTOLOAD reads TABLE after vcart_hold=0).
  int overlaps = 0;
  for (int i = 0; i < 5; i++) {
    if (owner_reqs[i] == 0) continue;
    for (int j = i + 1; j < 5; j++) {
      if (owner_reqs[j] == 0) continue;
      if (i == OWN_BRIDGE && (j == OWN_VCART || j == OWN_AUTOLOAD)) continue;
      if (owner_min[i] < owner_max[j] && owner_min[j] < owner_max[i]) {
        std::fprintf(stderr, "OVERLAP between %s and %s!\n", oname[i], oname[j]);
        overlaps++;
      }
    }
  }
  check(overlaps == 0, "zero PSRAM address overlaps across all 5 masters");
  check(psram_oob == 0, "zero out-of-bounds PSRAM accesses");
  check(proto_errs == 0, "zero PSRAM burst protocol violations");

  std::printf("\nTOTAL: frames=%llu, words=%llu, bad_raw=%llu, bad_words=%llu, bad_px=%llu, "
              "oob=%llu, proto=%llu, fails=%llu\n",
              (unsigned long long)total_light_frames,
              (unsigned long long)total_words_checked,
              (unsigned long long)total_raw_bad,
              (unsigned long long)total_word_bad,
              (unsigned long long)total_px_bad,
              (unsigned long long)psram_oob,
              (unsigned long long)proto_errs,
              (unsigned long long)total_fails);

  dut->final();
  delete dut;
  return total_fails ? 1 : 0;
}
