#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# compiles the program and puts it together with the pictures in baked/. GBDK=/path/to/gbdk sh build.sh   (made with GBDK 4.5.0 and Node 22, and python3)
# The result is the same as firefly.gbc to the last byte. all.sh works out the light and makes the pictures anew
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME or GBDK to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK
cd "$(dirname "$0")"; out=${OUT:-build}; mkdir -p "$out"
cp program/main.c program/places.h ../title/title.c ../title/title.h ../title/title.s "$out"/
python3 ../title/title.py at firefly 197 0x4000 198 0x4000 197 0x5800 > "$out/title_at.h"
(cd "$out" && "$GBDK/bin/lcc" $DEF -Wm-yC -Wm-yt0x19 -Wl-m -Wl-j -Wf--max-allocs-per-node20000 -o code.gbc main.c title.c title.s 2> lcc.log) || { cat "$out/lcc.log"; exit 1; }
node build.js "$out/code.gbc" "$out/firefly.gbc"
if [ -z "$DEF" ] && [ -f firefly.gbc ]; then cmp "$out/firefly.gbc" firefly.gbc && echo "firefly.gbc: same"; fi
