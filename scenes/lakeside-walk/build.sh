#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Builds lakeside-walk.gbc and compares it with the one that was tested. Made with GBDK 4.5.0 and python3 with numpy and Pillow.
#   GBDK_HOME=/path/to/gbdk sh build.sh
#   GBDK_HOME=/path/to/gbdk sh build.sh light     first works out the light of leaves, grass and trunk again (a minute, needs gcc)
#   GBDK_HOME=/path/to/gbdk sh build.sh all       first works out all the light again (six minutes on 4 cores, needs g++ and 1.1 GB of disk)
set -e
: "${GBDK_HOME:=${GBDK:?set GBDK_HOME to your GBDK folder}}"
GBDK=$GBDK_HOME; export GBDK
cd "$(dirname "$0")"
if [ "$1" = light ] || [ "$1" = all ]; then
    ${CC:-gcc} -O2 -ffp-contract=off -shared -fPIC -o light/field.so light/field.c -lm
    python3 light/opened.py; python3 light/near.py; (cd light; python3 sky_row.py light; python3 sky_row.py ../data/near.npz ../data/sky.npz)
fi
if [ "$1" = all ]; then
    ${CXX:-g++} -O3 -march=native -ffast-math -fopenmp -o light/fit light/fit.cpp
    python3 light/far.py; python3 light/groups.py; rm -r light/work
fi
python3 build.py lakeside-walk.gbc
if [ "$(python3 -c "import hashlib; print(hashlib.sha256(open('lakeside-walk.gbc','rb').read()).hexdigest())")" = "$(cat tested.sha256)" ]
then echo "lakeside-walk.gbc is the same as the tested one"
elif [ -n "$1" ]; then echo "lakeside-walk.gbc differs from the tested one. After working out the light again that is normal: the last digits of the arithmetic depend on the computer"
else echo "lakeside-walk.gbc differs from the tested one. Is it GBDK 4.5.0? Another version makes a different file"; fi
