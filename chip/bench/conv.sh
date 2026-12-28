#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# conv.sh netlist.json out.v : small cells back to plain logic, the chip's own blocks stay as they are
set -e
IN=${1:?usage: conv.sh netlist.json out.v}
OUT=${2:?usage: conv.sh netlist.json out.v}
S=YOSYS_SHARE/yosys/gowin
python3 - "$S" <<'P'
import re,sys
with open(sys.argv[1]+'/cells_sim.v') as f: s=f.read()
keep='LUT1 LUT2 LUT3 LUT4 ALU GND VCC IBUF OBUF DFF DFFE DFFS DFFSE DFFR DFFRE DFFP DFFPE DFFCE DFFN DFFNE DFFNS DFFNSE DFFNR DFFNRE DFFNP DFFNPE DFFNC DFFNCE'.split(); o=''
for m in re.finditer(r'(?:\(\*[^*]*\*\)\s*)*module (\w+)\b.*?endmodule',s,re.S):
    if m[1] in keep: o+=re.sub(r'`ifdef TIMING.*?`endif[^\n]*','',re.sub(r'specify.*?endspecify','',m[0],flags=re.S),flags=re.S)+'\n'
with open('BENCH/small.v','w') as f: f.write(o)
P
yosys -q -p "read_verilog -lib $S/cells_xtra_gw5a.v; read_verilog -lib BENCH/bb.v; read_verilog BENCH/small.v; read_json $IN; hierarchy -top chromatic; proc; flatten; opt_expr; opt_clean -purge; write_verilog -noattr -simple-lhs $OUT"
