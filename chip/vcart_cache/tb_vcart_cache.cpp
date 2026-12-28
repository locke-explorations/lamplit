// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Co-simulation testbench for vcart_mbc_cache (hclk = 16.78 MHz, LINES = 64)
// and real chromatic_light (BASE = 23'h200000, xclk = 67.11 MHz) sharing a
// single MultiPortRAMCtrl-priority PSRAM (vcart > screen > light).
#include "Vvcart_cache_top_sim.h"
#include "verilated.h"
#include "uc.h"

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <string>
#include <vector>

static constexpr uint32_t LIGHT_BASE = 0x200000;
static constexpr uint32_t LIGHT_END  = 0x380000;
static constexpr uint32_t ROM_BASE   = 0x400000;
static constexpr uint32_t ROM_END    = 0x780000;
static constexpr uint32_t RAM_BASE   = 0x780000;
static constexpr uint32_t RAM_END    = 0x7A0000;
static constexpr uint32_t PSRAM_SIZE = 1u << 23; // 8 MB

static constexpr double XCLK_MHZ     = 67.108864;
static constexpr double FRAME_BUDGET = 33.49;    // ms

static uint8_t mem[PSRAM_SIZE];
static Vvcart_cache_top_sim* dut = nullptr;

// PSRAM timing matching chip/engine/tb.cpp
static int RDL = 16;
static int WRL = 9;
static int GAP = 3;

enum Owner : int { OWN_VCART = 0, OWN_SCREEN = 1, OWN_LIGHT = 2 };
struct Job {
  Owner    owner;
  bool     rd;
  uint32_t addr;
  int      len;
};

static std::deque<Job> psram_q;
static Job cur_job{};
static bool psram_act = false;
static int  psram_ph  = 0;

static uint64_t xcyc = 0;
static uint64_t psram_oob = 0;
static uint64_t vc_busy_cyc = 0;
static uint64_t sc_busy_cyc = 0;
static uint64_t lt_busy_cyc = 0;
static uint64_t vc_req_cnt  = 0;
static uint64_t lt_req_cnt  = 0;
static uint64_t unit_errs   = 0;
static uint64_t vcart_data_errs = 0;
static uint64_t bad_raw_total   = 0;
static uint64_t bad_F_total     = 0;
static uint64_t bad_px_total    = 0;
static uint64_t checked_words   = 0;

static inline uint8_t rom_pattern(uint32_t bank, uint32_t off) {
  uint32_t v = (bank * 131u) ^ (off * 17u) ^ (off >> 5) ^ ((bank ^ 0x5Au) * 7u);
  return static_cast<uint8_t>(v & 0xFFu);
}

static inline uint8_t ram_pattern(uint32_t bank, uint32_t off) {
  uint32_t v = 0xA5u ^ (bank * 29u) ^ (off * 13u) ^ (off >> 4);
  return static_cast<uint8_t>(v & 0xFFu);
}

static void check_bounds(Owner owner, bool rd, uint32_t addr, int len) {
  if (owner == OWN_VCART) {
    bool in_rom = (addr >= ROM_BASE) && (addr + (uint32_t)len <= ROM_END);
    bool in_ram = (addr >= RAM_BASE) && (addr + (uint32_t)len <= RAM_END);
    if (rd) {
      if (!in_rom && !in_ram) {
        printf("ERROR: vcart RD OOB addr=0x%06x len=%d\n", addr, len);
        psram_oob++;
      }
      if (len != 16) {
        printf("ERROR: vcart RD unexpected len=%d addr=0x%06x\n", len, addr);
        psram_oob++;
      }
    } else {
      if (!in_ram) {
        printf("ERROR: vcart WR OOB addr=0x%06x len=%d\n", addr, len);
        psram_oob++;
      }
      if (len != 2) {
        printf("ERROR: vcart WR unexpected len=%d addr=0x%06x\n", len, addr);
        psram_oob++;
      }
    }
  } else if (owner == OWN_LIGHT) {
    bool in_light = (addr >= LIGHT_BASE) && (addr + (uint32_t)len <= LIGHT_END);
    if (!in_light) {
      printf("ERROR: light %s OOB addr=0x%06x len=%d\n", rd ? "RD" : "WR", addr, len);
      psram_oob++;
    }
  }
}

