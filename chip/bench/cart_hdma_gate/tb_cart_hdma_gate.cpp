// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Self-contained Verilator testbench reproducing the ChromatiX (81ce565)
// HBlank-DMA / stalled cartridge write-strobe hazard (3,272 strobes for 3,264
// intended stores; 4 stalled cases each emitting 2 extra wrong-data pulses),
// sweeping all T-state/hclk offsets in 1x and 2x speed, and auditing the
// vcart_mbc_cache.v (commit 17b2980) write handshake contract.
//
// Digital simulation analysis only — NOT a physical cartridge clearance.

#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include "Vcart_hdma_gate_top.h"
#include "verilated.h"

struct PulseStats {
    int prev_wr_n = 1;
    uint32_t pulses = 0;
    uint32_t wrong_data = 0;
    uint32_t wrong_addr = 0;
    uint32_t rd_dir_conflict = 0;
};

static inline void sample_dut(PulseStats &s, uint8_t wr_n, uint8_t rd_n, uint8_t dir,
                              uint16_t a, uint8_t dout, uint16_t want_a, uint8_t want_d,
                              bool track_conflict) {
    if (track_conflict && rd_n == 0 && dir == 1) {
        s.rd_dir_conflict++;
    }
    if (s.prev_wr_n == 1 && wr_n == 0) {
        s.pulses++;
        if (dout != want_d) s.wrong_data++;
        if (a != want_a)    s.wrong_addr++;
    }
    s.prev_wr_n = wr_n;
}

// Faithful cycle-exact model of MiSTer Gameboy_MiSTer rtl/hdma.v (lines 37-185)
// triggered for one 16-byte HBlank-DMA block.
struct HdmaSim {
    bool active = false;
    bool rd = false;
    bool end_phase = false;
    bool sel_ext_bus = true;
    int  delay = 0;
    int  byte_cnt = 0;
    int  hdma_cnt = 0;
    uint16_t src_base = 0x4000;

    void trigger(bool ext_bus, uint16_t src = 0x4000) {
        active = true;
        rd = false;
        end_phase = false;
        sel_ext_bus = ext_bus;
        delay = 4;       // hdma.v:37 START_DELAY = 3'd4
        byte_cnt = 0;
        hdma_cnt = 0;
        src_base = src;
    }

    void tick_ce_cpu(bool speed_2x) {
        if (!active) return;
        const int byte_cycles = speed_2x ? 3 : 1; // hdma.v:52
        if (end_phase) {
            if (delay > 0) {
                delay--;
            } else {
                active = false;
                end_phase = false;
            }
            return;
        }
        if (delay > 0) {
            delay--;
            if (delay == 1) rd = true; // hdma.v:141-142
        } else {
            hdma_cnt++;
            if (hdma_cnt == byte_cycles) {
                hdma_cnt = 0;
                byte_cnt++;
                if (byte_cnt == 16) {
                    byte_cnt = 0;
                    end_phase = true;
                    rd = false;
                    delay = 4; // hdma.v:37 END_DELAY = 3'd4
                }
            }
        }
    }

    uint16_t src_addr() const {
        return static_cast<uint16_t>(src_base + byte_cnt);
    }
};

struct SimHarness {
    Vcart_hdma_gate_top top;
    int clkdiv = 0;
    int tstate = 4;          // GBse/T80 TState 1..4
    int wr_n = 1;
    int rd_n = 1;
    int write_cycle = 0;
    uint16_t cpu_addr = 0xC000;
    uint8_t  cpu_do = 0xAA;
    uint8_t  bus_b_next = 0xAA;
    uint8_t  expected_din = 0xAA;
    uint16_t expected_addr = 0x2000;
    bool     speed_2x = false;
    HdmaSim  hdma;

    PulseStats s0, s1, s2, s3;

