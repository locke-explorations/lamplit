#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Packs a finished layout and checks the chip file against that layout and against a public file made with Gowin's own tool. About half a minute.
#   all.sh <layout.json or .json.gz> <folder of the patched Apicula> <chromatic_fpga_sgb_oc> <new folder to work in> <the known chip file that has to come out>
# ../README.md says where the tools and the public file come from. PYTHON=... picks the Python that has Apicula's libraries and numpy,
# YOSYS=... yosys's share folder (the one with gowin/ in it).
# It ends with "all 12 checks passed" and 0, or names every check that failed and ends with 1. judge.sh decides that. What each check wrote stays in the new folder.
# For a layout that nobody has packed before, say "none" instead of the known file. That is not a release check, and it never ends with 0.
set -e
[ $# = 5 ] || { echo "all.sh <layout> <Apicula> <chromatic_fpga_sgb_oc> <new folder> <known chip file, or none>"; exit 1; }
[ "$5" = none ] || [ -s "$5" ] || { echo "missing: the known chip file $5"; exit 1; }
J=$(realpath "$1"); A=$(realpath "$2"); G=$(realpath "$3"); F=$5; [ "$F" = none ] || F=$(realpath "$F"); P=$(cd "$(dirname "$0")" && pwd); PY=${PYTHON:-python3}
Y=$(realpath "${YOSYS:-$(yosys-config --datdir)}")
for f in "$A/apycula/GW5A-25A.msgpack.xz" "$G/release/evt1_x2.fs" "$Y/gowin/cells_xtra_gw5a.v"; do [ -r "$f" ] || { echo "missing: $f"; exit 1; }; done
mkdir "$4"; cd "$4"; W=$PWD; mkdir pins out
# the scripts look for these names beside them
cp "$P"/*.py "$P"/../open-tools/pack.py "$P"/../open-tools/pllfix.py pins/; ln -s "$(realpath "$P/../layout")" layout
ln -s "$A" pins/APYCULA; ln -s "$G" pins/CHROMATIC_FPGA_SGB_OC; mkdir pins/YOSYS_SHARE; ln -s "$Y" pins/YOSYS_SHARE/yosys
case $J in *.gz) gzip -dc "$J" > first.json ;; *) cp "$J" first.json ;; esac
cd pins; O=$W/out; C=$W/chip.fs; L=$W/layout.json; T=../layout/chromatic.cst; export PYTHONHASHSEED=0

"$PY" pllfix.py ../first.json "$L" > "$O/pllfix"
"$PY" pack.py -d GW5A-25A --mspi_as_gpio --cpu_as_gpio --sspi_as_gpio --i2c_as_gpio -o "$C" "$L" > "$O/pack" 2>&1 || { tail -3 "$O/pack"; echo "the packer stopped, see $O/pack"; exit 1; }

# run <name> <script and what it gets> : keeps the output, and notes a script that didn't get to its end
run() { n=$1; shift; "$PY" "$@" > "$O/$n" 2> "$O/$n.err" || echo "$n" >> "$O/broken"; }
run crc crc.py "$C" & run pll pll.py "$C" & run settings cfg.py "$C" & run wires bits.py "$C" "$L" & wait
run cells verify.py "$C" "$L" & run memory bramcheck.py "$C" "$L" & run multipliers dspcheck.py "$C" "$L" & run pads allio.py "$C" $T & wait
run pins cmpio.py "$C" $T & run serializers iolsum.py "$C" 'ps_|lcd' & run clocks spine.py "$C" & wait

bash "$P/judge.sh" "$O" "$C" "$F" || { e=$?; echo "the packed file: $C"; exit $e; }
echo "the packed file: $C"