// Advance one xclk cycle (67.11 MHz). hclk (16.78 MHz) is 1/4 of xclk.
static void step_xclk() {
  bool h_rise = ((xcyc & 3u) == 0u);
  bool h_fall = ((xcyc & 3u) == 2u);

  dut->xclk = 0;
  if (h_fall) dut->hclk = 0;
  dut->eval();

  if (dut->vc_m_req) {
    check_bounds(OWN_VCART, dut->vc_m_rnw != 0, dut->vc_m_addr, dut->vc_m_len);
    psram_q.push_back({OWN_VCART, dut->vc_m_rnw != 0, dut->vc_m_addr, (int)dut->vc_m_len});
    vc_req_cnt++;
  }
  if (dut->lt_m_req) {
    check_bounds(OWN_LIGHT, dut->lt_m_rnw != 0, dut->lt_m_addr, dut->lt_m_len);
    psram_q.push_back({OWN_LIGHT, dut->lt_m_rnw != 0, dut->lt_m_addr, (int)dut->lt_m_len});
    lt_req_cnt++;
  }
  if ((xcyc % 7296u) == 0u) {
    for (int i = 0; i < 3; i++)
      psram_q.push_back({OWN_SCREEN, i > 0, 0, 320});
  }

  // MultiPortRAMCtrl priority: vcart (0) > screen (1) > light (2)
  if (!psram_act && !psram_q.empty()) {
    size_t best = 0;
    for (size_t i = 1; i < psram_q.size(); i++) {
      if (psram_q[i].owner < psram_q[best].owner)
        best = i;
    }
    cur_job = psram_q[best];
    psram_q.erase(psram_q.begin() + (ptrdiff_t)best);
    psram_act = true;
    psram_ph  = -(cur_job.rd ? RDL : WRL);
  }

  bool vc_wn = false, vc_dn = false, vc_dv = false;
  uint16_t vc_dout = 0;
  bool lt_wn = false, lt_dn = false, lt_dv = false;
  uint16_t lt_dout = 0;

  if (psram_act) {
    if (cur_job.owner == OWN_VCART) vc_busy_cyc++;
    else if (cur_job.owner == OWN_SCREEN) sc_busy_cyc++;
    else lt_busy_cyc++;

    if (psram_ph >= 0 && psram_ph < cur_job.len / 2) {
      uint32_t byte_a = cur_job.addr + 2u * (uint32_t)psram_ph;
      if (cur_job.owner == OWN_VCART) {
        if (cur_job.rd) {
          vc_dv   = true;
          vc_dout = (uint16_t)(mem[byte_a] | (mem[byte_a + 1] << 8));
        } else {
          vc_wn           = true;
          mem[byte_a]     = (uint8_t)(dut->vc_m_din & 0xFFu);
          mem[byte_a + 1] = (uint8_t)((dut->vc_m_din >> 8) & 0xFFu);
        }
        if (psram_ph == cur_job.len / 2 - 1) vc_dn = true;
      } else if (cur_job.owner == OWN_LIGHT) {
        if (cur_job.rd) {
          lt_dv   = true;
          lt_dout = (uint16_t)(mem[byte_a] | (mem[byte_a + 1] << 8));
        } else {
          lt_wn           = true;
          mem[byte_a]     = (uint8_t)(dut->lt_m_din & 0xFFu);
          mem[byte_a + 1] = (uint8_t)((dut->lt_m_din >> 8) & 0xFFu);
        }
        if (psram_ph == cur_job.len / 2 - 1) lt_dn = true;
      }
    }
    psram_ph++;
    if (psram_ph == cur_job.len / 2 + GAP) psram_act = false;
  }

  dut->vc_m_wnext  = vc_wn;
  dut->vc_m_done   = vc_dn;
  dut->vc_m_dvalid = vc_dv;
  dut->vc_m_dout   = vc_dout;

  dut->lt_m_wnext  = lt_wn;
  dut->lt_m_done   = lt_dn;
  dut->lt_m_dvalid = lt_dv;
  dut->lt_m_dout   = lt_dout;

  dut->eval();
  dut->xclk = 1;
  if (h_rise) dut->hclk = 1;
  dut->eval();

  xcyc++;
  dut->lt_fstart   = 0;
  dut->lt_px_valid = 0;
  dut->lt_reg_we   = 0;
}

static void step_hclk() {
  // Run until right after the next hclk rising edge
  do { step_xclk(); } while ((xcyc & 3u) != 1u);
}

static void reset_vcart(uint8_t mbc, uint16_t rom_mask, uint8_t ram_mask) {
  dut->vc_enable   = 1;
  dut->vc_mbc_type = mbc;
  dut->vc_rom_mask = rom_mask;
  dut->vc_ram_mask = ram_mask;
  dut->vc_a        = 0;
  dut->vc_rd       = 0;
  dut->vc_wr       = 0;
  dut->vc_din      = 0;
  dut->vc_dma      = 0;
  dut->vc_flush    = 0;
  dut->hrst        = 1;
  for (int i = 0; i < 6; i++) step_hclk();
  dut->hrst        = 0;
  for (int i = 0; i < 4; i++) step_hclk();
}

static void reset_all(uint8_t mbc, uint16_t rom_mask, uint8_t ram_mask) {
  dut->xrst        = 1;
  dut->hrst        = 1;
  dut->lt_reg_we   = 0;
  dut->lt_fstart   = 0;
  dut->lt_px_valid = 0;
  dut->vc_enable   = 1;
  dut->vc_mbc_type = mbc;
  dut->vc_rom_mask = rom_mask;
  dut->vc_ram_mask = ram_mask;
  dut->vc_a        = 0;
  dut->vc_rd       = 0;
  dut->vc_wr       = 0;
  dut->vc_din      = 0;
  dut->vc_dma      = 0;
  dut->vc_flush    = 0;
  for (int i = 0; i < 16; i++) {
    if (i == 6) { dut->lt_reg_a = 0xc3; dut->lt_reg_d = 0x03; dut->lt_reg_we = 1; }
    if (i == 7) { dut->lt_reg_a = 0x80; dut->lt_reg_d = 0x55; dut->lt_reg_we = 1; }
    step_xclk();
  }
  dut->xrst = 0;
  dut->hrst = 0;
  for (int i = 0; i < 8; i++) step_hclk();
}

static void vc_write_bus(uint16_t addr, uint8_t val, bool dma = false, int* wait_cyc = nullptr) {
  dut->vc_a   = addr;
  dut->vc_din = val;
  dut->vc_wr  = 1;
  dut->vc_rd  = 0;
  dut->vc_dma = dma ? 1 : 0;
  int w = 0;
  dut->eval();
  while (dut->vc_wait) {
    w++;
    if (w > 2000) { printf("ERROR: timeout waiting on WR 0x%04x\n", addr); unit_errs++; break; }
    step_hclk();
  }
  step_hclk();
  dut->vc_wr  = 0;
  dut->vc_dma = 0;
  dut->eval();
  if (wait_cyc) *wait_cyc = w;
}

