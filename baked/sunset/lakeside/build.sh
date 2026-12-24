#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# compiles the lakeside with GBDK 4.5.0. GBDK_HOME=/path/to/gbdk sh build.sh
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
cd "$(dirname "$0")"
"$GBDK_HOME/bin/lcc" -Wm-yC -Wf--max-allocs-per-node20000 -o lake.gbc *.c
rm -f *.o *.lst *.sym *.map *.ihx *.noi *.asm
