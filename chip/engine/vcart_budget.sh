#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Sweeps simulated virtual-cartridge PSRAM contention against the light engine relocated to BASE=$200000
# (leaving $400000..$77FFFF free for ChromatiX's Virtual Cartridge, with vcart given higher priority).
# The traffic is made up at steady rates. It is not measured from a game.
# Prints a Markdown table of frame time, margin vs the 33.49 ms budget, PSRAM share, and pixel accuracy.
#   ./vcart_budget.sh            (uses Verilator 5 and g++; builds obj/base20_vcart once)
set -e
cd "$(dirname "$0")"; here=$PWD
BUDGET_MS="33.49"

mkdir -p obj
if [ ! -f frames.bin ]; then
  python3 mkframes.py
fi

echo "Building chromatic_light at BASE=0x200000 (Verilator)..." >&2
verilator --cc --exe --build --assert -O3 -Wno-fatal -Wno-lint -Wno-style \
  --build-jobs 4 --x-assign fast -GBASE="23'h200000" \
  -CFLAGS "-O2 -I$here -DLIGHT_BASE=0x200000u" \
  light_engine.v light_checks.sv dsp_model.v "$here/tb.cpp" \
  --top-module chromatic_light -Mdir obj/base20_vcart > obj/base20_vcart.log 2>&1 || {
    tail -20 obj/base20_vcart.log >&2; exit 1;
  }

echo "| Scenario | Burst (B) | Idle gap (clk) | Prio | Frame (ms) | Margin vs ${BUDGET_MS} ms | Light % | Screen % | VCart % | Wrong / OOB | Status |"
echo "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"

run_case() {
  label=$1; len=$2; every=$3; prio=$4; rc=0
  out=$(env VCART_LEN="$len" VCART_EVERY="$every" VCART_PRIO="$prio" ./obj/base20_vcart/Vchromatic_light frames.bin 0 8 2>&1) || rc=$?
  python3 - "$label" "$len" "$every" "$prio" "$BUDGET_MS" "$rc" "$out" <<'PY'
import re, sys
label, len_b, every, prio, budget_s, rc_s, out = sys.argv[1:8]
budget = float(budget_s); rc = int(rc_s)

# Extract the worst completed (or still-busy) light picture metrics
pic_lines = re.findall(
    r'light picture (done|STILL BUSY) after ([0-9.]+) ms.*?'
    r'light ([0-9.]+)%, screen ([0-9.]+)%, vcart ([0-9.]+)%', out)
peak_ms = None; light_p = screen_p = vcart_p = None; still_busy = False
for kind, ms_s, lp, sp, vp in pic_lines:
    ms = float(ms_s)
    if peak_ms is None or ms > peak_ms:
        peak_ms = ms; light_p = lp; screen_p = sp; vcart_p = vp; still_busy = (kind == 'STILL BUSY')

tot = re.search(
    r'TOTAL wrong: cells (\d+), light words (\d+) of (\d+), picture channels (\d+), oob (\d+)', out)
if tot:
    wrong = sum(int(tot.group(i)) for i in (1, 2, 4))
    oob = int(tot.group(5))
    wrong_s = f"{wrong} / {oob}"
else:
    wrong = None; oob = None
    wrong_s = "assert"

# Check if light_checks.sv raised a fatal assertion
fatal = re.search(r'%Error|Assertion failed|Fatal', out)
if fatal:
    # Summarize short reason
    m_msg = re.search(r'\$fatal.*?:\s*(.*)', out) or re.search(r'%Error:\s*(.*)', out)
    reason = m_msg.group(1).strip() if m_msg else 'check failed'
    if 'row of cells took longer' in out:
        status = 'STALL (row write)'
    elif 'light row fetch' in out:
        status = 'STALL (row fetch)'
    else:
        status = f'FAIL ({reason[:28]})'
elif peak_ms is None:
    status = 'FAIL (no frame)'
elif still_busy:
    status = 'MISS (busy > window)'
elif rc != 0:
    status = 'FAIL (mismatch/oob)'
elif peak_ms <= budget:
    status = 'PASS'
else:
    status = 'MISS (>33.49 ms)'

ms_s = f"{peak_ms:.2f}" if peak_ms is not None else "—"
margin_s = f"{budget - peak_ms:+.2f}" if (peak_ms is not None and not still_busy) else "—"
lp_s = f"{light_p}%" if light_p is not None else "—"
sp_s = f"{screen_p}%" if screen_p is not None else "—"
vp_s = f"{vcart_p}%" if vcart_p is not None else "—"
every_s = "off" if every == "0" else every
print(f"| {label} | {len_b} | {every_s} | {prio} | {ms_s} | {margin_s} | {lp_s} | {sp_s} | {vp_s} | {wrong_s} | {status} |")
PY
}

run_case "Baseline (no vcart)"          128    0 1
run_case "Light traffic (64 B)"         64 3840 1
run_case "Light traffic (128 B)"       128 3840 1
run_case "Normal traffic (64 B)"        64 1536 1
run_case "Normal traffic (128 B)"      128 1536 1
run_case "Active traffic (128 B)"   128 1024 1
run_case "Heavy traffic (64 B)"      64  512 1
run_case "Heavy traffic (128 B)"    128  640 1
run_case "Heavy traffic (128 B)"    128  512 1
run_case "Heavy traffic (128 B)"      128  384 1
run_case "Extreme traffic (128 B)"    128  320 1
run_case "Extreme traffic (256 B)"    256  512 1
run_case "Extreme traffic (256 B)"    256  320 1
run_case "Extreme traffic (128 B)"    128  160 1
run_case "Comparison: FIFO (128 B)"     128  640 0