static uint8_t vc_read_bus(uint16_t addr, bool dma = false, int* wait_cyc = nullptr) {
  dut->vc_a   = addr;
  dut->vc_rd  = 1;
  dut->vc_wr  = 0;
  dut->vc_dma = dma ? 1 : 0;
  int w = 0;
  dut->eval();
  while (dut->vc_wait) {
    w++;
    if (w > 2000) { printf("ERROR: timeout waiting on RD 0x%04x\n", addr); unit_errs++; break; }
    step_hclk();
  }
  uint8_t got = dut->vc_data;
  step_hclk();
  dut->vc_rd  = 0;
  dut->vc_dma = 0;
  dut->eval();
  if (wait_cyc) *wait_cyc = w;
  return got;
}

static void vc_do_flush() {
  dut->vc_flush = 1;
  step_hclk();
  dut->vc_flush = 0;
  step_hclk();
}

static void expect_eq(const char* name, uint32_t got, uint32_t want) {
  if (got != want) {
    printf("FAIL [%s]: got 0x%02x want 0x%02x\n", name, got, want);
    unit_errs++;
  }
}

static void fill_synthetic_cart_mem() {
  for (uint32_t bank = 0; bank < 224; bank++) {
    uint32_t base = ROM_BASE + bank * 0x4000u;
    for (uint32_t off = 0; off < 0x4000u; off++)
      mem[base + off] = rom_pattern(bank, off);
  }
  for (uint32_t bank = 0; bank < 16; bank++) {
    uint32_t base = RAM_BASE + bank * 0x2000u;
    for (uint32_t off = 0; off < 0x2000u; off++)
      mem[base + off] = ram_pattern(bank, off);
  }
}

