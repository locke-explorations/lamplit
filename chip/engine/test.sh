#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Simulates the light part alone on real frames and compares every pixel with uc.h.
#   ./test.sh                                (needs verilator 5 and g++, and python3 with numpy for made-up pictures)
#   ./test.sh frames.bin [skip] [count]      with your own pictures, the path as seen from this folder
# Make frames.bin with the runner in ../../scenes/test-garden:  DUMP=frames.bin EVERY=30 ./run glow.gbc cgb_boot_fast.bin 1 900 > /dev/null
# or leave it out: mkframes.py makes up pictures, with both sets of marks and plain marks
# It ends with an error if anything is wrong or nothing was compared.
set -e
cd "$(dirname "$0")"
[ $# -gt 0 ] || { python3 mkframes.py; set -- frames.bin; }
[ -f "$1" ] || { echo "can't find $1 (seen from $PWD)"; exit 1; }
verilator --cc --exe --build -j 4 -O3 --x-assign fast -Wno-fatal -Wno-lint -Wno-style -CFLAGS "-O2 -I$PWD" light_engine.v dsp_model.v tb.cpp --top-module chromatic_light -Mdir obj > obj.log 2>&1 || { tail -20 obj.log; exit 1; }
./obj/Vchromatic_light "$@"