    void reset(bool double_speed) {
        speed_2x = double_speed;
        clkdiv = 0;
        tstate = 4;
        wr_n = 1;
        rd_n = 1;
        write_cycle = 0;
        cpu_addr = 0xC000;
        cpu_do = 0xAA;
        bus_b_next = 0xAA;
        expected_din = 0x01;
        expected_addr = 0x2000;
        hdma = HdmaSim{};
        s0 = PulseStats{};
        s1 = PulseStats{};
        s2 = PulseStats{};
        s3 = PulseStats{};

        top.gbreset = 1;
        top.cpu_speed = speed_2x ? 1 : 0;
        top.isGBC = 1;
        top.cpu_halt = 1; // active-low HALT_n (1 = running)
        top.cpu_stop = 0;
        top.dma_read_ext_bus = 0;
        top.hdma_sel_cram = 0;
        for (int i = 0; i < 8; i++) {
            step_hclk(false, false);
        }
        top.gbreset = 0;
        // Align to a clean T4 boundary
        run_idle_mcycle(0xC000, 0xAA);
        s0 = PulseStats{};
        s1 = PulseStats{};
        s2 = PulseStats{};
        s3 = PulseStats{};
    }

    // One hclk cycle matching speedcontrol.vhd (falling-edge ce/ce_2x) and
    // GBse.vhd + T80.vhd (posedge clk_sys gated by cpu_clken).
    void step_hclk(bool sample_pulses, bool track_conflict = true) {
        const bool ce    = (clkdiv == 0);
        const bool ce_2x = ((clkdiv & 1) == 0);
        clkdiv = (clkdiv + 1) & 3;

        top.ce = ce ? 1 : 0;
        top.ce_2x = ce_2x ? 1 : 0;
        top.cpu_rd_n = rd_n;
        top.cpu_wr_n = wr_n;
        top.WRITE_CYCLE = write_cycle;
        top.TSTATEo = tstate;
        top.cpu_addr = cpu_addr;
        top.cpu_do = cpu_do;
        top.expected_din = expected_din;
        top.hdma_active = hdma.active ? 1 : 0;
        top.hdma_rd = hdma.rd ? 1 : 0;
        top.hdma_sel_ext_bus = hdma.sel_ext_bus ? 1 : 0;
        top.hdma_source_addr = hdma.src_addr();

        top.hclk = 0;
        top.eval();
        const bool cpu_clken = (top.cpu_clken != 0);
        const bool ce_cpu = speed_2x ? ce_2x : ce;

        // Rising edge of hclk updates cart.v, vcart_wr_contract_model, hdma, and T80/GBse
        top.hclk = 1;
        top.eval();

        if (sample_pulses && !top.gbreset) {
            sample_dut(s0, top.d0_wr_n, top.d0_rd_n, top.d0_dir, top.d0_a, top.d0_dout,
                       expected_addr, expected_din, track_conflict);
            sample_dut(s1, top.d1_wr_n, top.d1_rd_n, top.d1_dir, top.d1_a, top.d1_dout,
                       expected_addr, expected_din, track_conflict);
            sample_dut(s2, top.d2_wr_n, top.d2_rd_n, top.d2_dir, top.d2_a, top.d2_dout,
                       expected_addr, expected_din, track_conflict);
            sample_dut(s3, top.d3_wr_n, top.d3_rd_n, top.d3_dir, top.d0_a, top.d3_dout,
                       expected_addr, expected_din, false);
        }

        // Advance GBse/T80 registers if cpu_clken was 1 (matching GBse.vhd:209-264, T80.vhd:819)
        if (!top.gbreset && cpu_clken) {
            const int cur_t = tstate;
            // GBse.vhd:251-257 (T2Write = 2): WR_n <= '0' on T1->T2 and T2->T3
            wr_n = 1;
            rd_n = 1;
            if (write_cycle) {
                if (cur_t == 1 || cur_t == 2) wr_n = 0;
            } else {
                if (cur_t == 1 || cur_t == 2) rd_n = 0;
            }
            // T80.vhd:819: DO <= BusB on the clock edge leaving T1!
            if (cur_t == 1) {
                cpu_do = bus_b_next;
            }
            tstate = (cur_t == 4) ? 1 : (cur_t + 1);
        }
        // HDMA runs on ce_cpu (gb.v:932), independent of hdma_cpu_stop
        if (!top.gbreset && ce_cpu) {
            hdma.tick_ce_cpu(speed_2x);
        }
    }