static void run_mbc_unit_suite() {
  printf("## MBC Unit Test Suite\n\n");
  fill_synthetic_cart_mem();
  int w = 0;
  uint64_t errs_before = unit_errs;

  // 1. ROM-only
  reset_all(0, 1, 0);
  expect_eq("ROM0 bank0 [0000]", vc_read_bus(0x0000), rom_pattern(0, 0x0000));
  expect_eq("ROM0 bank0 [0001] hit", vc_read_bus(0x0001, false, &w), rom_pattern(0, 0x0001));
  expect_eq("ROM0 bank0 hit wait==0", (uint32_t)w, 0);
  expect_eq("ROM0 bank1 [4123]", vc_read_bus(0x4123), rom_pattern(1, 0x0123));
  vc_write_bus(0x2000, 0x05); // ignored on ROM-only
  expect_eq("ROM0 bank1 ignored wr", vc_read_bus(0x4123), rom_pattern(1, 0x0123));
  expect_eq("ROM0 RAM disabled", vc_read_bus(0xA000, false, &w), 0xFF);
  expect_eq("ROM0 RAM dis wait==0", (uint32_t)w, 0);
  vc_write_bus(0xA000, 0x42, false, &w);
  expect_eq("ROM0 RAM wr ignored", (uint32_t)w, 0);
  expect_eq("ROM0 RAM still FF", vc_read_bus(0xA000), 0xFF);
  printf("- ROM-only: %s\n", unit_errs == errs_before ? "PASS" : "FAIL");

  // 2. MBC1 (modes 0 & 1, bank 0->1 quirk, upper bits, RAM write-through + flush)
  errs_before = unit_errs;
  reset_vcart(1, 127, 3);
  vc_write_bus(0x2000, 0x00); // bank 0 -> 1 quirk
  expect_eq("MBC1 lo=0 -> bank1", vc_read_bus(0x4010), rom_pattern(1, 0x0010));
  vc_write_bus(0x4000, 0x01); // hi=1
  vc_write_bus(0x2000, 0x00); // lo=0 -> 0x21 quirk!
  expect_eq("MBC1 0x20 -> 0x21", vc_read_bus(0x4010), rom_pattern(0x21, 0x0010));
  vc_write_bus(0x4000, 0x02); // hi=2
  expect_eq("MBC1 0x40 -> 0x41", vc_read_bus(0x4010), rom_pattern(0x41, 0x0010));
  vc_write_bus(0x4000, 0x03); // hi=3
  expect_eq("MBC1 0x60 -> 0x61", vc_read_bus(0x4010), rom_pattern(0x61, 0x0010));
  vc_write_bus(0x2000, 0x05); // 0x65
  expect_eq("MBC1 0x65", vc_read_bus(0x4025), rom_pattern(0x65, 0x0025));
  // Mode 0: $0000-$3FFF stays bank 0, RAM stays bank 0
  vc_write_bus(0x6000, 0x00);
  vc_write_bus(0x0000, 0x0A); // enable RAM
  expect_eq("MBC1 mode0 $0000=bank0", vc_read_bus(0x0033), rom_pattern(0, 0x0033));
  vc_write_bus(0xA010, 0x77); // write-miss to RAM bank 0
  vc_write_bus(0xA011, 0x88); // write-hit to same 16B line in RAM bank 0
  expect_eq("MBC1 mode0 RAM0 wr miss", vc_read_bus(0xA010), 0x77);
  expect_eq("MBC1 mode0 RAM0 wr hit", vc_read_bus(0xA011), 0x88);
  expect_eq("MBC1 mode0 PSRAM[0x10]", mem[RAM_BASE + 0x10], 0x77);
  expect_eq("MBC1 mode0 PSRAM[0x11]", mem[RAM_BASE + 0x11], 0x88);
  // Mode 1: $0000-$3FFF remaps to hi<<5 (0x60), RAM maps to hi (3)
  vc_write_bus(0x6000, 0x01);
  expect_eq("MBC1 mode1 $0000=0x60", vc_read_bus(0x0033), rom_pattern(0x60, 0x0033));
  vc_write_bus(0xA010, 0xC3);
  vc_do_flush();
  expect_eq("MBC1 mode1 RAM3 PSRAM", mem[RAM_BASE + 3 * 0x2000u + 0x10], 0xC3);
  expect_eq("MBC1 mode1 RAM3 readback", vc_read_bus(0xA010), 0xC3);
  vc_write_bus(0x0000, 0x00); // disable RAM
  expect_eq("MBC1 RAM disabled", vc_read_bus(0xA010), 0xFF);
  printf("- MBC1 (modes 0/1, quirks, RAM WT+flush): %s\n", unit_errs == errs_before ? "PASS" : "FAIL");

  // 3. MBC2 (4-bit RAM + $0100 address bit + mirroring)
  errs_before = unit_errs;
  reset_vcart(2, 15, 0);
  vc_write_bus(0x0100, 0x00); // ROM bank 0 -> 1 quirk
  expect_eq("MBC2 lo=0 -> bank1", vc_read_bus(0x4005), rom_pattern(1, 0x0005));
  vc_write_bus(0x2100, 0x0B); // ROM bank 11
  expect_eq("MBC2 bank11", vc_read_bus(0x4005), rom_pattern(11, 0x0005));
  vc_write_bus(0x0100, 0x0A); // $0100 has bit 8=1 -> MUST NOT enable RAM!
  expect_eq("MBC2 $0100!=RAM_EN", vc_read_bus(0xA005), 0xFF);
  vc_write_bus(0x0000, 0x0A); // bit 8=0 -> enable RAM
  vc_write_bus(0xA205, 0x3C); // mirrored write, only low nibble 0xC kept
  expect_eq("MBC2 RAM nibble rd", vc_read_bus(0xA005), 0xFC);
  expect_eq("MBC2 RAM mirror rd", vc_read_bus(0xAE05), 0xFC);
  vc_do_flush();
  expect_eq("MBC2 PSRAM nibble", mem[RAM_BASE + 0x005], 0xFC);
  expect_eq("MBC2 readback after flush", vc_read_bus(0xA405), 0xFC);
  vc_write_bus(0x2000, 0x00); // disable RAM via $2000 (bit 8=0)
  expect_eq("MBC2 RAM disabled", vc_read_bus(0xA005), 0xFF);
  printf("- MBC2 (4-bit RAM, $0100 decode, mirror): %s\n", unit_errs == errs_before ? "PASS" : "FAIL");

  // 4. MBC3 (128 banks, bank0->1 quirk, RAM enable, RTC disable)
  errs_before = unit_errs;
  reset_vcart(3, 127, 3);
  vc_write_bus(0x2000, 0x00); // bank 0 -> 1 quirk
  expect_eq("MBC3 lo=0 -> bank1", vc_read_bus(0x4022), rom_pattern(1, 0x0022));
  vc_write_bus(0x2000, 0x7F); // bank 127
  expect_eq("MBC3 bank127", vc_read_bus(0x4022), rom_pattern(127, 0x0022));
  vc_write_bus(0x2000, 0x40); // bank 64 (no MBC1 quirk!)
  expect_eq("MBC3 bank64", vc_read_bus(0x4022), rom_pattern(64, 0x0022));
  vc_write_bus(0x0000, 0x0A); // enable RAM
  vc_write_bus(0x4000, 0x02); // RAM bank 2
  vc_write_bus(0xA100, 0x5E);
  vc_do_flush();
  expect_eq("MBC3 RAM2 PSRAM", mem[RAM_BASE + 2 * 0x2000u + 0x100], 0x5E);
  expect_eq("MBC3 RAM2 readback", vc_read_bus(0xA100), 0x5E);
  vc_write_bus(0x4000, 0x08); // RTC register (no RTC -> disabled)
  expect_eq("MBC3 RTC sel -> FF", vc_read_bus(0xA100), 0xFF);
  printf("- MBC3 (128 banks, RAM enable, no RTC): %s\n", unit_errs == errs_before ? "PASS" : "FAIL");

  // 5. MBC5 (9-bit banks 0..223 incl. bank 0 in $4000-$7FFF, 16x8KB RAM WT+flush)
  errs_before = unit_errs;
  reset_vcart(5, 255, 15);
  // Bank 0 MUST be selectable in $4000-$7FFF!
  vc_write_bus(0x2000, 0x00);
  vc_write_bus(0x3000, 0x00);
  expect_eq("MBC5 bank0 in $4000", vc_read_bus(0x4123), rom_pattern(0, 0x0123));
  // Spot-check high 9-bit banks including 223
  uint32_t mbc5_banks[] = {1, 32, 127, 128, 200, 223};
  for (uint32_t b : mbc5_banks) {
    vc_write_bus(0x2000, (uint8_t)(b & 0xFFu));
    vc_write_bus(0x3000, (uint8_t)((b >> 8) & 1u));
    expect_eq("MBC5 bank", vc_read_bus(0x4345), rom_pattern(b, 0x0345));
  }
  // Adversarial out-of-range bank 250 MUST clamp strictly inside [ROM_BASE, ROM_END)
  vc_write_bus(0x2000, 250);
  vc_write_bus(0x3000, 0);
  (void)vc_read_bus(0x4000);
  // Adversarial 9-bit bank 511 with rom_mask=511
  dut->vc_rom_mask = 511;
  vc_write_bus(0x2000, 0xFF);
  vc_write_bus(0x3000, 0x01);
  (void)vc_read_bus(0x4000);
  dut->vc_rom_mask = 255;

  // All 16 x 8KB Save RAM banks write-through + flush + readback
  vc_write_bus(0x0000, 0x0A); // enable RAM
  for (uint32_t b = 0; b < 16; b++) {
    vc_write_bus(0x4000, (uint8_t)b);
    uint16_t off = (uint16_t)(0x10 + b * 32);
    uint8_t v0 = (uint8_t)(0x11u * (b + 1));
    uint8_t v1 = (uint8_t)(0xF0u ^ b);
    vc_write_bus((uint16_t)(0xA000u + off), v0);
    vc_write_bus((uint16_t)(0xA000u + off + 1), v1);
  }
  vc_do_flush();
  for (uint32_t b = 0; b < 16; b++) {
    vc_write_bus(0x4000, (uint8_t)b);
    uint16_t off = (uint16_t)(0x10 + b * 32);
    uint8_t v0 = (uint8_t)(0x11u * (b + 1));
    uint8_t v1 = (uint8_t)(0xF0u ^ b);
    expect_eq("MBC5 PSRAM v0", mem[RAM_BASE + b * 0x2000u + off], v0);
    expect_eq("MBC5 PSRAM v1", mem[RAM_BASE + b * 0x2000u + off + 1], v1);
    expect_eq("MBC5 readback v0", vc_read_bus((uint16_t)(0xA000u + off)), v0);
    expect_eq("MBC5 readback v1", vc_read_bus((uint16_t)(0xA000u + off + 1)), v1);
  }
  // DMA read works and blocks concurrent MBC register write
  vc_write_bus(0x2000, 0x07);
  vc_write_bus(0x2000, 0x09, /*dma=*/true);
  expect_eq("MBC5 DMA blocks wr", vc_read_bus(0x4010, /*dma=*/true), rom_pattern(7, 0x0010));

  // Flush during active miss fill leaves cache clean
  vc_do_flush();
  dut->vc_a  = 0x4200;
  dut->vc_rd = 1;
  step_hclk();
  dut->vc_flush = 1;
  step_hclk();
  dut->vc_flush = 0;
  while (dut->vc_wait) step_hclk();
  uint8_t got_f = dut->vc_data;
  step_hclk();
  dut->vc_rd = 0;
  expect_eq("MBC5 flush-during-fill", got_f, rom_pattern(7, 0x0200));

  printf("- MBC5 (9-bit 0..223, bounds clamp, 16x8KB RAM WT+flush, DMA): %s\n\n",
         unit_errs == errs_before ? "PASS" : "FAIL");
}

