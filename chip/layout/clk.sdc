# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
create_clock -name xclk -period 14.85 [get_nets crg_clkout4]
create_clock -name pclk -period 29.7 [get_nets crg_clkout1]
create_clock -name hclk -period 59.4 [get_nets crg_clkout2]
create_clock -name gclk -period 118.8 [get_nets crg_clkout3]
create_clock -name sclk -period 25 [get_nets qspi_clk_1]
create_clock -name fclk -period 7.425 [get_nets crg_clkout0]
