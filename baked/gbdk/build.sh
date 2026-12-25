#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# builds game.gbc from the lantern scene. Needs GBDK-2020 4.5.0 and Node.js. GBDK_HOME=/path/to/gbdk sh build.sh
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
cd "$(dirname "$0")"
[ -f scene/scene.h ] || node ../make.js ../lanterns/scene.json scene --gbdk
"$GBDK_HOME/bin/lcc" -I. -Wm-yC -Wm-yt0x19 -Wm-yoA -autobank -Wb-ext=.rel -o game.gbc game.c glow.s scene/*.s
rm -f *.ihx *.noi *.map *.o *.rel scene/*.rel scene/*.o