struct WorkloadStats {
  const char* name;
  double hit_pct;
  double vc_busy_pct;
  double lt_busy_pct;
  double sc_busy_pct;
  double avg_stall_hclk;
  double max_light_ms;
  uint64_t bad_px;
  uint64_t bad_raw;
  uint64_t bad_F;
  uint64_t data_errs;
  uint64_t oob;
};

enum WorkloadId { WL_GLOW_LOOP = 0, WL_MBC5_SCROLL = 1, WL_SRAM_WT = 2, WL_THRASH = 3 };

struct CpuDriver {
  WorkloadId id;
  bool     busy_req = false;
  bool     is_wr    = false;
  bool     expect_check = false;
  uint16_t addr     = 0;
  uint8_t  wdata    = 0;
  uint8_t  want_rd  = 0;
  int      gap      = 0;
  uint32_t step_i   = 0;
  uint32_t cur_bank = 0;
  uint32_t cur_ramb = 0;
  uint32_t lfsr     = 0xACE1u;
  uint32_t loop_pc  = 0x0150u;
  uint32_t tile_ptr = 0x4000u;
  uint32_t ram_ptr  = 0x0000u;
  uint8_t  ram_shadow[4][256]{};
  bool     ram_valid[4][256]{};

  uint32_t next_rand() {
    uint32_t bit = ((lfsr >> 0) ^ (lfsr >> 2) ^ (lfsr >> 3) ^ (lfsr >> 5)) & 1u;
    lfsr = (lfsr >> 1) | (bit << 15);
    return lfsr;
  }

  void start(WorkloadId wid) {
    id = wid;
    busy_req = false;
    is_wr = false;
    gap = 0;
    step_i = 0;
    cur_bank = 0;
    cur_ramb = 0;
    loop_pc = 0x0150u;
    tile_ptr = 0x4000u;
    ram_ptr = 0x0000u;
    memset(ram_valid, 0, sizeof(ram_valid));

    if (id == WL_GLOW_LOOP) {
      reset_vcart(0, 1, 0); // ROM-only glow.gbc (32 KB)
    } else if (id == WL_MBC5_SCROLL) {
      reset_vcart(5, 255, 15);
      // Set bank 1 initially via direct register setup after reset
      cur_bank = 1;
      vc_write_bus(0x2000, 1);
      vc_write_bus(0x3000, 0);
    } else if (id == WL_SRAM_WT) {
      reset_vcart(5, 255, 15);
      cur_bank = 2;
      vc_write_bus(0x2000, 2);
      vc_write_bus(0x3000, 0);
      vc_write_bus(0x0000, 0x0A); // enable RAM
      vc_write_bus(0x4000, 0);
    } else {
      reset_vcart(5, 255, 15);
      cur_bank = 3;
      vc_write_bus(0x2000, 3);
      vc_write_bus(0x3000, 0);
    }
  }

