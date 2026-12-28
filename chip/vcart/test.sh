#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Lints and co-simulates the GW_JTAG -> PSRAM virtual-cartridge bridge and external .table
# auto-boot loader alongside the real chip/engine/light_engine.v and uc.h reference model.
#   ./test.sh    (needs verilator 5 and g++)
set -e
cd "$(dirname "$0")"; here=$PWD
repo=$(cd "$here/../.." && pwd)
eng="$repo/chip/engine"

# Strict lint with ZERO waivers on our standalone RTL modules
verilator --lint-only -Wall "$here/jtag_vcart_bridge.v" --top-module jtag_vcart_bridge
verilator --lint-only -Wall "$here/table_autoload.v" --top-module table_autoload
verilator --lint-only -Wall -I"$eng" "$eng/lint.vlt" \
  "$here/vcart_top_sim.v" "$here/jtag_vcart_bridge.v" "$here/table_autoload.v" \
  "$eng/light_engine.v" "$eng/dsp_model.v" --top-module vcart_top_sim
echo "lint: clean (0 warnings)"

# Build co-simulation binary (needs dispinit.hex in working directory for light_pixel)
mkdir -p "$here/obj/sim"
ln -sf "$eng/dispinit.hex" "$here/dispinit.hex"
trap 'rm -f "$here/dispinit.hex"' EXIT

verilator --cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style \
  --build-jobs 4 --x-assign fast \
  -I"$eng" \
  -CFLAGS "-O2 -I$eng" \
  "$here/vcart_top_sim.v" "$here/jtag_vcart_bridge.v" "$here/table_autoload.v" \
  "$eng/light_engine.v" "$eng/dsp_model.v" "$here/tb_vcart.cpp" \
  --top-module vcart_top_sim -Mdir "$here/obj/sim" > "$here/obj/sim.log" 2>&1 || { tail -30 "$here/obj/sim.log"; exit 1; }

"$here/obj/sim/Vvcart_top_sim" "$repo/scenes/test-garden/glow.gbc" "$repo/emulator/web/ucity-night.table"
echo "vcart co-sim: all good"
