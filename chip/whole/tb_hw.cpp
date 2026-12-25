// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Clock only: pictures are written by the design's own capture modules.
#include "Vsim.h"
#include "verilated.h"
int main(int c,char**v){ Verilated::commandArgs(c,v); Vsim t; while(!Verilated::gotFinish()){ t.sys_clk=0; t.eval(); t.sys_clk=1; t.eval(); } t.final(); }
