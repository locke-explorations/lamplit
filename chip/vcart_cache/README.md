# Zero-BRAM Virtual Cartridge Controller (`vcart_cache/`)

Synthesizable Verilog-2001 Virtual Cartridge controller for ChromatiX that solves the GW5A-25 block-RAM constraint noted in [`ROADMAP.md`](../../ROADMAP.md) ("Block memory is full: All 56 blocks are in use"). All cache storage uses `(* ram_style="distributed" *)` LUT-RAM (**0 BSRAMs**).

## Files

| File | Purpose |
|---|---|
| [`vcart_mbc_cache.v`](vcart_mbc_cache.v) | Synthesizable controller (`ROM-only`, `MBC1`, `MBC2`, `MBC3` without RTC, `MBC5`), direct-mapped `LINES=64` × 16 B cache in distributed LUT-RAM (8 × 64 × 16-bit data banks + 64 × 13-bit tags + 64 valid FFs), async `hclk` ↔ `xclk` toggle handshake, 8-word fill buffer, write-through Save RAM, defense-in-depth PSRAM bounds clamping, and 32-bit `reads_o` / `misses_o` / `stalls_o` counters. Passes `verilator --lint-only -Wall` with 0 warnings and 0 waivers. |
| [`vcart_cache_top_sim.v`](vcart_cache_top_sim.v) | Co-simulation top pairing `vcart_mbc_cache` (`ROM_BASE=23'h400000`, `RAM_BASE=23'h780000`) with real [`chromatic_light`](../engine/light_engine.v) (`BASE=23'h200000`) on a shared PSRAM interface. |
| [`tb_vcart_cache.cpp`](tb_vcart_cache.cpp) | Verilator testbench implementing a single `MultiPortRAMCtrl`-priority PSRAM model (`vcart > screen > light`), strict bounds checks, full MBC unit suite, and 4 concurrent CPU + lighting workloads checked pixel-for-pixel against [`uc.h`](../engine/uc.h). |
| [`test.sh`](test.sh) | Executable script that lints `vcart_mbc_cache.v` with zero waivers, builds the co-sim with `light_checks.sv`, and runs the unit suite plus all 4 workloads. |

## PSRAM Layout

| Region | Address Range | Size |
|---|---|---|
| Stock / console | `0x000000–0x1FFFFF` | 2.0 MB |
| `chromatic_light` (`BASE=23'h200000`) | `0x200000–0x37FFFF` | 1.5 MB |
| Virtual cart ROM (224 × 16 KB banks) | `0x400000–0x77FFFF` | 3.5 MB |
| Virtual cart Save RAM (16 × 8 KB banks) | `0x780000–0x79FFFF` | 128 KB |

Both `hclk` address generation and the `xclk` request launcher enforce these bounds in hardware so ROM writes and out-of-range PSRAM accesses are blocked even under adversarial bank values.

## Estimated GW5A-25 Footprint (`LINES=64`)

- **BSRAMs:** `0` (all arrays use `(* ram_style="distributed" *)` with combinational reads)
- **Data LUT-RAM:** 8 × (64 × 16-bit) = 1 KB (`8,192` bits)
- **Tag LUT-RAM + valid FFs:** 64 × 13-bit tags + 64 valid flip-flops (`896` bits; 14 bits/line)
- **Fill buffer:** 8 × 16-bit registers (`128` FFs)

## Co-Simulation Results

Run `./chip/vcart_cache/test.sh` (Verilator 5.020, `hclk=16.78 MHz`, `xclk=67.11 MHz`, `RDL=16`, `WRL=9`, `GAP=3`, stock screen traffic = 3 × 320 B every 7296 `xclk`):

| Workload | Cache Hit % | vcart Busy % | Light Busy % | Screen Busy % | Avg Stall (hclk) | Light Frame (ms / 33.49) | Wrong Px | PSRAM OOB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1. Tight loop + tile stream (`glow.gbc`) | 98.8% | 0.88% | 59.56% | 7.26% | 0.31 | 29.87 ms | 0 | 0 |
| 2. MBC5 scrolling (8 banks) | 97.0% | 2.09% | 59.59% | 7.26% | 0.76 | 30.07 ms | 0 | 0 |
| 3. Save-RAM WT + readback (4 banks) | 100.0% | 4.84% | 59.55% | 7.26% | 4.56 | 30.54 ms | 0 | 0 |
| 4. Random 224-bank cache thrash | 0.1% | 17.48% | 59.49% | 7.27% | 27.58 | 32.28 ms | 0 | 0 |

Workload 3 reports a 100.0% read hit rate because each Save-RAM address is written first (performing a fill-then-write on miss) and read back immediately after; write-through latency and write-miss fills are reflected in `vcart Busy %` and `Avg Stall (hclk)`. All 4 workloads — including adversarial random 224-bank thrashing — keep `chromatic_light` below the 33.49 ms frame budget with 0 wrong pixels, 0 wrong light words (of 51,840 checked), and 0 PSRAM out-of-bounds accesses.
