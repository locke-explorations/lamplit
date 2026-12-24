#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# compiles the program with GBDK 4.5.0 and builds sunset.gbc. GBDK_HOME=/path/to/gbdk sh build.sh
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
cd "$(dirname "$0")/program"
"$GBDK_HOME/bin/lcc" -Wm-yC -Wm-yt0x19 -Wf--max-allocs-per-node20000 -o code.gbc main.c sprites.c music.s > lcc.log 2>&1 || { cat lcc.log; exit 1; }
rm lcc.log
cd .. && node build.js