  // Called on every xclk tick while a light frame runs.
  // Drives Game Boy CPU bus at realistic CGB double-speed cadence (~8 hclk/access).
  void tick_xclk() {
    if ((xcyc & 3u) != 1u) return; // Act once per hclk rising phase

    if (busy_req) {
      dut->eval();
      if (dut->vc_wait) return; // Stalled: hold bus signals steady!
      if (!is_wr && expect_check) {
        if (dut->vc_data != want_rd) {
          if (vcart_data_errs < 8)
            printf("ERROR: WL%d RD addr=0x%04x bank=%u got=0x%02x want=0x%02x\n",
                   (int)id, addr, cur_bank, dut->vc_data, want_rd);
          vcart_data_errs++;
        }
      }
      if (is_wr && addr >= 0xA000 && addr < 0xC000) {
        ram_shadow[cur_ramb][addr - 0xA000] = wdata;
        ram_valid[cur_ramb][addr - 0xA000]  = true;
      }
      dut->vc_rd = 0;
      dut->vc_wr = 0;
      busy_req   = false;
      gap        = (id == WL_THRASH) ? 4 : 7;
      return;
    }

    if (gap > 0) { gap--; return; }

    step_i++;
    expect_check = false;
    is_wr = false;

    if (id == WL_GLOW_LOOP) {
      // Tight instruction loop (64 B in bank 0) + periodic tile streaming (bank 1)
      if ((step_i & 7u) == 0u) {
        addr = (uint16_t)(0x4000u + (tile_ptr & 0x0FFFu));
        tile_ptr++;
      } else {
        addr = (uint16_t)(0x0150u + (step_i & 0x3Fu));
      }
      uint32_t psram_a = ROM_BASE + (addr < 0x4000u ? addr : (0x4000u + (addr - 0x4000u)));
      want_rd = mem[psram_a];
      expect_check = true;
    } else if (id == WL_MBC5_SCROLL) {
      // Trampoline in bank 0 + bank switch every 128 accesses across 8 banks + sequential tile stream
      if ((step_i & 0x7Fu) == 0u) {
        cur_bank = (cur_bank + 1u) & 7u;
        addr     = 0x2000u;
        wdata    = (uint8_t)cur_bank;
        is_wr    = true;
      } else if ((step_i & 3u) == 0u) {
        addr = (uint16_t)(0x4000u + (tile_ptr & 0x3FFFu));
        tile_ptr++;
        want_rd = mem[ROM_BASE + cur_bank * 0x4000u + (addr - 0x4000u)];
        expect_check = true;
      } else {
        addr = (uint16_t)(0x0100u + (step_i & 0x1Fu));
        want_rd = mem[ROM_BASE + addr];
        expect_check = true;
      }
    } else if (id == WL_SRAM_WT) {
      // ROM loop + interleaved Save-RAM write-through + readback across 4 RAM banks
      uint32_t phase = step_i & 15u;
      if (phase == 0u) {
        cur_ramb = (cur_ramb + 1u) & 3u;
        addr     = 0x4000u;
        wdata    = (uint8_t)cur_ramb;
        is_wr    = true;
      } else if (phase == 4u) {
        uint16_t off = (uint16_t)(ram_ptr & 0xFFu);
        addr  = (uint16_t)(0xA000u + off);
        wdata = (uint8_t)((step_i * 37u + cur_ramb) & 0xFFu);
        is_wr = true;
      } else if (phase == 8u) {
        uint16_t off = (uint16_t)(ram_ptr & 0xFFu);
        addr = (uint16_t)(0xA000u + off);
        want_rd = ram_valid[cur_ramb][off] ? ram_shadow[cur_ramb][off]
                                           : mem[RAM_BASE + cur_ramb * 0x2000u + off];
        expect_check = true;
        ram_ptr++;
      } else {
        addr = (uint16_t)(0x0120u + (step_i & 0x3Fu));
        want_rd = mem[ROM_BASE + addr];
        expect_check = true;
      }
    } else {
      // Adversarial random bank-jumping cache-thrash across all 224 banks
      if ((step_i & 1u) == 0u) {
        cur_bank = next_rand() % 224u;
        addr     = 0x2000u;
        wdata    = (uint8_t)cur_bank;
        is_wr    = true;
      } else {
        uint16_t off = (uint16_t)(next_rand() & 0x3FFFu);
        addr    = (uint16_t)(0x4000u + off);
        want_rd = mem[ROM_BASE + cur_bank * 0x4000u + off];
        expect_check = true;
      }
    }

    dut->vc_a   = addr;
    dut->vc_din = wdata;
    dut->vc_rd  = is_wr ? 0 : 1;
    dut->vc_wr  = is_wr ? 1 : 0;
    busy_req    = true;
    dut->eval();
  }
};

