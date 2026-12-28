// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Baseline empty top module for GW5A-EV25UG256CC1/I0 (GW5A-25A, UBGA256C) with ZERO
// external I/O pins and NO GW_JTAG instance.
//
// Build in Gowin EDA with the exact same device, package, and bitstream
// options as gw_jtag_loopback.v to produce a 1-to-1 baseline .fs for
// probe_gw5a_jtag.py diff-fs.

`default_nettype none

module gw_jtag_empty;
endmodule

`default_nettype wire