    // Run one non-cartridge WRAM idle M-cycle to set stale DO cleanly.
    void run_idle_mcycle(uint16_t addr, uint8_t stale_do) {
        const int hclks_per_t = speed_2x ? 2 : 4;
        // Wait until next ce_cpu edge at T4
        while (!(tstate == 4 && (speed_2x ? (clkdiv & 1) == 0 : clkdiv == 0))) {
            step_hclk(false);
        }
        // Drive next M-cycle as read of WRAM with stale_do already in DO
        cpu_addr = addr;
        write_cycle = 0;
        cpu_do = stale_do;
        bus_b_next = stale_do;
        for (int i = 0; i < 4 * hclks_per_t; i++) {
            step_hclk(false);
        }
    }

    // Execute one CPU write M-cycle to addr with new_data (starting with stale_do in DO),
    // optionally triggering an HDMA burst at (trig_tstate, trig_offset_hclk).
    // Returns once the write M-cycle and any HDMA stall complete cleanly.
    void run_store(uint16_t addr, uint8_t new_data, uint8_t stale_do,
                   bool trigger_hdma, bool hdma_ext_bus,
                   int trig_tstate, int trig_offset_hclk) {
        const int hclks_per_t = speed_2x ? 2 : 4;
        expected_addr = addr;
        expected_din  = new_data;

        // Place stimulus right on the T4 -> T1 edge (exact T80 behavior).
        while (!(tstate == 4 && (speed_2x ? (clkdiv & 1) == 0 : clkdiv == 0))) {
            step_hclk(true);
        }
        // Advance T4->T1
        step_hclk(true);
        // Now at T1 of the write M-cycle!
        // cpu_addr updates at T_Res, WRITE_CYCLE=1 immediately,
        // DO STILL holds stale_do until the clock edge leaving T1!
        cpu_addr    = addr;
        write_cycle = 1;
        cpu_do      = stale_do;
        bus_b_next  = new_data;
        wr_n        = 1;
        rd_n        = 1;

        int t_local_cnt = 0;
        int prev_t = tstate;
        bool triggered = false;
        int guard = 0;

        while (true) {
            if (trigger_hdma && !triggered && tstate == trig_tstate && t_local_cnt == trig_offset_hclk) {
                hdma.trigger(hdma_ext_bus, 0x4000);
                triggered = true;
            }
            step_hclk(true);
            if (tstate != prev_t) {
                prev_t = tstate;
                t_local_cnt = 0;
                // Exit once the write M-cycle wraps back to T1 and HDMA is done.
                if (tstate == 1 && !hdma.active) break;
            } else {
                t_local_cnt++;
            }
            if (++guard > 2000) {
                std::fprintf(stderr, "FATAL: store loop timed out\n");
                std::exit(2);
            }
        }
        // Finish with a quiet WRAM read M-cycle so T4 releases CART_WR/DATA_DIR cleanly
        cpu_addr    = 0xC000;
        write_cycle = 0;
        cpu_do      = new_data;
        bus_b_next  = new_data;
        for (int i = 0; i < 4 * hclks_per_t; i++) {
            step_hclk(true);
        }
        // Wait any trailing HDMA end delay
        while (hdma.active) {
            step_hclk(true);
        }
    }
};

