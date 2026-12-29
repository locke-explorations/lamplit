#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Plays a cartridge through the console's slot in simulation, light part included. Compares every lit picture with ../../engine/uc.h
# and every write the game makes with the write strobes at the slot. Ends with an error if anything differs or two sides drive the same wires.
#   ./run.sh /path/to/chromatix game.gbc [pictures]      (needs verilator 5 and g++, a few seconds a picture)
# The first is ChromatiX 81ce565 with its submodule and ../../patch/chromatix-81ce565-light.patch applied. Settings: see README.md.
set -e
R="$(cd "$1" && pwd)/chromatix/verilog"; game="$(realpath "$2")"; pictures=${3:-40}
here="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$here/obj"; cd "$here/obj"
if [ -z "$KEEP" ] || [ ! -x model/Vslot_top ]; then      # KEEP=1 uses the last build again
  cp ../../../engine/dispinit.hex ../../../engine/tables.vh .; ln -sfn "$R/emu/CORE/BootROMs" BootROMs
  S=""; for f in emu/{audio_filter,audio_biquad_dsp,audio_iir1_dsp,cart,cartridge_interface,emu_system_top}.v emu/iir_filter.sv \
    emu/CORE/{cheatcodes.sv,dpramV.v,dpram_difV.v,gb.v,link.v,sprites.v,video.v,videoBypass.v} Gameboy_MiSTer/rtl/{hdma,timer}.v \
    light/{light_engine,light_tap}.v sim/{ereg_savestatev,dsp_model}.v; do S="$S $R/$f"; done
  verilator --cc --exe --build --assert --build-jobs 4 -O3 --x-assign fast --x-initial fast -Wno-fatal -Wno-lint -Wno-style -Wno-MULTIDRIVEN -Wno-BLKANDNBLK \
    -Wno-TIMESCALEMOD -Wno-WIDTH -CFLAGS "-O2 -I$here/../../engine" -I"$R/light" -I"$R/emu/CORE" ../slot_top.v $S "$here/../../engine/light_checks.sv" \
    "$here/../../whole/gb_vhdl.v" ../tb_slot.cpp --top-module slot_top -Mdir model > build.log 2>&1 || { grep -i "%error" build.log | head; exit 1; }
fi
./model/Vslot_top "$game" "$pictures" /dev/null /dev/null