static bool load_glow_rom(const char* path) {
  FILE* f = fopen(path, "rb");
  if (!f) {
    printf("WARNING: could not open %s, using synthetic ROM\n", path);
    return false;
  }
  size_t n = fread(mem + ROM_BASE, 1, 0x8000u, f);
  fclose(f);
  printf("Loaded %zu bytes from %s at PSRAM 0x%06x\n", n, path, ROM_BASE);
  // Fill banks 2..223 with unique deterministic content for multi-bank workloads
  for (uint32_t bank = 2; bank < 224; bank++) {
    uint32_t base = ROM_BASE + bank * 0x4000u;
    for (uint32_t off = 0; off < 0x4000u; off++)
      mem[base + off] = rom_pattern(bank, off);
  }
  return n == 0x8000u;
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  const char* frames_path = (argc > 1) ? argv[1] : "frames.bin";
  const char* glow_path   = (argc > 2) ? argv[2] : "../../../scenes/test-garden/glow.gbc";

  dut = new Vvcart_cache_top_sim;

  // Part A: full MBC unit suite
  run_mbc_unit_suite();

  // Part B: 4 realistic workloads co-simulated with real chromatic_light (BASE=23'h200000)
  printf("## Co-Simulation with Real `chromatic_light` (`BASE=0x200000`)\n\n");
  memset(mem, 0, sizeof(mem));
  load_glow_rom(glow_path);
  for (uint32_t bank = 0; bank < 16; bank++) {
    uint32_t base = RAM_BASE + bank * 0x2000u;
    for (uint32_t off = 0; off < 0x2000u; off++)
      mem[base + off] = ram_pattern(bank, off);
  }

  FILE* f = fopen(frames_path, "rb");
  if (!f) {
    printf("ERROR: cannot open frames file %s\n", frames_path);
    return 1;
  }

  uc::init();
  static uint16_t px[23040];
  static uint8_t  tag[23040];
  static uint8_t  rg[132];
  static uc::Mem  M;
  static uint32_t Fd[72][80], Fn[72][80];
  static uint8_t  ref[69120];
  static uint8_t  got[69120];

  struct FrameData {
    std::vector<uint16_t> px;
    std::vector<uint8_t>  tag;
    std::vector<uint8_t>  rg;
  };
  std::vector<FrameData> frames;
  while (frames.size() < 12) {
    if (fread(px, 2, 23040, f) != 23040 || fread(tag, 1, 23040, f) != 23040 || fread(rg, 1, 132, f) != 132)
      break;
    uc::Regs u;
    memcpy(&u, rg, 132);
    if (!(u.ctl & 1)) continue;
    FrameData fd;
    fd.px.assign(px, px + 23040);
    fd.tag.assign(tag, tag + 23040);
    fd.rg.assign(rg, rg + 132);
    frames.push_back(std::move(fd));
  }
  fclose(f);
  if (frames.size() < 2) {
    printf("ERROR: need at least 2 lit frames in %s\n", frames_path);
    return 1;
  }

  // Warm up light engine once on frame 0 so rot > 0 for every workload comparison
  reset_all(0, 1, 0);
  int rot = 0;
  bool nr = false, run = false;
  uint64_t t0 = 0;

  auto run_light_frame = [&](const FrameData& fd, CpuDriver* cpu, double* light_ms_out,
                             uint64_t* bpx_out, uint64_t* braw_out, uint64_t* bF_out) {
    uc::Regs u;
    memcpy(&u, fd.rg.data(), 132);
    for (int i = 0; i < 132; i++) {
      dut->lt_reg_a  = (uint8_t)(0x40 + i);
      dut->lt_reg_d  = fd.rg[(size_t)i];
      dut->lt_reg_we = 1;
      step_xclk();
    }
    if (!nr && !rot) {
      for (int i = 0; i < 2000; i++) step_xclk();
    }
    uc::compose(fd.px.data(), fd.tag.data(), u, Fd, ref);
    int o = 0;
    uint64_t bF = 0;
    double ms = 0.0;

    auto tick = [&]() {
      if (cpu) cpu->tick_xclk();
      step_xclk();
      if (dut->lt_out_valid && o < 23040) {
        got[3 * o]     = (uint8_t)(dut->lt_out_rgb >> 12);
        got[3 * o + 1] = (uint8_t)((dut->lt_out_rgb >> 6) & 63);
        got[3 * o + 2] = (uint8_t)(dut->lt_out_rgb & 63);
        o++;
      }
      if (run && !dut->lt_busy) {
        run = false;
        double all = (double)(xcyc - t0);
        ms = all / (XCLK_MHZ * 1000.0);
        uint32_t fbase = LIGHT_BASE + ((8u + 2u + ((rot & 1) ? 0u : 1u)) << 17);
        for (int y = 0; y < 72; y++) {
          for (int xx = 0; xx < 80; xx++) {
            uint32_t w2 = 0;
            memcpy(&w2, &mem[fbase + ((uint32_t)y << 9) + (uint32_t)xx * 4u], 4);
            if (w2 != Fn[y][xx]) bF++;
            checked_words++;
          }
        }
      }
    };

    srand(5);
    for (int y = 0; y < 144; y++) {
      for (int i = 0; i < 80 * 16; i++) tick();
      for (int x = 0; x < 160; x++) {
        if ((rand() % 40) == 0) {
          int s = 1 + (rand() % 9);
          for (int i = 0; i < s * 4; i++) tick();
        }
        int idx = y * 160 + x;
        dut->lt_px_c     = fd.px[(size_t)idx];
        dut->lt_px_tag   = fd.tag[(size_t)idx];
        dut->lt_px_valid = 1;
        tick();
        for (int j = 0; j < 15; j++) tick();
      }
      for (int i = 0; i < 200 * 16; i++) tick();
    }

    // Verify captured 2x2 cell table at LIGHT_BASE + (8 << 17)
    uc::capture(fd.px.data(), fd.tag.data(), u, M.raw);
    uint64_t braw = 0;
    for (int y = 0; y < 72; y++) {
      for (int xx = 0; xx < 80; xx++) {
        uint32_t w2 = 0;
        memcpy(&w2, &mem[LIGHT_BASE + (8u << 17) + ((uint32_t)y << 9) + (uint32_t)xx * 4u], 4);
        if (w2 != M.raw[y][xx]) braw++;
      }
    }

    uint64_t bpx = 0;
    for (int i = 0; i < 69120; i++)
      if (got[i] != ref[i]) bpx++;

    bool idle = !dut->lt_busy;
    dut->lt_fstart = 1;
    if (idle) {
      if (nr) { memcpy(Fd, Fn, sizeof(Fd)); rot++; }
      uc::light(M);
      memcpy(Fn, M.F, sizeof(Fn));
      nr  = true;
      run = true;
      t0  = xcyc;
    }
    step_xclk();
    run = dut->lt_busy != 0;
    for (int i = 0; i < 10 * 7296; i++) tick();

    if (light_ms_out) *light_ms_out = ms;
    if (bpx_out)      *bpx_out      = bpx;
    if (braw_out)     *braw_out     = braw;
    if (bF_out)       *bF_out       = bF;
  };

  // Warm-up frames (frames 0..2) so Fd holds a real finished light picture before workload 1
  run_light_frame(frames[0], nullptr, nullptr, nullptr, nullptr, nullptr);
  run_light_frame(frames[1 % frames.size()], nullptr, nullptr, nullptr, nullptr, nullptr);
  run_light_frame(frames[2 % frames.size()], nullptr, nullptr, nullptr, nullptr, nullptr);

  struct WlDesc { WorkloadId id; const char* name; };
  WlDesc workloads[4] = {
    {WL_GLOW_LOOP,   "1. Tight loop + tile stream (`glow.gbc`)"},
    {WL_MBC5_SCROLL, "2. MBC5 scrolling (8 banks)"},
    {WL_SRAM_WT,     "3. Save-RAM WT + readback (4 banks)"},
    {WL_THRASH,      "4. Random 224-bank cache thrash"},
  };

  std::vector<WorkloadStats> stats;
  size_t fidx = 3;

  for (const auto& wd : workloads) {
    CpuDriver cpu;
    cpu.start(wd.id);

    uint64_t vc_b0 = vc_busy_cyc, sc_b0 = sc_busy_cyc, lt_b0 = lt_busy_cyc;
    uint64_t cyc0  = xcyc;
    uint64_t oob0  = psram_oob;
    uint64_t err0  = vcart_data_errs;
    uint64_t r0    = dut->vc_reads, m0 = dut->vc_misses, s0 = dut->vc_stalls;

    double max_ms = 0.0;
    uint64_t wl_bpx = 0, wl_braw = 0, wl_bF = 0;

    for (int nf = 0; nf < 4; nf++) {
      double ms = 0.0;
      uint64_t bpx = 0, braw = 0, bF = 0;
      run_light_frame(frames[fidx % frames.size()], &cpu, &ms, &bpx, &braw, &bF);
      fidx++;
      if (ms > max_ms) max_ms = ms;
      wl_bpx  += bpx;
      wl_braw += braw;
      wl_bF   += bF;
    }

    uint64_t dcyc = xcyc - cyc0;
    uint64_t dr   = dut->vc_reads  - r0;
    uint64_t dm   = dut->vc_misses - m0;
    uint64_t ds   = dut->vc_stalls - s0;
    double hit_pct = (dr > 0) ? 100.0 * (double)(dr > dm ? (dr - dm) : 0) / (double)dr : 0.0;
    double avg_st  = (dr > 0) ? (double)ds / (double)dr : 0.0;

    stats.push_back({
      wd.name,
      hit_pct,
      100.0 * (double)(vc_busy_cyc - vc_b0) / (double)dcyc,
      100.0 * (double)(lt_busy_cyc - lt_b0) / (double)dcyc,
      100.0 * (double)(sc_busy_cyc - sc_b0) / (double)dcyc,
      avg_st,
      max_ms,
      wl_bpx,
      wl_braw,
      wl_bF,
      vcart_data_errs - err0,
      psram_oob - oob0,
    });

    bad_px_total  += wl_bpx;
    bad_raw_total += wl_braw;
    bad_F_total   += wl_bF;
  }

  printf("| Workload | Cache Hit %% | vcart Busy %% | Light Busy %% | Screen Busy %% | Avg Stall (hclk) | Light Frame (ms / 33.49) | Wrong Px | PSRAM OOB |\n");
  printf("|---|---:|---:|---:|---:|---:|---:|---:|---:|\n");
  for (const auto& st : stats) {
    printf("| %s | %.1f%% | %.2f%% | %.2f%% | %.2f%% | %.2f | %.2f ms | %llu | %llu |\n",
           st.name, st.hit_pct, st.vc_busy_pct, st.lt_busy_pct, st.sc_busy_pct,
           st.avg_stall_hclk, st.max_light_ms,
           (unsigned long long)st.bad_px, (unsigned long long)st.oob);
  }
  printf("\nTOTALS: unit_errs=%llu, vcart_data_errs=%llu, wrong_raw=%llu, wrong_light_words=%llu (of %llu), wrong_px=%llu, psram_oob=%llu\n",
         (unsigned long long)unit_errs,
         (unsigned long long)vcart_data_errs,
         (unsigned long long)bad_raw_total,
         (unsigned long long)bad_F_total,
         (unsigned long long)checked_words,
         (unsigned long long)bad_px_total,
         (unsigned long long)psram_oob);

  bool over_budget = false;
  for (size_t i = 0; i < 3; i++) {
    if (stats[i].max_light_ms >= FRAME_BUDGET) {
      printf("ERROR: realistic workload %zu exceeded 33.49 ms budget (%.2f ms)\n", i + 1, stats[i].max_light_ms);
      over_budget = true;
    }
  }

  dut->final();
  delete dut;

  return (unit_errs || vcart_data_errs || bad_raw_total || bad_F_total || bad_px_total || psram_oob || over_budget || !checked_words) ? 1 : 0;
}
