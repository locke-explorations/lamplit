#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# From a patched ChromatiX to the netlist of light-demo-4.fs. Needs yosys (0.72, d7023d2a3) and python3.
# usage: make-netlist.sh <patched ChromatiX> <chip/layout folder> <gb_vhdl.v> <out.json>
set -e
C=$(realpath "$1"); L=$(realpath "$2"); V=$(realpath "$3"); O=$4; case $O in /*) ;; *) O=$PWD/$O;; esac
cd "$C"; mkdir -p syn build/gateware
cp "$V" syn/gb_vhdl.v
cp "$L"/chromatic.v build/gateware/
# yosys looks for start contents in the folder it runs in
cp -r chromatix/verilog/emu/CORE/BootROMs .
cp chromatix/verilog/light/dispinit.hex chromatix/verilog/light/tables.vh .
cp "$L"/chromatic_mem*.init "$L"/light_demo.hex .
yosys -q -l syn/yosys.log "$L"/synth.ys
python3 "$L"/fixneg.py syn/demo2.json syn/fixed.json
python3 "$L"/markce.py syn/fixed.json "$O" emu_system_top.u_gb.gb_savestates.n569_q
if command -v sha256sum > /dev/null; then sha256sum "$O"; else shasum -a 256 "$O"; fi
