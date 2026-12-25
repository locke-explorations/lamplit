#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# builds demo2.bin, demo4.bin and demo-lake.bin, the programs that rom.js puts in front of every scene. Needs RGBDS 1.0.1
set -e
cd "$(dirname "$0")"
build() {
rgbasm $2 -o demo.o demo.asm
rgblink -o $1 demo.o
rgbfix -C -v -p 0 -t GLOW $1
}
build demo2.bin "-D GLOW_P=2"
build demo4.bin "-D GLOW_P=4"
build demo-lake.bin "-D GLOW_P=2 -D GLOW_LAKE=80"
rm demo.o
