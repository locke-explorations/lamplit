#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# build.sh rtl|gate [netlist.v] [dir]
set -e; K=$1; cd BENCH; R=CHROMATIX/chromatix/verilog; D=${3:-$K}; mkdir -p $D; cp $R/light/dispinit.hex $R/light/tables.vh CHROMATIX/build/gateware/*.init $D/; cp CHROMATIX/light_demo.hex $D/; ln -sfn $R/emu/CORE/BootROMs $D/BootROMs; cd $D
if [ $K = rtl ]; then S="${TOP:-CHROMATIX/build/gateware/chromatic.v}"; for f in emu/audio_filter.v emu/audio_biquad_dsp.v emu/audio_iir1_dsp.v emu/cart.v emu/cartridge_interface.v emu/emu_system_top.v emu/iir_filter.sv emu/dpram_demo.v emu/CORE/{cheatcodes.sv,dpramV.v,dpram_difV.v,gb.v,link.v,sprites.v,video.v,videoBypass.v} Gameboy_MiSTer/rtl/{hdma,timer}.v light/{light_engine,light_tap}.v sim/ereg_savestatev.v; do S="$S $R/$f"; done; S="$S CHROMATIX/syn/gb_vhdl.v BENCH/small.v -I$R/light -I$R/emu/CORE"; else S=$2; fi
verilator --cc --exe --build --build-jobs 2 -O3 --pins-inout-enables --x-assign 0 --x-initial 0 -Wno-fatal -Wno-lint -Wno-style -Wno-MULTIDRIVEN -Wno-BLKANDNBLK -Wno-TIMESCALEMOD -Wno-WIDTH -Wno-PINMISSING -MAKEFLAGS "CXX=g++ LINK=g++ AR=ar" -CFLAGS "-O2 -march=native" $S ../prims.v ../dsp_model.v ../tb.cpp --top-module chromatic -Mdir obj > build.log 2>&1 || { grep -i "error" build.log | cut -c1-300 | head -20; exit 1; }
echo built $D
