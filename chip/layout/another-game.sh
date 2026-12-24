#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# The finished layout with another game inside, without placing and wiring again. Needs yosys (0.72, d7023d2a3) and the patched Apicula, see ../README.md. About 3 minutes.
#   another-game.sh <patched ChromatiX> <the game's light_demo.hex> <folder of the patched Apicula> <new folder to work in>
# The result is chip.fs in the new folder. PYTHON=... picks the Python that has Apicula's libraries
set -e
C=$(realpath "$1"); H=$(realpath "$2"); A=$(realpath "$3"); L=$(cd "$(dirname "$0")" && pwd); mkdir "$4"; cd "$4"; W=$PWD
for n in first new; do
    cp -r "$C" $n-chromatix; mkdir $n-layout; cp "$L"/*.v "$L"/*.cst "$L"/*.init "$L"/*.hex "$L"/*.py "$L"/*.ys $n-layout/
    [ $n = first ] || cp "$H" $n-layout/light_demo.hex
    bash "$L"/make-netlist.sh $n-chromatix $n-layout "$L"/../whole/gb_vhdl.v "$W/$n.json"
done
gzip -dc "$L"/light-demo-4.layout.json.gz > first-layout.json
python3 "$L"/transplant.py first.json new.json first-layout.json layout.json
PYTHONPATH=$A ${PYTHON:-python3} -c 'import sys; from apycula import gowin_pack; sys.argv = ["gowin_pack"] + sys.argv[1:]; gowin_pack.main()' \
    -d GW5A-25A --mspi_as_gpio --cpu_as_gpio --sspi_as_gpio --i2c_as_gpio -o chip.fs layout.json
if command -v sha256sum > /dev/null; then sha256sum chip.fs; else shasum -a 256 chip.fs; fi
