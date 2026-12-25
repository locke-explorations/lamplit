#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Runs a cartridge on the console's Game Boy core plus the light part, and compares every lit picture with ../engine/uc.h.
#   ./run.sh /path/to/chromatix game.gbc [pictures] [chip.bin]      (needs verilator 5 and g++, about a second a picture)
# The first is ChromatiX 81ce565 with its submodule and ../patch/chromatix-81ce565-light.patch applied.
# KEYS=1:700:B in front holds B from picture 1 to 699, the last number isn't part of it.
# chip.bin gets the chip's own pictures, for ../../emulator/tests/compare_with_chip.py.
set -e
R="$(cd "$1" && pwd)/chromatix/verilog"; game="$(realpath "$2")"; pictures=${3:-60}; out="${4:-/dev/null}"; case $out in /*) ;; *) out="$PWD/$out";; esac
here="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$here/obj"; cd "$here/obj"
cp ../../engine/dispinit.hex ../../engine/tables.vh .; ln -sfn "$R/emu/CORE/BootROMs" BootROMs
S=""; for f in emu/{audio_filter,audio_biquad_dsp,audio_iir1_dsp,cart,cartridge_interface,emu_system_top}.v emu/iir_filter.sv \
  emu/CORE/{cheatcodes.sv,dpramV.v,dpram_difV.v,gb.v,link.v,sprites.v,video.v,videoBypass.v} Gameboy_MiSTer/rtl/{hdma,timer}.v \
  light/{light_engine,light_tap}.v sim/{ereg_savestatev,dsp_model}.v; do S="$S $R/$f"; done
S="$S $here/../engine/light_checks.sv"      # stops the run if the light part breaks one of its promises, see there
verilator --cc --exe --build --assert --build-jobs 4 -O3 --x-assign fast --x-initial fast -Wno-fatal -Wno-lint -Wno-style -Wno-MULTIDRIVEN -Wno-BLKANDNBLK \
  -Wno-TIMESCALEMOD -Wno-WIDTH -CFLAGS "-O2 -I$here/../engine" -I"$R/light" -I"$R/emu/CORE" ../sim_top.v $S ../../whole/gb_vhdl.v ../tb_gb.cpp \
  --top-module sim_top -Mdir model > build.log 2>&1 || { grep -i "%error" build.log | head; exit 1; }
./model/Vsim_top "$game" "$pictures" "$out" /dev/null 0
