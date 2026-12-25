#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# The whole design: Game Boy core, light, memory controller, screen pipeline. Usage: run.sh <patched ChromatiX folder> <cartridge.gbc> [pictures]
# Writes frame_NNNN.ppm (what the core drew) and uvc_NNNN.ppm (what the panel is sent, 6 bits a color) into work/.
set -e; H="$(cd "$(dirname "$0")" && pwd)"; C="$(cd "$1" && pwd)"; G="$(realpath "$2")"; N=${3:-70}; R=$C/chromatix/verilog
mkdir -p $H/work; cd $H/work; cp ../*.init ../buttons.hex ../sim.v $R/light/dispinit.hex $R/light/tables.vh .
python3 - "$G" <<'P'
import sys
d=open(sys.argv[1],'rb').read(); d=d+b'\xff'*(8*1024*1024-len(d)) # same layout as ChromatiX's own simulation: one byte a line
open('sim_cart_rom.init','w').write(''.join('%02x\n'%b for b in d))
P
ln -sfn $R/emu/CORE/BootROMs BootROMs
S=""; for f in emu/audio_filter.v emu/audio_biquad_dsp.v emu/audio_iir1_dsp.v emu/cart.v emu/cartridge_interface.v emu/emu_system_top.v emu/iir_filter.sv emu/CORE/{cheatcodes.sv,dpramV.v,dpram_difV.v,gb.v,link.v,sprites.v,video.v,videoBypass.v} Gameboy_MiSTer/rtl/{hdma,timer}.v light/{light_engine,light_tap}.v; do S="$S $R/$f"; done; S="$S $H/../engine/light_checks.sv"
${VERILATOR:-verilator} --cc --exe --build --assert --build-jobs 4 -O3 --x-assign fast --x-initial fast -Wno-fatal -Wno-lint -Wno-style -Wno-MULTIDRIVEN -Wno-BLKANDNBLK -Wno-TIMESCALEMOD -Wno-WIDTH -MAKEFLAGS "CXX=g++ LINK=g++ AR=ar" \
 -CFLAGS "-O2 -march=native" -I$R/light -I$R/emu/CORE sim.v $S ../gb_vhdl.v $R/sim/{ereg_savestatev,gb_buttons,gb_lcd_capture,uvc_capture,dffc,gb_cart_ram,dsp_model}.v ../oddr_verilog.v ../tb_hw.cpp --top-module sim -Mdir obj > build.log 2>&1 || { grep -i error build.log | head; exit 1; }
./obj/Vsim +frames=$N +every=1 ${BOARD:-}   # BOARD=+newboard: the revised board (strap low, cartridge power switched)
