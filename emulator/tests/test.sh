#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Checks the emulator's light against the chip's exact model, ../../chip/engine/uc.h, bit for bit.
#   SAMEBOY=/path/to/SameBoy ./test.sh [ucity.gbc]        (a patched, built checkout, as in ../build.sh; needs clang or gcc)
set -e
: "${SAMEBOY:?set SAMEBOY to a patched, built checkout of SameBoy 1.0.5}"
cd "$(dirname "$0")"; mkdir -p ../build; b=../build; CC=${CC:-cc}; CXX=${CXX:-c++}
[ -f $b/cgb_boot.h ] || python3 -c 'import sys; b=open(sys.argv[1],"rb").read(); print("static const unsigned char cgb_boot[] = {"+",".join(map(str,b))+"};")' \
  "$SAMEBOY/build/bin/BootROMs/cgb_boot_fast.bin" > $b/cgb_boot.h
cmp ../core/light.c "$SAMEBOY/Core/light.c"; cmp ../core/light.h "$SAMEBOY/Core/light.h"
$CC -O3 -std=c99 -Wall -Wextra -Werror -c ../core/light.c -o $b/light.o
$CC -O3 -w -std=gnu11 -D_GNU_SOURCE -I"$SAMEBOY" -I$b -c ../web/glue.c -o $b/glue.o
for t in test_light test_chip; do $CXX -O2 -Wall -Wextra -Werror -I../core -I../../chip/engine $t.cpp $b/light.o -lm -o $b/$t; done
$CXX -O2 -w -I../../chip/engine test_timing.cpp $b/glue.o "$SAMEBOY/build/lib/libsameboy.a" -lm -o $b/test_timing
$b/test_light
$b/test_timing ../../scenes/test-garden/glow.gbc 1500
[ -z "$1" ] || $b/test_timing "$1" 900 ../web/ucity-night.table "200-206:80"
