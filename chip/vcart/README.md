# Virtual-cartridge JTAG bridge & `.table` auto-boot loader

**Simulated only in Verilator 5.020 — not yet synthesized, placed, routed, or run on a real Chromatic.**

Synthesizable Verilog-2001 RTL implementing the `GW_JTAG` `USER1`/`USER2` wire protocol (matching `chromatic/gwu2x.js` in PR #45) and the `$3F0000` external `.table` auto-boot slot, co-simulated end-to-end against the real [`chip/engine/light_engine.v`](../engine/light_engine.v) and [`uc.h`](../engine/uc.h).

## Files

| File | Purpose |
|---|---|
| [`jtag_vcart_bridge.v`](jtag_vcart_bridge.v) | `GW_JTAG` `USER1` (`0x42`) / `USER2` (`0x43`) → PSRAM bridge with 2-FF toggle CDC (`tck` ↔ `xclk`), 1024-byte dual-byte payload buffer, combinational IEEE 802.3 CRC-32 & CRC-16/CCITT-FALSE, and hardware range enforcement (`[0x400000, 0x780000)` for ROM, `0x3F0000` for table) |
| [`table_autoload.v`](table_autoload.v) | Boot-time FSM that reads the 144-byte `"LTBL"` record from PSRAM `0x3F0000` over a muxed port shared with `light_core`, checks magic/version/length/CRC-16, and paces register writes `0x40..0xC3` into `light_pixel` (or aborts cleanly with zero `reg_we` strobes) |
| [`vcart_top_sim.v`](vcart_top_sim.v) | Co-simulation wrapper combining `jtag_vcart_bridge`, `table_autoload`, and `chromatic_light #(.BASE(23'h200000))` |
| [`tb_vcart.cpp`](tb_vcart.cpp) | Verilator testbench streaming real [`scenes/test-garden/glow.gbc`](../../scenes/test-garden/glow.gbc) and [`emulator/web/ucity-night.table`](../../emulator/web/ucity-night.table) across async 6 MHz → 67.1 MHz clocks, verifying pixel-exact rendering against `uc.h`, plus full fault injection |
| [`test.sh`](test.sh) | Runs `verilator --lint-only -Wall` (zero warnings, no waivers on `jtag_vcart_bridge.v` and `table_autoload.v`) and executes the co-simulation |

## PSRAM layout

| Range | Size | Owner |
|---|---|---|
| `0x200000..0x37FFFF` | 1.5 MB | Light engine (`BASE=23'h200000`) |
| `0x3F0000..0x3F008F` | 144 B | External `.table` auto-boot record (`"LTBL"`) |
| `0x400000..0x77FFFF` | 3.5 MB | Virtual cartridge ROM slot (strictly enforced in RTL) |

## `"LTBL"` record format (`0x3F0000`)

| Offset | Bytes | Field |
|---|---|---|
| `0..3` | 4 | Magic `"LTBL"` (`0x4C, 0x54, 0x42, 0x4C`) |
| `4` | 1 | Version (`0x01`) |
| `5` | 1 | Reserved (`0x00`) |
| `6..7` | 2 | Payload length (`132`, `u16le`) |
| `8..9` | 2 | CRC-16/CCITT-FALSE (`poly=0x1021`, `init=0xFFFF`, `u16le`) over bytes `12..143` |
| `10..11` | 2 | Reserved (`0x0000`) |
| `12..143` | 132 | Light register table (`0x40..0xC3`; `0xC3` control byte is written last) |

## Run

```sh
./chip/vcart/test.sh
```
