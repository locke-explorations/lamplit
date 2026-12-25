#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Simulates the light part alone on real frames and compares every pixel with uc.h.
#   ./test.sh                                (needs verilator 5 and g++, and python3 with numpy for made-up pictures. About a minute)
#   ./test.sh frames.bin [skip] [count]      with your own pictures, the path as seen from this folder
# Make frames.bin with the runner in ../../scenes/test-garden:  DUMP=frames.bin EVERY=30 ./run glow.gbc cgb_boot_fast.bin 1 900 > /dev/null
# or leave it out: mkframes.py makes up pictures, with both sets of marks and plain marks. Then it also
#   - lets verilator read the source for mistakes (lint.vlt lists the warnings that were looked at),
#   - sends pixels and table bytes across the two clocks (tap_test.cpp),
#   - plants four faults, and each has to be caught.
# It ends with an error if anything is wrong or nothing was compared. light_checks.sv watches every run.
set -e
cd "$(dirname "$0")"; here=$PWD
sim='--cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style'
build() { log=$1.log; shift; verilator $sim "$@" > "$log" 2>&1 || { tail -20 "$log"; exit 1; }; }
mkdir -p obj
build obj/engine --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" light_engine.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/engine
[ $# -eq 0 ] || { [ -f "$1" ] || { echo "can't find $1 (seen from $here)"; exit 1; }; exec ./obj/engine/Vchromatic_light "$@"; }

verilator --lint-only -Wall lint.vlt light_tap.v light_engine.v dsp_model.v --top-module light_tap; echo "lint: nothing new"
python3 mkframes.py; ./obj/engine/Vchromatic_light frames.bin

tap() { build "obj/$1" --build-jobs 4 --x-assign unique --x-initial unique "$2" tap_stub.v "$here/tap_test.cpp" --top-module light_tap -Mdir "obj/$1"; }
tap tap light_tap.v; ./obj/tap/Vlight_tap

# A test that never says no proves nothing. So: a fault in the picture part, two promises broken from outside, and a crossing that comes too late
caught() { what=$1; shift; if "$@" > obj/planted.log 2>&1; then echo "NOT CAUGHT: $what"; exit 1; fi; echo "planted and caught: $what"; }
sed 's/?4.d9:ph\[8\]/?4'"'"'d8:ph[8]/' light_engine.v > obj/wrong_weight.v; ! cmp -s light_engine.v obj/wrong_weight.v
build obj/weight --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" obj/wrong_weight.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/weight
caught "one light weight is 8 instead of 9" ./obj/weight/Vchromatic_light frames.bin
caught "the memory answers so late that a row isn't stored in time" env SLOW=400 ./obj/engine/Vchromatic_light frames.bin
caught "marks written faster than they can be stored" env REWRITE=2 ./obj/engine/Vchromatic_light frames.bin
sed 's/reg pv,fs,rw;/reg pv,fs,rw; reg [15:0] late;/; s/pv<=ps\[2\]^ps\[1\];/late<={late[14:0],ps[2]^ps[1]}; pv<=late[15];/' light_tap.v > obj/late_tap.v; grep -q 'pv<=late' obj/late_tap.v
tap late obj/late_tap.v; caught "pixels announced after the next one has arrived" ./obj/late/Vlight_tap
echo "all good"
