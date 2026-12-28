#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Lints gw_jtag_loopback.v and gw_jtag_empty.v with Verilator (-Wall, zero
# warnings) and runs the end-to-end USER1/USER2 simulation testbench.
set -e
cd "$(dirname "$0")"
here=$PWD
obj="$here/obj"
mkdir -p "$obj"

echo "lint: gw_jtag_empty.v"
verilator --lint-only -Wall gw_jtag_empty.v --top-module gw_jtag_empty

echo "lint: gw_jtag_loopback.v (USE_SIM_STUB)"
verilator --lint-only -Wall -DUSE_SIM_STUB gw_jtag_loopback.v --top-module gw_jtag_loopback

echo "build: gw_jtag_loopback simulation"
verilator --cc --exe --build --assert -Wall -DUSE_SIM_STUB \
    --build-jobs 4 \
    gw_jtag_loopback.v "$here/test_loopback.cpp" \
    --top-module gw_jtag_loopback -Mdir "$obj"

echo "run: gw_jtag_loopback simulation"
"$obj/Vgw_jtag_loopback"
