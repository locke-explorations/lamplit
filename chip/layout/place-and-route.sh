#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# layouts with the corrected PLL table: place-and-route.sh in.json name seeds...
[ $# -ge 3 ] || { echo "usage: place-and-route.sh in.json name seeds..." >&2; exit 1; }
J=$1; N=$2; shift 2
pids=
for s in "$@"; do
  NEXTPNR/nextpnr-himbaechel --chipdb NEXTPNR/chipdb.bin --device GW5A-EV25UG256CC1/I0 --vopt cst=chromatic.cst --vopt sspi_as_gpio --vopt i2c_as_gpio --json "$J" --write "$N.$s.json" --sdc clk.sdc --freq 67.2 --seed "$s" $X > "$N.$s.log" 2>&1 &
  pids="$pids $!"
done
rc=0
for pid in $pids; do
  wait "$pid" || rc=$?
done
exit "$rc"
