#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Builds the test cartridge, and the runner that films it in SameBoy with and without the light.
#   SAMEBOY=/path/to/SameBoy ./build.sh        (needs rgbasm, rgblink, rgbfix, python3 + numpy, a C compiler)
# SAMEBOY is a checkout of github.com/LIJI32/SameBoy at v1.0.5 with ../../emulator/sameboy-1.0.5-light.patch applied,
# built once with "make lib bootroms build/bin/BootROMs/cgb_boot_fast.bin". Leave SAMEBOY unset to build only the cartridge.
set -e
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$here/build"; cd "$here/build"
python3 ../mk.py
rgbasm -o glow.o ../glow.asm
rgblink -m glow.map -o glow.gbc glow.o
rgbfix -C -v -t GLOW -p 0 glow.gbc
[ -n "$SAMEBOY" ] || exit 0
${CC:-cc} -O2 -w -I"$SAMEBOY" ../run.c "$SAMEBOY/build/lib/libsameboy.a" -lm -o run
echo "try: ./build/run glow.gbc $SAMEBOY/build/bin/BootROMs/cgb_boot_fast.bin 1 600 > lit.rgb   (raw 160x144 rgb24, 60 a second)"
