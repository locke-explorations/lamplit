#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Lints vcart_mbc_cache.v with zero waivers, then co-simulates it (hclk=16.78 MHz,
# LINES=64, 0 BSRAM) alongside real chromatic_light (BASE=23'h200000, xclk=67.11 MHz)
# sharing one MultiPortRAMCtrl-priority PSRAM (vcart > screen > light).
set -e
cd "$(dirname "$0")"; here=$PWD
eng="$here/../engine"
mkdir -p "$here/obj"

# 1. Strict standalone lint: 0 warnings, 0 waivers
verilator --lint-only -Wall "$here/vcart_mbc_cache.v" --top-module vcart_mbc_cache
echo "lint (vcart_mbc_cache.v): 0 warnings, 0 waivers"

# 2. Prepare runtime inputs inside obj/ (never writes into chip/engine/)
cp -f "$eng/dispinit.hex" "$here/obj/dispinit.hex"
(cd "$here/obj" && python3 "$eng/mkframes.py")

# 3. Build Verilator co-simulation with real light_engine.v + light_checks.sv
sim='--cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style'
verilator $sim --build-jobs 4 --x-assign fast \
  -I"$eng" -CFLAGS "-O2 -I$eng" \
  "$here/vcart_cache_top_sim.v" \
  "$here/vcart_mbc_cache.v" \
  "$eng/light_engine.v" \
  "$eng/light_checks.sv" \
  "$eng/dsp_model.v" \
  "$here/tb_vcart_cache.cpp" \
  --top-module vcart_cache_top_sim \
  -Mdir "$here/obj" > "$here/obj/build.log" 2>&1 || { tail -30 "$here/obj/build.log"; exit 1; }

# 4. Run full MBC unit suite + 4-workload co-sim with real chromatic_light & uc.h
(cd "$here/obj" && ./Vvcart_cache_top_sim frames.bin "$here/../../scenes/test-garden/glow.gbc")
echo "vcart_cache co-sim: all good"
