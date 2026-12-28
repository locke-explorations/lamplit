// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// light_tap.v alone: does every pixel and every table byte cross from the core's clock to the memory clock once, with the right value,
// at least 16 memory clocks apart, and does nothing appear out of a reset? 400 starts at fixed phase plus 100 with bounded clock jitter.
// In half of them the core is already running when the reset ends, so its toggles can stand either way.
// The pixels come at the core's fastest rate, one every 4 of its clocks. This has no wire delays in it: those are the layout tool's job.
#include "Vlight_tap.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <deque>

struct Sent { uint32_t value, tag; };
static long crossed = 0, wrong = 0, lost = 0, from_nowhere = 0, too_close = 0, min_gap = 1000000;

static void arrived(std::deque<Sent>& waiting, uint32_t value, uint32_t tag) {
  if (waiting.empty()) { from_nowhere++; return; }
  while (waiting.size() > 1) { waiting.pop_front(); lost++; }
  if (waiting.front().value != value || waiting.front().tag != tag) wrong++;
  waiting.pop_front();
  crossed++;
}

int main() {
  for (int start = 0; start < 500; start++) {
    Vlight_tap* t = new Vlight_tap;
    std::deque<Sent> pixels, bytes;
    const long reset_ends = 5000 + rand() % 4000;       // time is in hundredths of a memory clock. The core's clock is 4 times slower
    const bool jitter = start >= 400;
    int since_pixel = 0, pixel_gap = 4, since_byte = 0, drift = 0;
    long slow_at = 200 - ((start % 400) % 200), fast_clk = 0, last_px = -1;
    bool slow = (((start % 400) / 200) & 1) != 0, toggle = false;
    t->rst = 1;
    for (long now = 0; now < 400000; now += 5) {
      if (now >= slow_at) {
        slow = !slow;
        int step = 0;
        if (jitter && !slow) {
          int next = drift + (rand() % 3 - 1) * 5;
          if (next < -25) next = -25;
          if (next > 25) next = 25;
          step = next - drift; drift = next;
        }
        slow_at += 200 + step;
      }
      const bool fast = (now / 50) & 1;
      const bool slow_edge = slow && !t->hclk, fast_edge = fast && !t->clk;
      const bool quiet = now > reset_ends - 1500 && now < reset_ends + 1500;   // nothing is sent around the end of the reset
      if (now >= reset_ends) t->rst = 0;
      const bool taken = t->lcd_clkena;
      t->hclk = slow; t->clk = fast; t->eval();
      if (fast_edge) {
        fast_clk++;
        if (t->rst) last_px = -1;
        else {
          if (t->out_valid) {
            if (last_px >= 0) { long g = fast_clk - last_px; if (g < min_gap) min_gap = g; if (g < 16) too_close++; }
            last_px = fast_clk;
            arrived(pixels, t->out_rgb, t->m_addr >> 16);
          }
          if (t->on) arrived(bytes, t->m_addr & 0xffff, 0);
        }
      }
      if (slow_edge) {
        if (taken && now > reset_ends) pixels.push_back({t->lcd_data, t->lcd_tag});
        t->lcd_clkena = 0;
        if (++since_pixel >= pixel_gap && !quiet) {
          t->lcd_clkena = 1; t->lcd_data = rand() & 0x7fff; t->lcd_tag = rand() & 127;
          since_pixel = 0; pixel_gap = rand() % 5 ? 4 : 4 + rand() % 9;
        }
        if (++since_byte >= 8 + rand() % 8 && !quiet) {   // two writes of the processor are at least 16 of these clocks apart
          toggle = !toggle; t->lt_wr = toggle; t->lt_a = rand(); t->lt_d = rand(); since_byte = 0;
          if (now > reset_ends) bytes.push_back({(uint32_t)(t->lt_a << 8 | t->lt_d), 0});
        }
        t->eval();
      }
    }
    lost += pixels.size() > 1 ? pixels.size() - 1 : 0;
    lost += bytes.size() > 1 ? bytes.size() - 1 : 0;
    delete t;
  }
  printf("crossing: %ld pixels and table bytes, %ld wrong, %ld lost, %ld from nowhere, %ld too close (min gap %ld)\n",
    crossed, wrong, lost, from_nowhere, too_close, min_gap);
  return wrong || lost || from_nowhere || too_close || crossed < 10000;
}
