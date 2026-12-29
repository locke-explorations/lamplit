#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# light.c and light.h are the kit of Lamplit 1.0, which this cartridge was made with.
# Builds the lakeside walk, and the start content of the chip's memory that holds it inside the light demo. Compares both with the ones kept here.
#   GBDK_HOME=/path/to/gbdk ./build.sh          (GBDK 4.4 or newer, python3 with numpy and Pillow)
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK
here=$(cd "$(dirname "$0")" && pwd); light="$here/../lakeside-day"; mkdir -p "$here/build"; cd "$here/build"
cp ../*.py ../*.c ../*.h "$light/light.c" "$light/light.h" .
python3 build.py > build.log
cmp data.c ../data.c; cmp data.h ../data.h
"$GBDK/bin/lcc" -Wm-yC -Wm-yt0 -Wm-yn"LAKESIDE" -Wl-m -Wf--max-allocs-per-node20000 -o lakeside.gbc main.c light.c sound.c data.c 2> lcc.log || { cat lcc.log; exit 1; }
cmp lakeside.gbc ../lakeside.gbc && echo "lakeside.gbc: same"
python3 ../../../chip/layout/mkhex.py lakeside.gbc light_demo.hex
cmp light_demo.hex ../../../chip/layout/light_demo.hex && echo "light_demo.hex: same"
