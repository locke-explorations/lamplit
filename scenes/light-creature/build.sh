#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# writes the creature's machine code, compiles the program with GBDK 4.5.0 and builds light-creature.gbc. GBDK_HOME=/path/to/gbdk sh build.sh
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
cd "$(dirname "$0")"
python3 build.py code
cd program
"$GBDK_HOME/bin/lcc" -Wm-yC -Wm-yt0x19 -Wf--max-allocs-per-node20000 -Wl-m -Wl-j -o code.gbc main.c sprites.c music.s
cd .. && python3 build.py cartridge
