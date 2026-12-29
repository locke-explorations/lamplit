// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// Physical slot path: Chromatic Game Boy core -> cart.v -> cartridge_interface.v -> level shifter -> cartridge, plus the light part.
// The virtual cartridge is off. Digital simulation only, says nothing about voltages.
module slot_top(input wire hclk, input wire pclk, input wire clk, input wire reset_n, input wire power, input wire version, input wire cart_rst_n, input wire menu, input wire [7:0] btn,
  output wire [15:0] c_a, output wire c_cs, output wire c_rd, output wire c_wr, output wire c_clk, output wire c_dir_e, output wire c_oe, output wire c_pwr, output wire [7:0] c_d,
  input wire cart_drv, input wire [7:0] cart_q, output wire fpga_drv, output wire gbreset,
  output wire i_wr, output wire [15:0] i_a, output wire [7:0] i_d, output wire hdma, output wire spd, output wire stallw, output wire [2:0] tst,
  output wire on, output wire busy, output wire out_valid, output wire [17:0] out_rgb,
  output wire px_v, output wire [14:0] px_c, output wire [6:0] px_t, output wire vsync, output wire lt_wr, output wire [7:0] lt_a, output wire [7:0] lt_d,
  output wire m_req, output wire m_rnw, output wire [22:0] m_addr, output wire [10:0] m_len, output wire [15:0] m_din, input wire m_wnext, input wire m_done, input wire m_dvalid, input wire [15:0] m_dout);
  wire [7:0] cd; assign cd = cart_drv ? cart_q : 8'hzz; assign c_d = cd;
  wire cr = cart_rst_n;
  assign fpga_drv = gb.u_cartridge_interface.cart_d_drive; assign gbreset = gb.gbreset;
  assign i_wr = ~gb.u_gb.cpu_wr_n & (~gb.u_gb.cpu_addr[15] | gb.u_gb.cpu_addr[15:13]==3'b101); assign i_a = gb.u_gb.cpu_addr; assign i_d = gb.u_gb.cpu_do;
  assign hdma = gb.u_gb.hdma_active; assign tst = gb.TSTATEo; assign stallw = gb.u_gb.hdma_cpu_stop & gb.u_gb.WRITE_CYCLE & (~gb.u_gb.cpu_addr[15] | gb.u_gb.cpu_addr[15:13]==3'b101); assign spd = gb.cpu_speed;
  emu_system_top gb(.hclk(hclk),.pclk(pclk),.reset_n(reset_n),.POWER_GOOD(power),.customPaletteEna(1'b0),.paletteBGIn(64'd0),.paletteOBJ0In(64'd0),.paletteOBJ1In(64'd0),.paletteOff(1'b0),
    .BTN_NODIAGONAL(1'b0),.BTN_A(btn[0]),.BTN_B(btn[1]),.BTN_SEL(btn[2]),.BTN_START(btn[3]),.BTN_DPAD_UP(btn[4]),.BTN_DPAD_DOWN(btn[5]),.BTN_DPAD_LEFT(btn[6]),.BTN_DPAD_RIGHT(btn[7]),.BTN_MENU(menu),.MENU_CLOSED(1'b1),
    .CART_RESET_N(reset_n),.VERSION_DET(version),.CART_A(c_a),.CART_CLK(c_clk),.CART_CS(c_cs),.CART_D(cd),.CART_RD(c_rd),.CART_RST(cr),.CART_WR(c_wr),.CART_DATA_DIR_E(c_dir_e),.CART_CTRL_OE(c_oe),.CART_PWR_EN(c_pwr),
    .IR_RX(1'b1),.LINK_IN(1'b1),.LCD_INIT_DONE(1'b1),.gb_lcd_clkena(px_v),.gb_lcd_data(px_c),.gb_lcd_tag(px_t),.gb_lcd_vsync(vsync),.lt_wr(lt_wr),.lt_a(lt_a),.lt_d(lt_d),
    .VCART_EN(1'b0),.VCART_HOLD(1'b0),.VCART_WAIT(1'b0),.VCART_DATA(8'd0));
  // the light restarts with the game, as chromatix/gateware/light.py wires it
  reg [1:0] crs=0; always @(posedge clk) crs<={crs[0],gb.gbreset};
  wire lrst=!reset_n|crs[1];
  light_tap t(.hclk(hclk),.clk(clk),.rst(lrst),.lcd_clkena(px_v),.lcd_data(px_c),.lcd_tag(px_t),.lcd_vsync(vsync),.lt_wr(lt_wr),.lt_a(lt_a),.lt_d(lt_d),.on(on),.busy(busy),.out_valid(out_valid),.out_rgb(out_rgb),
    .m_req(m_req),.m_rnw(m_rnw),.m_addr(m_addr),.m_len(m_len),.m_din(m_din),.m_wnext(m_wnext),.m_done(m_done),.m_dvalid(m_dvalid),.m_dout(m_dout));
endmodule
