#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Draws the art, packs it and builds lakeside.gbc and light_demo.hex, the start content of the chip's memory. Compares both with the ones kept here.
#   GBDK_HOME=/path/to/gbdk sh build.sh          (made with GBDK 4.5.0 and python3 with numpy and Pillow)
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK
here=$(cd "$(dirname "$0")" && pwd); out=${OUT:-$here/build}; mkdir -p "$out"; cd "$out"
cp "$here"/*.py "$here"/*.c "$here"/*.h "$here"/*.s .
python3 build.py > build.log
"$GBDK/bin/lcc" $DEF -Wm-yC -Wm-yt0 -Wm-yn"LAKESIDE" -Wl-m -DLIGHT_SMALL -Wf--max-allocs-per-node20000 -o lakeside.gbc main.c light.c data.c data0.c fast.s unpack.s song.s 2> lcc.log || { cat lcc.log; exit 1; }
python3 mkhex.py lakeside.gbc light_demo.hex # refuses if anything lies outside 0x0000-0x1FFF and 0x4000-0x5FFF
python3 - <<'P'
r=open('lakeside.gbc','rb').read(); assert len(r)==32768 and r[0x147:0x14A]==bytes(3), 'not a plain 32 KB cartridge'
used=lambda a,b:max(i for i in range(a,b) if r[i] not in (0,255))-a+1
print('used',used(0,0x2000),'and',used(0x4000,0x6000),'of 8192 bytes each')
P
for f in lakeside.gbc light_demo.hex; do if [ -f "$here/$f" ]; then cmp $f "$here/$f" && echo "$f: same"; fi; done
