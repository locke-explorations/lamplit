#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Unified Lamplit 2.0 hardware system lint, warm-reset CDC verifier, and
# 4-proof Verilator co-simulation (jtag_vcart_bridge + table_autoload +
# vcart_mbc_cache + hardened light_cdc + fast chromatic_light at BASE=23'h200000).
#   ./run.sh    (needs verilator 5, g++, python3 with numpy)
set -e
cd "$(dirname "$0")"; here=$PWD
repo=$(cd "$here/../.." && pwd)
eng="$repo/chip/engine"
vc="$repo/chip/vcart"
vcc="$repo/chip/vcart_cache"
mkdir -p "$here/obj"

# 1. Zero-flash safety guard: no SPI/QSPI flash opcodes or signals in vcart_system
if grep -rnE -i '\b(spi_|qspi_|flash_|w25q|spi_flash)\b' "$here/vcart_system_top.v" "$here/sim_vcart_system.cpp"; then
  echo "FAIL: unexpected flash reference in chip/vcart_system/"
  exit 1
fi
echo "flash guard: clean (0 flash signals or opcodes)"

# 2. Strict lint (0 warnings, 0 waivers on vcart_system_top.v)
verilator --lint-only -Wall -I"$eng" "$eng/lint.vlt" \
  "$here/vcart_system_top.v" \
  "$vc/jtag_vcart_bridge.v" \
  "$vc/table_autoload.v" \
  "$vcc/vcart_mbc_cache.v" \
  "$eng/light_tap.v" \
  "$eng/light_engine.v" \
  "$eng/dsp_model.v" \
  --top-module vcart_system_top
echo "lint: clean (0 warnings)"

# 3. Exhaustive warm-reset toggle sweep on light_tap.v / light_cdc
verilator --cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style \
  --build-jobs 4 --x-assign unique --x-initial unique \
  "$eng/light_tap.v" "$eng/tap_stub.v" "$here/tb_tap_reset.cpp" \
  --top-module light_tap -Mdir "$here/obj/tap_rst" > "$here/obj/tap_rst.log" 2>&1 || { tail -30 "$here/obj/tap_rst.log"; exit 1; }
"$here/obj/tap_rst/Vlight_tap"

# 4. Prepare runtime inputs inside obj/ (never dirties chip/engine/)
cp -f "$eng/dispinit.hex" "$here/obj/dispinit.hex"
(cd "$here/obj" && python3 "$eng/mkframes.py")

# 5. Build unified system co-simulation with light_checks.sv bound to chromatic_light
verilator --cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style \
  --build-jobs 4 --x-assign fast \
  -I"$eng" -CFLAGS "-O2 -I$eng" \
  "$here/vcart_system_top.v" \
  "$vc/jtag_vcart_bridge.v" \
  "$vc/table_autoload.v" \
  "$vcc/vcart_mbc_cache.v" \
  "$eng/light_tap.v" \
  "$eng/light_engine.v" \
  "$eng/light_checks.sv" \
  "$eng/dsp_model.v" \
  "$here/sim_vcart_system.cpp" \
  --top-module vcart_system_top \
  -Mdir "$here/obj/sys" > "$here/obj/sys.log" 2>&1 || { tail -40 "$here/obj/sys.log"; exit 1; }

# 6. Run all 4 end-to-end proofs
(cd "$here/obj" && ./sys/Vvcart_system_top frames.bin "$repo/scenes/test-garden/glow.gbc" "$repo/emulator/web/ucity-night.table")
echo "vcart_system co-sim: all good"
