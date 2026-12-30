#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Simulates the light part alone on real frames and compares every pixel with uc.h.
#   ./test.sh                                (needs verilator 5 and g++, and python3 with numpy for made-up pictures. About a minute)
#   CXX=clang++ ./test.sh                    builds the simulations with another compiler. g++ is the one that CI goes by
#   ./test.sh frames.bin [skip] [count]      with your own pictures, the path as seen from this folder
# Make frames.bin with the runner in ../../scenes/test-garden:  DUMP=frames.bin EVERY=30 ./run glow.gbc cgb_boot_fast.bin 1 900 > /dev/null
# or leave it out: mkframes.py makes up pictures, with both sets of marks and plain marks. Then it also
#   - lets verilator read the source for mistakes (lint.vlt lists the warnings that were looked at),
#   - checks both zeroed and non-zero (POISON=1) PSRAM against uc.h,
#   - sends pixels and table bytes across the two clocks, with fixed phase and clock jitter (tap_test.cpp),
#   - plants faults, and each has to be caught.
# It ends with an error if anything is wrong or nothing was compared. light_checks.sv watches every run.
set -e
cd "$(dirname "$0")"; here=$PWD
sim='--cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style'
[ -z "$CXX" ] || sim="$sim -MAKEFLAGS CXX=$CXX -MAKEFLAGS LINK=$CXX"
build() { log=$1.log; shift; verilator $sim "$@" > "$log" 2>&1 || { tail -20 "$log"; exit 1; }; }
mkdir -p obj
build obj/engine --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" light_engine.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/engine
[ $# -eq 0 ] || { [ -f "$1" ] || { echo "can't find $1 (seen from $here)"; exit 1; }; exec ./obj/engine/Vchromatic_light "$@"; }

verilator --lint-only -Wall lint.vlt light_tap.v light_engine.v dsp_model.v --top-module light_tap
verilator --lint-only -Wall -DLT_NO_DSP lint.vlt light_tap.v light_engine.v --top-module light_tap
echo "lint: nothing new"
python3 mkframes.py
./obj/engine/Vchromatic_light frames.bin
env POISON=1 ./obj/engine/Vchromatic_light frames.bin

build obj/nodsp --build-jobs 4 --x-assign fast -DLT_NO_DSP -CFLAGS "-O2 -I$here" light_engine.v light_checks.sv "$here/tb.cpp" --top-module chromatic_light -Mdir obj/nodsp
./obj/nodsp/Vchromatic_light frames.bin 0 4

build obj/base20 --build-jobs 4 --x-assign fast -GBASE="23'h200000" -CFLAGS "-O2 -I$here -DLIGHT_BASE=0x200000u" light_engine.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/base20
./obj/base20/Vchromatic_light frames.bin 0 4

tap() { build "obj/$1" --build-jobs 4 --x-assign unique --x-initial unique "$2" tap_stub.v "$here/tap_test.cpp" --top-module light_tap -Mdir "obj/$1"; }
tap tap light_tap.v; ./obj/tap/Vlight_tap

# A test that never says no proves nothing. Plant faults in the engine, checks and crossing; each has to be caught
caught() { what=$1; shift; if "$@" > obj/planted.log 2>&1; then echo "NOT CAUGHT: $what"; exit 1; fi; echo "planted and caught: $what"; }
sed 's/?4.d9:ph\[8\]/?4'"'"'d8:ph[8]/' light_engine.v > obj/wrong_weight.v; ! cmp -s light_engine.v obj/wrong_weight.v
build obj/weight --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" obj/wrong_weight.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/weight
caught "one light weight is 8 instead of 9" ./obj/weight/Vchromatic_light frames.bin
caught "the memory answers so late that a row isn't stored in time" env SLOW=400 ./obj/engine/Vchromatic_light frames.bin
caught "marks written faster than they can be stored" env REWRITE=2 ./obj/engine/Vchromatic_light frames.bin
sed 's/assign mtake=mw&!cv2&!cw_we&!ph\[0\];/assign mtake=mw\&!cv2\&!cw_we;/' light_engine.v > obj/rdw_acr.v; ! cmp -s light_engine.v obj/rdw_acr.v
build obj/rdw --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" obj/rdw_acr.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/rdw
caught "material write collides with pixel mark read on acr" ./obj/rdw/Vchromatic_light frames.bin 0 1
sed 's/if(rst) mw<=0; else if(reg_we&&(reg_a\[7\]\^reg_a\[6\])) begin mw<=1; mwa<=reg_a\[6:0\]; mwd<=reg_d; end else if(mtake) mw<=0;/if(reg_we\&\&(reg_a[7]^reg_a[6])) begin mw<=1; mwa<=reg_a[6:0]; mwd<=reg_d; end else if(mtake||rst) mw<=0;/' light_engine.v > obj/rst_mw.v; ! cmp -s light_engine.v obj/rst_mw.v
build obj/rstmw --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" obj/rst_mw.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/rstmw
caught "register write during reset leaves mw set" ./obj/rstmw/Vchromatic_light frames.bin 0 1
sed 's/assign row_wd=has_light?in_w\[31:16\]:16.d0;/assign row_wd=in_w[31:16];/' light_engine.v > obj/no_has_light.v; ! cmp -s light_engine.v obj/no_has_light.v
build obj/nohl --build-jobs 4 --x-assign fast -CFLAGS "-O2 -I$here" obj/no_has_light.v light_checks.sv dsp_model.v "$here/tb.cpp" --top-module chromatic_light -Mdir obj/nohl
caught "uninitialized PSRAM leaks into first lit frames" env POISON=1 ./obj/nohl/Vchromatic_light frames.bin 0 4
sed 's/reg pv,fs,rw;/reg pv,fs,rw; reg [15:0] late;/; s/pv<=fire_px&~rst;/late<={late[14:0],fire_px\&~rst}; pv<=late[15];/' light_tap.v > obj/late_tap.v; grep -q 'pv<=late' obj/late_tap.v
tap late obj/late_tap.v; caught "pixels announced after the next one has arrived" ./obj/late/Vlight_tap
sed 's/fire_px=(new_px|pend)&(gap==4.d0);/fire_px=new_px;/' light_tap.v > obj/nojit_tap.v; ! cmp -s light_tap.v obj/nojit_tap.v
tap nojit obj/nojit_tap.v; caught "clock jitter pushes two pixels closer than 16 clocks" ./obj/nojit/Vlight_tap
echo "all good"
