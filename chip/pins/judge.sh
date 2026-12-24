#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Decides whether a chip file passed, from the reports that all.sh made. It only reads, and it needs no tools.
#   judge.sh <folder of reports> <the packed chip file> <the known chip file it has to equal, or the word none>
# Every report has to be complete and exactly the one in known/, so a missing row or another count fails, and the results in it have to be good.
# Ends with "all 12 checks passed" and 0. Anything that fails is named, and the exit code is 1.
# With "none", for a file that nobody has seen before, the exit code is 2 at best: a changed layout agrees with its own file, so only the known file can show it.
[ $# = 3 ] || { echo "judge.sh <folder of reports> <chip file> <known chip file, or none>"; exit 1; }
O=$1; C=$2; F=$3; K=$(cd "$(dirname "$0")" && pwd)/known; N=0; BAD=
bad() { BAD="$BAD $1"; echo "FAILED  $1: $2"; }
# check <name> <words that have to be in the report>...
check() { n=$1; shift; N=$((N + 1))
    if grep -qx "$n" "$O/broken" 2>/dev/null; then bad "$n" "the script stopped: $(tail -1 "$O/$n.err" 2>/dev/null)"; return; fi
    [ -s "$O/$n" ] || { bad "$n" "no report"; return; }
    [ -s "$K/$n.txt" ] || { bad "$n" "known/$n.txt is missing"; return; }
    for w; do grep -qE -- "$w" "$O/$n" || { bad "$n" "not found: $w"; return; }; done
    # after the line "header", pins lists the start content of the memory, which is another one for every game
    if d=$(sed '/^header$/,$d' "$O/$n" | diff "$K/$n.txt" -); then echo "ok      $n"; else bad "$n" "other than in known/$n.txt: $(echo "$d" | sed -n 2p | cut -c1-200)"; fi; }
check crc 'data lines 11072 .* wrong CRC 0 '
check pll 'main PLL: \{\}$' '^bits differing \[\]$' '^ADC slot equal True$'
check settings ' same vendor '
check wires 'missing in the file 0 \[\]$' '^routing bits nobody asked for: 0 ' 'one for each flip-flop True$'
check cells '^decode errors \{\}$' '^lookup tables [1-9][0-9]* different 0$' '^flip-flops [1-9][0-9]* different kind 0 ' 'a constant without a switch 10 \| unexplained 0 ' 'a wanted wire needs 111 \| unexplained 0 '
check memory '^memory blocks [1-9][0-9]* .* different 0 \[\]$' 'nobody asked for \[\]$'
check multipliers '^multipliers [1-9][0-9]* .* different 0$'
check pads; check pins; check serializers; check clocks

if [ "$F" != none ]; then N=$((N + 1))
    if [ ! -s "$F" ] || [ ! -s "$C" ]; then bad file "the packed or the known chip file is missing"
    elif [ "$F" -ef "$C" ]; then bad file "the known file is the packed file itself"
    elif cmp -s "$F" "$C"; then echo "ok      file: the same as $(basename "$F")"
    else bad file "the packed file isn't the same as $(basename "$F")"; fi; fi
if [ -n "$BAD" ]; then echo "NOT all right:$BAD. See $O"; exit 1; fi
if [ "$F" = none ]; then echo "$N checks passed, but this is NOT a release check: the file was compared with no known file"; exit 2; fi
echo "all $N checks passed"
