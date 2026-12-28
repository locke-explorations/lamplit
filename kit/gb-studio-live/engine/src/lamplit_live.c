// lamplit_live.c: real-time Lamplit format-1 hardware light driver for GB Studio 4.3.3.
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations

#include "lamplit_live.h"

#ifdef LAMPLIT_LIVE_HOST
#include "lamplit_live_host_mock.h"
#ifndef LAMPLIT_LIVE_BANKED
#define LAMPLIT_LIVE_BANKED
#endif
#ifndef LAMPLIT_LIVE_OLDCALL
#define LAMPLIT_LIVE_OLDCALL
#endif
#else
#pragma bank 255
#include <gbdk/platform.h>
#include "vm.h"
#define LAMPLIT_LIVE_ADDR      (*(volatile uint8_t *)LAMPLIT_LIVE_ADDR_REG)
#define LAMPLIT_LIVE_DATA      (*(volatile uint8_t *)LAMPLIT_LIVE_DATA_REG)
#define LAMPLIT_LIVE_BANKED    BANKED
#define LAMPLIT_LIVE_OLDCALL   OLDCALL
#endif

static uint8_t lamplit_live_clamp_u8(int16_t value, uint8_t max_value) {
    if (value < 0) return 0u;
    if (value > (int16_t)max_value) return max_value;
    return (uint8_t)value;
}

uint8_t lamplit_live_found(void) {
    // Check $FF78 == $4C first, and only on match check $FF79 == $01.
    // Performs zero writes on stock GBC ($FF) or unsupported formats ($02, etc.).
    if (LAMPLIT_LIVE_ADDR != LAMPLIT_LIVE_PRESENT) {
        return 0u;
    }
    return (LAMPLIT_LIVE_DATA == LAMPLIT_LIVE_FORMAT) ? 1u : 0u;
}

uint8_t lamplit_live_set_table(const uint8_t *table132) {
    uint8_t i;
    uint8_t ctrl;
    if (!table132 || !lamplit_live_found()) {
        return 0u;
    }
    // Preserve target bit 1 while clearing bit 0 during staging so two-set
    // transitions do not momentarily bind attr-bit-4 tiles to the first set.
    ctrl = (uint8_t)(table132[LAMPLIT_LIVE_TABLE_SIZE - 1u] & 0x03u);
    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_CONTROL;
    LAMPLIT_LIVE_DATA = (uint8_t)(ctrl & 0x02u);

    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_FIRST;
    for (i = 0u; i < (uint8_t)(LAMPLIT_LIVE_TABLE_SIZE - 1u); i++) {
        LAMPLIT_LIVE_DATA = table132[i];
    }
    // $FF78 auto-incremented to $C3 after writing $C2.
    LAMPLIT_LIVE_DATA = ctrl;
    return 1u;
}

uint8_t lamplit_live_set_one(const uint8_t *table68) {
    uint8_t i;
    uint8_t ctrl;
    if (!table68 || !lamplit_live_found()) {
        return 0u;
    }
    // One-set tables always keep bit 1 clear ($00 or $01).
    ctrl = (uint8_t)(table68[LAMPLIT_LIVE_ONE_SET_SIZE - 1u] & 0x01u);
    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_CONTROL;
    LAMPLIT_LIVE_DATA = LAMPLIT_LIVE_CTRL_OFF_ONE;

    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_FIRST_BKG;
    for (i = 0u; i < (uint8_t)(LAMPLIT_LIVE_ONE_SET_SIZE - 1u); i++) {
        LAMPLIT_LIVE_DATA = table68[i];
    }
    // $FF78 auto-incremented to $C3 after writing $C2.
    LAMPLIT_LIVE_DATA = ctrl;
    return 1u;
}

uint8_t lamplit_live_set_mark(uint8_t addr, uint8_t mark) {
    if (!lamplit_live_found()) {
        return 0u;
    }
    if (addr < LAMPLIT_LIVE_FIRST || addr > LAMPLIT_LIVE_MARK_LAST) {
        return 0u;
    }
    LAMPLIT_LIVE_ADDR = addr;
    LAMPLIT_LIVE_DATA = mark;
    return 1u;
}

uint8_t lamplit_live_set_ambient(uint8_t r, uint8_t g, uint8_t b) {
    if (!lamplit_live_found()) {
        return 0u;
    }
    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_AMBIENT;
    LAMPLIT_LIVE_DATA = r;
    LAMPLIT_LIVE_DATA = g;
    LAMPLIT_LIVE_DATA = b;
    return 1u;
}

uint8_t lamplit_live_set_control(uint8_t ctrl) {
    if (!lamplit_live_found()) {
        return 0u;
    }
    LAMPLIT_LIVE_ADDR = LAMPLIT_LIVE_CONTROL;
    LAMPLIT_LIVE_DATA = (uint8_t)(ctrl & 0x03u);
    return 1u;
}

// ---- GB Studio 4.3.3 GBVM native wrappers (VM_CALL_NATIVE) ----

// Writes 1 (format-1 hardware present) or 0 into FN_ARG0.
void lamplit_live_vm_found(SCRIPT_CTX *THIS) LAMPLIT_LIVE_OLDCALL LAMPLIT_LIVE_BANKED {
    *(uint16_t *)VM_REF_TO_PTR(FN_ARG0) = (uint16_t)lamplit_live_found();
}

// Stack args (push order): r (FN_ARG2), g (FN_ARG1), b (FN_ARG0).
void lamplit_live_vm_ambient(SCRIPT_CTX *THIS) LAMPLIT_LIVE_OLDCALL LAMPLIT_LIVE_BANKED {
    int16_t r = *(int16_t *)VM_REF_TO_PTR(FN_ARG2);
    int16_t g = *(int16_t *)VM_REF_TO_PTR(FN_ARG1);
    int16_t b = *(int16_t *)VM_REF_TO_PTR(FN_ARG0);
    (void)lamplit_live_set_ambient(
        lamplit_live_clamp_u8(r, 255u),
        lamplit_live_clamp_u8(g, 255u),
        lamplit_live_clamp_u8(b, 255u)
    );
}

// Stack args (push order): addr (FN_ARG1), mark (FN_ARG0).
void lamplit_live_vm_mark(SCRIPT_CTX *THIS) LAMPLIT_LIVE_OLDCALL LAMPLIT_LIVE_BANKED {
    int16_t addr = *(int16_t *)VM_REF_TO_PTR(FN_ARG1);
    int16_t mark = *(int16_t *)VM_REF_TO_PTR(FN_ARG0);
    if (addr < (int16_t)LAMPLIT_LIVE_FIRST || addr > (int16_t)LAMPLIT_LIVE_MARK_LAST) {
        return;
    }
    (void)lamplit_live_set_mark((uint8_t)addr, lamplit_live_clamp_u8(mark, 255u));
}

// Stack args (push order): ctrl (FN_ARG0), strictly 0..3.
void lamplit_live_vm_control(SCRIPT_CTX *THIS) LAMPLIT_LIVE_OLDCALL LAMPLIT_LIVE_BANKED {
    int16_t ctrl = *(int16_t *)VM_REF_TO_PTR(FN_ARG0);
    if (ctrl < 0 || ctrl > 3) {
        return;
    }
    (void)lamplit_live_set_control((uint8_t)ctrl);
}