static int test_3264_fixture() {
    SimHarness sim;
    sim.reset(false); // 1x normal speed (4 MHz CPU / 16.78 MHz hclk)

    constexpr int N = 3264;
    const int stall_at[4] = { 500, 1200, 2000, 2900 };
    const uint8_t STALE_DO = 0xAA;

    for (int i = 0; i < N; i++) {
        uint8_t bank = static_cast<uint8_t>(1 + (i % 31)); // never 0xAA
        bool hit = (i == stall_at[0] || i == stall_at[1] || i == stall_at[2] || i == stall_at[3]);
        // Ensure stale DO is distinct from intended bank value
        sim.run_idle_mcycle(0xC000, STALE_DO);
        // Trigger ROM-source HDMA on T1 offset 0 (right as CPU enters T1 of LD ($2000),A)
        sim.run_store(0x2000, bank, STALE_DO, hit, true, 1, 0);
    }

    std::printf("[Test 1] 3,264-store $2000 fixture (1x speed, 4 ROM-source HDMA stalls on T1)\n");
    std::printf("  DUT0 ungated (81ce565):        pulses=%u (expected %d) wrong_data=%u rd_dir_conflict=%u\n",
                sim.s0.pulses, N, sim.s0.wrong_data, sim.s0.rd_dir_conflict);
    std::printf("  DUT1 gate_only (~hdma_stop):   pulses=%u (expected %d) wrong_data=%u rd_dir_conflict=%u\n",
                sim.s1.pulses, N, sim.s1.wrong_data, sim.s1.rd_dir_conflict);
    std::printf("  DUT2 gate + cart timing fix:   pulses=%u (expected %d) wrong_data=%u rd_dir_conflict=%u\n",
                sim.s2.pulses, N, sim.s2.wrong_data, sim.s2.rd_dir_conflict);
    std::printf("  DUT3 naive (~hdma_active):     pulses=%u (expected %d) wrong_data=%u\n",
                sim.s3.pulses, N, sim.s3.wrong_data);

    int fail = 0;
    // Must reproduce the exact 3,272 strobes (8 extra wrong-data pulses = 4 x 2,
    // plus 4 wrong-data pulses on the resumed write itself due to counter drift).
    if (sim.s0.pulses != 3272 || sim.s0.wrong_data != 12) {
        std::fprintf(stderr, "FAIL: ungated did not reproduce 3272 strobes / 12 wrong-data pulses\n");
        fail = 1;
    }
    // gate_only must drop extra stall pulses to 0 (exactly 3,264 strobes)
    if (sim.s1.pulses != N) {
        std::fprintf(stderr, "FAIL: gate_only pulse count %u != %d\n", sim.s1.pulses, N);
        fail = 1;
    }
    // gate_and_timing must be strictly exact: 3,264 strobes, 0 wrong data, 0 wrong addr, 0 contention
    if (sim.s2.pulses != N || sim.s2.wrong_data != 0 || sim.s2.wrong_addr != 0 || sim.s2.rd_dir_conflict != 0) {
        std::fprintf(stderr, "FAIL: gate_and_timing failed invariant check\n");
        fail = 1;
    }
    return fail;
}

static int test_exhaustive_sweep() {
    int fail = 0;
    std::printf("[Test 2] Exhaustive T-state x hclk-offset sweep (1x & 2x, ROM-src & WRAM-src HDMA)\n");

    for (int spd = 0; spd <= 1; spd++) {
        const bool is_2x = (spd == 1);
        const int hclks_per_t = is_2x ? 2 : 4;
        for (int src = 0; src <= 1; src++) {
            const bool ext_bus = (src == 0);
            uint32_t d0_extra = 0, d0_wrong = 0;
            uint32_t d1_extra = 0, d1_wrong = 0;
            uint32_t d2_err = 0;
            uint32_t d3_dropped = 0;
            int cases = 0;

            for (int ts = 1; ts <= 4; ts++) {
                for (int off = 0; off < hclks_per_t; off++) {
                    SimHarness sim;
                    sim.reset(is_2x);
                    sim.run_idle_mcycle(0xC000, 0xAA);
                    sim.run_store(0x2000, 0x05, 0xAA, true, ext_bus, ts, off);
                    cases++;

                    if (sim.s0.pulses > 1) d0_extra += (sim.s0.pulses - 1);
                    d0_wrong += sim.s0.wrong_data;

                    if (sim.s1.pulses != 1) d1_extra++;
                    d1_wrong += sim.s1.wrong_data;

                    if (sim.s2.pulses != 1 || sim.s2.wrong_data != 0 ||
                        sim.s2.wrong_addr != 0 || sim.s2.rd_dir_conflict != 0) {
                        std::fprintf(stderr, "FAIL DUT2: speed=%s src=%s T%d off=%d pulses=%u wrong=%u conflict=%u\n",
                                     is_2x ? "2x" : "1x", ext_bus ? "ROM" : "WRAM",
                                     ts, off, sim.s2.pulses, sim.s2.wrong_data, sim.s2.rd_dir_conflict);
                        d2_err++;
                    }
                    if (sim.s3.pulses < 1) d3_dropped++;
                }
            }

            std::printf("  %s %4s (%2d cases): ungated +%u extra (%u wrong) | gate_only %u count_err (%u wrong) | gate+timing %u errs | naive_hdma %u dropped\n",
                        is_2x ? "2x" : "1x", ext_bus ? "ROM" : "WRAM", cases,
                        d0_extra, d0_wrong, d1_extra, d1_wrong, d2_err, d3_dropped);

            if (d0_extra == 0 || d0_wrong == 0) {
                std::fprintf(stderr, "FAIL: ungated did not fail in %s %s sweep\n",
                             is_2x ? "2x" : "1x", ext_bus ? "ROM" : "WRAM");
                fail = 1;
            }
            if (d2_err != 0) fail = 1;
        }
    }
    return fail;
}

