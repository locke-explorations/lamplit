#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Builds the five stress cartridges next to this file. Needs RGBDS (made with 1.0.4), rgbasm, rgblink and rgbfix in the PATH.
# rom, wram, cram: where the HBlank DMA copies from. fastrom, fastwram: the same at double speed.
set -e
cd "$(dirname "$0")"; K=../../../../kit
mk() { n=$1; shift; rgbasm -I $K/rgbds -I $K/example/rgbds "$@" -o "$n.o" main.asm; rgblink -o "$n.gbc" "$n.o"; rgbfix -C -v -p 0xff -m 0x1b -r 4 -t STRESS "$n.gbc"; rm "$n.o"; }
mk rom '-DSRC=$02'; mk wram '-DSRC=$C2'; mk cram '-DSRC=$A0'; mk fastrom '-DSRC=$02' -DFAST; mk fastwram '-DSRC=$C2' -DFAST
