#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# compiles the program with GBDK 4.5.0 and adds the wind to the sunset's pictures. GBDK_HOME=/path/to/gbdk sh build.sh
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
cd "$(dirname "$0")/program"
node art.js > art.c
node ../../../baked/water.js water.s '{"still":[[2,3],[2,3,4]]}'
python3 ../../title/title.py at wind 47 0x6800 242 0x4000 243 0x4000 > title_at.h
"$GBDK_HOME/bin/lcc" -Wf-bo47 -Wf--max-allocs-per-node20000 -I. -c -o title.o ../../title/title.c
"$GBDK_HOME/bin/lcc" -Wm-yC -Wm-yt0x19 -Wm-yo64 -Wl-m -Wf--max-allocs-per-node20000 -Wf-DSTONE_STEPS=71 -o code.gbc main.c art.c music.s splash.s water.s title.o ../../title/title.s
cd .. && python3 build.py