static int test_vcart_contract() {
    SimHarness sim;
    sim.reset(false);
    std::printf("[Test 3] vcart_mbc_cache.v (commit 17b2980) write-handshake audit\n");

    // 4 MBC bank stores ($2000) with 2 ROM-source HDMA stalls on T1, then
    // 4 Save-RAM stores ($A000) with 2 ROM-source HDMA stalls on T1.
    const uint8_t STALE = 0xAA;
    for (int i = 0; i < 4; i++) {
        sim.run_idle_mcycle(0xC000, STALE);
        sim.run_store(0x2000, static_cast<uint8_t>(2 + i), STALE, (i == 1 || i == 3), true, 1, 0);
    }
    for (int i = 0; i < 4; i++) {
        sim.run_idle_mcycle(0xC000, STALE);
        sim.run_store(0xA000, static_cast<uint8_t>(0x30 + i), STALE, (i == 1 || i == 3), true, 1, 0);
    }

    std::printf("  vcart ungated   (no guard): mbc_ev=%u mbc_wrong_clk=%u | ram_starts=%u ram_wrong=%u ram_repeats=%u\n",
                sim.top.vc0_mbc_wr_events, sim.top.vc0_mbc_wrong_events,
                sim.top.vc0_ram_wr_starts, sim.top.vc0_ram_wr_wrong, sim.top.vc0_ram_wr_repeats);
    std::printf("  vcart gate_only (no guard): mbc_ev=%u mbc_wrong_clk=%u | ram_starts=%u ram_wrong=%u ram_repeats=%u\n",
                sim.top.vc1_mbc_wr_events, sim.top.vc1_mbc_wrong_events,
                sim.top.vc1_ram_wr_starts, sim.top.vc1_ram_wr_wrong, sim.top.vc1_ram_wr_repeats);
    std::printf("  vcart guarded   (wr_n+done): mbc_ev=%u mbc_wrong_clk=%u | ram_starts=%u ram_wrong=%u ram_repeats=%u\n",
                sim.top.vc2_mbc_wr_events, sim.top.vc2_mbc_wrong_events,
                sim.top.vc2_ram_wr_starts, sim.top.vc2_ram_wr_wrong, sim.top.vc2_ram_wr_repeats);

    int fail = 0;
    if (sim.top.vc0_mbc_wrong_events == 0 || sim.top.vc0_ram_wr_wrong == 0 || sim.top.vc0_ram_wr_repeats == 0) {
        std::fprintf(stderr, "FAIL: expected unguarded vcart to show stale MBC/RAM writes and repeats\n");
        fail = 1;
    }
    if (sim.top.vc2_mbc_wr_events != 4 || sim.top.vc2_mbc_wrong_events != 0 ||
        sim.top.vc2_ram_wr_starts != 4 || sim.top.vc2_ram_wr_wrong != 0 ||
        sim.top.vc2_ram_wr_repeats != 0) {
        std::fprintf(stderr, "FAIL: guarded vcart contract did not achieve 4/0/4/0/0\n");
        fail = 1;
    }
    return fail;
}

int main(int argc, char **argv) {
    Verilated::commandArgs(argc, argv);
    int fail = 0;
    fail |= test_3264_fixture();
    fail |= test_exhaustive_sweep();
    fail |= test_vcart_contract();
    if (fail) {
        std::fprintf(stderr, "cart_hdma_gate: FAILED\n");
        return 1;
    }
    std::printf("cart_hdma_gate: ALL CHECKS PASSED\n");
    return 0;
}
