// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Stands in for the light engine in tap_test.cpp: it only passes on what light_tap.v hands over.
module chromatic_light #(parameter [22:0] BASE=23'h400000)(input wire clk, input wire rst, input wire reg_we, input wire [7:0] reg_a, input wire [7:0] reg_d, output wire on, output wire busy,
  input wire fstart, input wire px_valid, input wire [14:0] px_c, input wire [6:0] px_tag, output wire out_valid, output wire [17:0] out_rgb,
  output wire m_req, output wire m_rnw, output wire [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din,
  input wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
  assign on=reg_we; assign busy=fstart; assign out_valid=px_valid; assign out_rgb={3'd0,px_c}; assign m_addr={px_tag,reg_a,reg_d};
  assign m_req=0; assign m_rnw=0; assign m_len=0; assign m_din=0;
endmodule
