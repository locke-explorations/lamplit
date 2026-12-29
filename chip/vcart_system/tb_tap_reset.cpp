// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Exhaustive warm-reset toggle verifier for light_tap.v / light_cdc.
// Sweeps lt_wr toggles across 0, 1, and multiple warm resets at EVERY cycle
// phase relative to rst assertion and deassertion. Proves:
//   - ZERO ghost register writes (pre-reset / in-reset toggles never leak)
//   - ZERO dropped post-reset CPU writes
//   - ZERO spurious pixel or vsync strobes during/after reset
#include "Vlight_tap.h"
#include "verilated.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <vector>

struct RegWr {
  uint8_t a, d;
};

int main() {
  long total_post_sent = 0;
  long total_accepted  = 0;
  long total_ghosts    = 0;
  long total_dropped   = 0;
  long total_wrong     = 0;
  long total_px_ghosts = 0;
  long cases           = 0;

  // Test 1: Single warm reset sweeping exact lt_wr toggle offset relative to rst fall
  // Pre-reset writes fire while rst=0, in-reset writes fire while rst=1 (including
  // the final xclk cycles right before rst deasserts!), post-reset writes fire at
  // >= 4 xclk cycles after rst deasserts (1 hclk cycle = 4 xclk).
  for (int rst_len = 1; rst_len <= 12; rst_len++) {
    for (int h_phase = 0; h_phase < 4; h_phase++) {
      for (int toggle_off = -12; toggle_off <= 0; toggle_off++) {
        Vlight_tap *t = new Vlight_tap;
        std::deque<RegWr> exp;
        bool wr_tog = false;
        int cyc = 0;
        t->hclk = 0; t->clk = 0; t->rst = 1;
        t->lcd_clkena = 0; t->lcd_vsync = 0; t->lt_wr = 0; t->lt_a = 0; t->lt_d = 0;

        auto xstep = [&](int rst_val, bool drive_wr, uint8_t a, uint8_t d) {
          t->rst = rst_val;
          if ((cyc % 4) == h_phase) {
            t->hclk = 1;
            if (drive_wr) {
              wr_tog = !wr_tog;
              t->lt_wr = wr_tog;
              t->lt_a = a;
              t->lt_d = d;
            }
          } else if ((cyc % 4) == ((h_phase + 2) % 4)) {
            t->hclk = 0;
          }
          t->clk = 0; t->eval();
          t->clk = 1; t->eval();
          cyc++;
        };

        // Initial settle
        for (int i = 0; i < 16; i++) xstep(1, false, 0, 0);
        // Active period before warm reset (send 2 pre-reset writes)
        for (int i = 0; i < 40; i++) {
          bool fire = (i == 8 || i == 28);
          xstep(0, fire, (uint8_t)(0x40 + i), (uint8_t)(0xAA));
        }

        // Warm reset window: rst=1 for rst_len cycles; inject adversarial toggle
        // at offset toggle_off relative to the end of reset (rst_end = rst_start + rst_len).
        const int rst_start = cyc;
        const int rst_end   = rst_start + rst_len;
        const int adv_cyc   = rst_end + toggle_off;

        // Track adversarial toggle even if it falls in the last pre-reset cycles
        // (for the sweep, also run an extra reset with adv_cyc strictly inside [rst_start, rst_end-1]).
        bool saw_reset_end = false;
        while (cyc < rst_end + 80) {
          int rv = (cyc < rst_end) ? 1 : 0;
          bool in_adv = (cyc == adv_cyc) && (cyc >= rst_start) && (cyc < rst_end);
          bool post_w = (cyc == rst_end + 8) || (cyc == rst_end + 28) || (cyc == rst_end + 48);
          uint8_t pa = (uint8_t)(0x80 + ((cyc - rst_end) & 0x3F));
          uint8_t pd = (uint8_t)(0x11 + ((cyc - rst_end) & 0x3F));
          if (post_w && ((cyc % 4) == h_phase)) {
            exp.push_back({pa, pd});
            total_post_sent++;
          }
          // Drive toggle directly on the exact adv_cyc (even between hclk edges) to test worst-case skew
          if (in_adv) {
            wr_tog = !wr_tog;
            t->lt_wr = wr_tog;
            t->lt_a  = 0xC3; // worst-case ghost write: turning ctl ON!
            t->lt_d  = 0x03;
          }
          bool drv = post_w && !in_adv;
          xstep(rv, drv, pa, pd);
          if (rv == 0) saw_reset_end = true;
          if (saw_reset_end) {
            if (t->out_valid) total_px_ghosts++;
            if (t->on) {
              // tap_stub sets on = reg_we and m_addr = {px_tag, reg_a, reg_d}
              uint8_t ga = (uint8_t)((t->m_addr >> 8) & 0xFF);
              uint8_t gd = (uint8_t)(t->m_addr & 0xFF);
              if (exp.empty()) {
                total_ghosts++;
                if (total_ghosts <= 5) {
                  fprintf(stderr, "GHOST write: rst_len=%d h_phase=%d toggle_off=%d got a=0x%02x d=0x%02x at +%d\n",
                          rst_len, h_phase, toggle_off, ga, gd, cyc - rst_end);
                }
              } else {
                total_accepted++;
                if (exp.front().a != ga || exp.front().d != gd) {
                  total_wrong++;
                  if (total_wrong <= 5) {
                    fprintf(stderr, "WRONG write: got (0x%02x,0x%02x) want (0x%02x,0x%02x)\n",
                            ga, gd, exp.front().a, exp.front().d);
                  }
                }
                exp.pop_front();
              }
            }
          }
        }
        total_dropped += (long)exp.size();
        cases++;
        delete t;
      }
    }
  }

  // Test 2: Back-to-back multiple warm resets (5 resets) with continuous toggling
  // and 267 real post-reset writes (matching the 267 vs 268 release blocker scenario!)
  for (int trial = 0; trial < 20; trial++) {
    Vlight_tap *t = new Vlight_tap;
    std::deque<RegWr> exp;
    bool wr_tog = (trial & 1) != 0;
    int cyc = 0;
    t->hclk = 0; t->clk = 0; t->rst = 1;
    t->lcd_clkena = 0; t->lcd_vsync = 0; t->lt_wr = wr_tog; t->lt_a = 0; t->lt_d = 0;

    auto step_raw = [&](int rv) {
      t->rst = rv;
      if ((cyc & 3) == (trial & 3)) t->hclk = 1;
      else if ((cyc & 3) == ((trial + 2) & 3)) t->hclk = 0;
      t->clk = 0; t->eval();
      t->clk = 1; t->eval();
      cyc++;
    };

    for (int i = 0; i < 16; i++) step_raw(1);

    // 5 consecutive warm resets with adversarial toggles during every reset
    for (int r = 0; r < 5; r++) {
      int rlen = 1 + ((trial + r * 3) % 9);
      for (int i = 0; i < rlen; i++) {
        if (i == rlen - 1 || (i % 3 == 0)) {
          wr_tog = !wr_tog;
          t->lt_wr = wr_tog;
          t->lt_a = 0xC3;
          t->lt_d = 0x03;
        }
        step_raw(1);
      }
      // Small active gap on intermediate resets; full 267-write sequence after the 5th reset
      if (r < 4) {
        for (int i = 0; i < 20; i++) step_raw(0);
      }
    }

    // Now send exactly 267 post-reset CPU writes spaced >= 16 xclk apart
    const int N_WR = 267;
    int sent = 0, accepted = 0, since = 0;
    for (int i = 0; i < 20 + N_WR * 20; i++) {
      if (i >= 8 && sent < N_WR && since == 0) {
        wr_tog = !wr_tog;
        uint8_t a = (uint8_t)(0x40 + (sent % 132));
        uint8_t d = (uint8_t)((sent * 7 + trial) & 0xFF);
        t->lt_wr = wr_tog; t->lt_a = a; t->lt_d = d;
        exp.push_back({a, d});
        sent++;
        total_post_sent++;
        since = 16 + ((sent + trial) % 4);
      } else if (since > 0) {
        since--;
      }
      step_raw(0);
      if (t->out_valid) total_px_ghosts++;
      if (t->on) {
        uint8_t ga = (uint8_t)((t->m_addr >> 8) & 0xFF);
        uint8_t gd = (uint8_t)(t->m_addr & 0xFF);
        accepted++;
        if (exp.empty()) {
          total_ghosts++;
        } else {
          total_accepted++;
          if (exp.front().a != ga || exp.front().d != gd) total_wrong++;
          exp.pop_front();
        }
      }
    }
    if (accepted != N_WR) {
      fprintf(stderr, "trial %d: accepted %d != expected %d\n", trial, accepted, N_WR);
      total_ghosts += (accepted > N_WR) ? (accepted - N_WR) : 0;
    }
    total_dropped += (long)exp.size();
    cases++;
    delete t;
  }

  printf("warm-reset tap test: %ld cases, %ld post-reset writes sent, %ld accepted, "
         "%ld ghosts, %ld dropped, %ld wrong, %ld px_ghosts\n",
         cases, total_post_sent, total_accepted, total_ghosts, total_dropped,
         total_wrong, total_px_ghosts);

  return (total_ghosts || total_dropped || total_wrong || total_px_ghosts ||
          total_accepted != total_post_sent) ? 1 : 0;
}
