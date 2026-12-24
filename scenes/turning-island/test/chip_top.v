// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The Game Boy core the Chromatic uses (ModRetro / MiSTer, via ChromatiX), a cartridge from a file, and the light engine
module sim_top(input wire hclk, input wire pclk, input wire clk, input wire reset_n, input wire [7:0] btn,
  output wire [15:0] rom_a, input wire [7:0] rom_d, output wire rom_rd, output wire rom_wr, output wire [7:0] rom_w, output wire on, output wire busy, output wire out_valid, output wire [17:0] out_rgb,
  output wire px_v, output wire [14:0] px_c, output wire [6:0] px_t, output wire vsync, output wire lt_wr, output wire [7:0] lt_a, output wire [7:0] lt_d,
  output wire m_req, output wire m_rnw, output wire [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din, input wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
  wire [7:0] cd; wire rst_p; assign cd=8'hzz; wire cr=1'b1; reg [7:0] vd; always @(posedge hclk) vd<=rom_d;
  emu_system_top gb(.hclk(hclk),.pclk(pclk),.reset_n(reset_n),.POWER_GOOD(1'b1),.customPaletteEna(1'b0),.paletteBGIn(64'd0),.paletteOBJ0In(64'd0),.paletteOBJ1In(64'd0),.paletteOff(1'b0),
    .BTN_NODIAGONAL(1'b0),.BTN_A(btn[0]),.BTN_B(btn[1]),.BTN_SEL(btn[2]),.BTN_START(btn[3]),.BTN_DPAD_UP(btn[4]),.BTN_DPAD_DOWN(btn[5]),.BTN_DPAD_LEFT(btn[6]),.BTN_DPAD_RIGHT(btn[7]),.BTN_MENU(1'b0),.MENU_CLOSED(1'b1),
    .CART_D(cd),.CART_RST(cr),.IR_RX(1'b1),.LINK_IN(1'b1),.LCD_INIT_DONE(1'b1),.gb_lcd_clkena(px_v),.gb_lcd_data(px_c),.gb_lcd_tag(px_t),.gb_lcd_vsync(vsync),.lt_wr(lt_wr),.lt_a(lt_a),.lt_d(lt_d),
    .VCART_EN(1'b1),.VCART_HOLD(1'b0),.VCART_WAIT(1'b0),.VCART_DATA(vd),.VCART_A(rom_a),.VCART_RD(rom_rd),.VCART_WR(rom_wr),.VCART_DOUT(rom_w),.CART_RESET_N(1'b1),.VERSION_DET(1'b1));
  light_tap t(.hclk(hclk),.clk(clk),.rst(!reset_n),.lcd_clkena(px_v),.lcd_data(px_c),.lcd_tag(px_t),.lcd_vsync(vsync),.lt_wr(lt_wr),.lt_a(lt_a),.lt_d(lt_d),.on(on),.busy(busy),.out_valid(out_valid),.out_rgb(out_rgb),
    .m_req(m_req),.m_rnw(m_rnw),.m_addr(m_addr),.m_len(m_len),.m_din(m_din),.m_wnext(m_wnext),.m_done(m_done),.m_dvalid(m_dvalid),.m_dout(m_dout));
endmodule
