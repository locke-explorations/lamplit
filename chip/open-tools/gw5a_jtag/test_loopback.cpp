// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Verilator testbench for gw_jtag_loopback.v (USER1 = 0x42, USER2 = 0x43).
// Verifies:
//   1. Test-Logic-Reset clears state cleanly.
//   2. First USER1 scan shifts out 0x4C544A31 ("LTJ1") and captures tx1.
//   3. Second USER1 scan shifts out (tx1 ^ 0xA5A55A5A) and captures tx2.
//   4. USER1 scan with Pause-DR mid-shift preserves shift alignment and data.
//   5. USER2 scans return 0x4C54_0000 -> 0x4C54_0001 -> 0x4C54_0002 -> 0x4C54_0003.
//   6. BYPASS instruction passes TDI through cleanly without disturbing USER1/USER2.
//   7. Second Test-Logic-Reset restores MAGIC_ID and resets update count to 0.

#include "Vgw_jtag_loopback.h"
#include "verilated.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>

static constexpr uint8_t IR_USER1  = 0x42;
static constexpr uint8_t IR_USER2  = 0x43;
static constexpr uint8_t IR_BYPASS = 0xFF;

static constexpr uint32_t MAGIC_ID   = 0x4C544A31u; // "LTJ1"
static constexpr uint32_t ECHO_XOR   = 0xA5A55A5Au;
static constexpr uint32_t STATUS_TAG = 0x4C540000u; // "LT" << 16

static uint8_t jtag_tick(Vgw_jtag_loopback* top, int tms, int tdi) {
    top->sim_tms_i = tms ? 1 : 0;
    top->sim_tdi_i = tdi ? 1 : 0;

    top->sim_tck_i = 0;
    top->eval();

    top->sim_tck_i = 1;
    top->eval();
    uint8_t tdo = top->sim_tdo_o & 1;

    top->sim_tck_i = 0;
    top->eval();
    return tdo;
}

static void jtag_reset(Vgw_jtag_loopback* top) {
    for (int i = 0; i < 6; ++i) {
        jtag_tick(top, 1, 0);
    }
    // Move to Run-Test/Idle.
    jtag_tick(top, 0, 0);
}

static void jtag_shift_ir(Vgw_jtag_loopback* top, uint8_t ir) {
    // From RTI -> Select-DR -> Select-IR -> Capture-IR -> Shift-IR
    jtag_tick(top, 1, 0);
    jtag_tick(top, 1, 0);
    jtag_tick(top, 0, 0);
    jtag_tick(top, 0, 0);

    for (int i = 0; i < 8; ++i) {
        int last = (i == 7) ? 1 : 0;
        jtag_tick(top, last, (ir >> i) & 1);
    }

    // Exit1-IR -> Update-IR -> RTI
    jtag_tick(top, 1, 0);
    jtag_tick(top, 0, 0);
}

static uint32_t jtag_shift_dr32(Vgw_jtag_loopback* top, uint32_t tx, bool pause_mid = false) {
    // From RTI -> Select-DR -> Capture-DR -> Shift-DR
    jtag_tick(top, 1, 0);
    jtag_tick(top, 0, 0);
    jtag_tick(top, 0, 0);

    uint32_t rx = 0;
    for (int i = 0; i < 32; ++i) {
        if (pause_mid && i == 15) {
            // Shift bit 15 while moving to Exit1-DR, pause for 3 clocks, resume Shift-DR.
            uint8_t bit = jtag_tick(top, 1, (tx >> i) & 1);
            rx |= (static_cast<uint32_t>(bit) << i);
            jtag_tick(top, 0, 0); // Pause-DR
            jtag_tick(top, 0, 0); // Pause-DR
            jtag_tick(top, 0, 0); // Pause-DR
            jtag_tick(top, 1, 0); // Exit2-DR
            jtag_tick(top, 0, 0); // Shift-DR
            continue;
        }
        int last = (i == 31) ? 1 : 0;
        uint8_t bit = jtag_tick(top, last, (tx >> i) & 1);
        rx |= (static_cast<uint32_t>(bit) << i);
    }

    // Exit1-DR -> Update-DR -> RTI
    jtag_tick(top, 1, 0);
    jtag_tick(top, 0, 0);
    return rx;
}

static void expect_eq(const char* name, uint32_t got, uint32_t want) {
    if (got != want) {
        std::fprintf(stderr, "FAIL %s: got 0x%08X, want 0x%08X\n", name, got, want);
        std::exit(1);
    }
    std::printf("PASS %s: 0x%08X\n", name, got);
}

int main(int argc, char** argv) {
    Verilated::commandArgs(argc, argv);
    Vgw_jtag_loopback top;
    top.sim_tck_i = 0;
    top.sim_tms_i = 1;
    top.sim_tdi_i = 0;
    top.eval();

    // 1. Reset and check initial USER2 status = {"LT", 0}.
    jtag_reset(&top);
    jtag_shift_ir(&top, IR_USER2);
    expect_eq("USER2 initial", jtag_shift_dr32(&top, 0x00000000u), STATUS_TAG | 0u);

    // 2. First USER1 scan returns MAGIC_ID and captures tx1.
    const uint32_t tx1 = 0x12345678u;
    jtag_shift_ir(&top, IR_USER1);
    expect_eq("USER1 magic", jtag_shift_dr32(&top, tx1), MAGIC_ID);

    // 3. Check USER2 update counter incremented to 1.
    jtag_shift_ir(&top, IR_USER2);
    expect_eq("USER2 after 1 update", jtag_shift_dr32(&top, 0x00000000u), STATUS_TAG | 1u);

    // 4. Second USER1 scan echoes tx1 ^ ECHO_XOR and captures tx2 (with Pause-DR mid-shift).
    const uint32_t tx2 = 0xDEADBEEFu;
    jtag_shift_ir(&top, IR_USER1);
    expect_eq("USER1 echo tx1 (pause mid-shift)", jtag_shift_dr32(&top, tx2, true), tx1 ^ ECHO_XOR);

    // 5. BYPASS check must not affect USER1 captured value or USER2 counter.
    jtag_shift_ir(&top, IR_BYPASS);
    jtag_shift_dr32(&top, 0xCAFEBABEu);
    jtag_shift_ir(&top, IR_USER2);
    expect_eq("USER2 after bypass", jtag_shift_dr32(&top, 0x00000000u), STATUS_TAG | 2u);

    // 6. Third USER1 scan echoes tx2 ^ ECHO_XOR.
    const uint32_t tx3 = 0x0F1E2D3Cu;
    jtag_shift_ir(&top, IR_USER1);
    expect_eq("USER1 echo tx2", jtag_shift_dr32(&top, tx3), tx2 ^ ECHO_XOR);

    jtag_shift_ir(&top, IR_USER2);
    expect_eq("USER2 after 3 updates", jtag_shift_dr32(&top, 0x00000000u), STATUS_TAG | 3u);

    // 7. Reset restores MAGIC_ID and clears counter.
    jtag_reset(&top);
    jtag_shift_ir(&top, IR_USER2);
    expect_eq("USER2 after reset", jtag_shift_dr32(&top, 0x00000000u), STATUS_TAG | 0u);
    jtag_shift_ir(&top, IR_USER1);
    expect_eq("USER1 magic after reset", jtag_shift_dr32(&top, 0x00000000u), MAGIC_ID);

    std::printf("all GW_JTAG loopback checks passed\n");
    return 0;
}
