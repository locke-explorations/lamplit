#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Works out the light and makes the pictures in baked/ anew. GBDK=/path/to/gbdk sh all.sh
# About 6 minutes with 4 cores. It needs Node 22, a C compiler, and python3 with numpy. WORK is a folder for 40 MB of pictures
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME or GBDK to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK GBDK_HOME
cd "$(dirname "$0")"; export WORK="${WORK:-/tmp/firefly}"; mkdir -p "$WORK" baked
echo "1. the light for every place of the firefly, and for the end"
cc -O3 -shared -fPIC -o "$WORK/field.so" light/field.c -lm; cc -O3 -shared -fPIC -o "$WORK/point.so" light/point.c -lm; python3 light/light.py
echo "2. two sets of tiles and colors for every block of places, about five minutes"
rm -f baked/*.done; node bake.js; rm -f baked/*.done
echo "3. sprites and tables"; python3 pack.py
echo "4. the cartridge"; sh build.sh
