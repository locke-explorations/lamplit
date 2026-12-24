#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Paints the 460 pictures, fits them to the Game Boy Color and builds the cartridge: ./make.sh
# Needs g++ (on a Mac the real one, for OpenMP: brew install gcc, then CXX=g++-15 ./make.sh), python3 with numpy, and GBDK-2020 4.4.0 or later (GBDK_HOME=/path/to/gbdk). About two minutes on four cores, 120 MB of scratch files.
set -e
cd "$(dirname "$0")"
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK
mkdir -p work
O="-O3 -march=native -ffast-math"
CXX=${CXX:-g++}
$CXX $O -o work/lit lit.cpp model.cpp -lpthread
$CXX $O -fopenmp -o work/fit_colors fit_colors.cpp
$CXX $O -fopenmp -o work/fit_pixels fit_pixels.cpp
work/lit work/lit.rgb 0 1 460                                    # the light, 460 pictures of 160 x 144
work/fit_colors work/lit.rgb 460 2 0.3 60 work/fit1.bin 0 3 46   # 16 new colors for every second line
work/fit_pixels work/lit.rgb work/fit1.bin 460 2 0.15 8 work/fit2.bin 1.1 0.3 46   # the best dots, calm from picture to picture
python3 build.py work/fit2.bin turning-island.gbc work/lit.rgb.meta
