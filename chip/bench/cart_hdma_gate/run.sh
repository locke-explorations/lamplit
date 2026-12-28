#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
#
# Lints and runs the self-contained Verilator bench reproducing the ChromatiX
# (81ce565) HBlank-DMA cartridge write-strobe hazard and verifying the write
# gate, independent cart.v timing fix, and vcart_mbc_cache.v guard.
# Digital simulation analysis only — NOT a physical cartridge clearance.
set -euo pipefail
cd "$(dirname "$0")"
here="$PWD"
mkdir -p "$here/obj"

# 1. Strict standalone lint (0 warnings, 0 waivers)
verilator --lint-only -Wall \
  "$here/cart_hdma_gate_top.v" \
  "$here/cart_ctrl_model.v" \
  "$here/vcart_wr_contract_model.v" \
  --top-module cart_hdma_gate_top
echo "lint (cart_hdma_gate): 0 warnings, 0 waivers"

# 2. Build Verilator simulation
verilator --cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style \
  "$here/cart_hdma_gate_top.v" \
  "$here/cart_ctrl_model.v" \
  "$here/vcart_wr_contract_model.v" \
  "$here/tb_cart_hdma_gate.cpp" \
  --top-module cart_hdma_gate_top \
  -Mdir "$here/obj" > "$here/obj/build.log" 2>&1 || { tail -n 40 "$here/obj/build.log"; exit 1; }

# 3. Run reproduction + fix verification + vcart handshake audit
"$here/obj/Vcart_hdma_gate_top"
