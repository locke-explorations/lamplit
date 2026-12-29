<!--
SPDX-License-Identifier: GPL-3.0-only
Copyright (C) 2026 locke-explorations
-->
# Unified Lamplit 2.0 Hardware System Co-Simulation (`chip/vcart_system/`)

Synthesizable Verilog-2001 system top and Verilator end-to-end co-simulation combining all three Lamplit 2.0 RTL subsystems on a single 8 MB `MultiPortRAMCtrl`-compatible PSRAM port:

- [`../vcart/jtag_vcart_bridge.v`](../vcart/jtag_vcart_bridge.v) — async `GW_JTAG` `USER1 (0x42)` / `USER2 (0x43)` virtual-cartridge loader (`HOLD_RESET`, `ROM_BEGIN`, `ROM_CHUNK`, `ROM_END`, `TABLE_WRITE`, `BOOT`, IEEE CRC-32 framed)
- [`../vcart/table_autoload.v`](../vcart/table_autoload.v) — reads `$3F0000` `"LTBL"` record (CRC-16/CCITT-FALSE) on boot and streams `0x40..0xC3` to `chromatic_light`
- [`../vcart_cache/vcart_mbc_cache.v`](../vcart_cache/vcart_mbc_cache.v) — zero-BRAM distributed LUT-RAM MBC1/MBC2/MBC3/MBC5 + 128 KB Save-RAM cache
- [`../engine/light_tap.v`](../engine/light_tap.v) (`light_cdc`) + [`../engine/light_engine.v`](../engine/light_engine.v) (`chromatic_light #(.BASE(23'h200000))`) — fast 23.42–23.45 ms `light_core` with warm-reset hardening

## Warm-Reset / Stale-Lighting Hardening

1. **`light_tap.v` (`light_cdc`):** Synchronizer shift registers (`ps`, `vq`, `wq`) remain unreset so steady inputs never emit fake transitions. A 3-bit post-reset blanking pipeline (`rst_blank`) suppresses `new_px`, `new_byte`, and `fs` during `rst` and for 3 `xclk` cycles after `rst` deasserts, eliminating ghost writes from toggles that entered before or across reset release. Verified in [`tb_tap_reset.cpp`](tb_tap_reset.cpp): `644` cases (single and repeated resets, including 267-write sequences), `5,808` post-reset writes sent, `5,808` accepted, `0` ghosts, `0` dropped, `0` wrong, `0` pixel ghosts.
2. **`light_engine.v` (`light_core` + `light_pixel`):** Added 1-bit `m_drain` state in `light_core`. If `rst` (`gbreset` / `vcart_hold`) asserts while a PSRAM burst is in flight (`act == 1 && !m_done`), `light_core` drains the orphaned burst silently until `m_done` returns before issuing any new `m_req`. Also clears `hc`, `in_we`, `row_we`, `row_we2`, and `cv2` on `rst`, while preserving `has_light == 0` so zero stale PSRAM light leaks across game switches.
3. **`vcart_system_top.v` arbiter:** Burst-atomic, non-dropping 5-port strict-priority arbiter (`BRIDGE` when `vcart_hold=1` > `VCART` > `SCREEN` > `AUTOLOAD` > `LIGHT`). Locks `psram_owner` until `m_done`, flushes unsent `pend_al`/`pend_lt`/`pend_vc` when their master is reset, and defers `vcart_mbc_cache`'s `xrst` until any in-flight `vcart` burst completes.

## PSRAM Map (Strictly Non-Overlapping)

| Region | Address Range | Size | Owners |
|---|---|---|---|
| Stock / console | `0x000000–0x1FFFFF` | 2.0 MB | `SCREEN` |
| `chromatic_light` | `0x200000–0x37FFFF` | 1.5 MB | `LIGHT` |
| `.table` `"LTBL"` | `0x3F0000–0x3F008F` | 144 B | `BRIDGE` (write on hold) → `AUTOLOAD` (read on boot) |
| Virtual cart ROM | `0x400000–0x77FFFF` | 3.5 MB | `BRIDGE` (write on hold) → `VCART` (read on run) |
| Virtual cart Save RAM | `0x780000–0x79FFFF` | 128 KB | `VCART` (write-through, preserved across warm reset) |

## Measured Co-Simulation Results (`./run.sh`)

Run with Verilator 5.020 (`xclk = 67.108864 MHz`, `hclk = 16.777216 MHz`, `tck = 6.0 MHz`, `RDL=16`, `WRL=9`, `GAP=3`, stock screen traffic = 3 × 320 B every 7296 `xclk`):

| Workload | Cache Hit % | vcart % | screen % | light % | Avg Stall (hclk) | Solve ms (budget 33.49) | Margin |
|---|---:|---:|---:|---:|---:|---:|---:|
| a) Idle vcart (baseline) | 100.0% | 0.00% | 7.25% | 75.72% | 0.00 | 23.42 ms | +10.07 ms |
| b) Normal gameplay (~99%) | 99.2% | 1.05% | 7.25% | 75.06% | 0.24 | 23.63 ms | +9.86 ms |
| c) MBC5 bank + SRAM WT | 93.4% | 7.45% | 7.27% | 71.98% | 2.94 | 24.67 ms | +8.82 ms |
| d) 224-bank random thrash | 0.0% | 15.85% | 7.24% | 68.23% | 33.43 | 26.08 ms | +7.41 ms |

**SIMULATED ONLY** — not yet synthesized or run on physical Chromatic hardware. Zero SPI/QSPI flash signals or opcodes appear in `chip/vcart_system/`.
