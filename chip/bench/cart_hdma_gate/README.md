<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 locke-explorations -->

# HBlank-DMA / Stalled Cartridge Write-Strobe Hazard (`cart_hdma_gate`)

> **Digital simulation analysis only — NOT a physical cartridge clearance.**
> This directory documents and reproduces a cycle-exact RTL write-strobe hazard
> found in upstream `enjoy-digital/chromatix` (`81ce565`) for Codex and owner
> review. It does not touch `chip/patch/chromatix-81ce565-light.patch` or any
> physical console.

## Summary

A fixture issuing **3,264** intended cartridge mapper writes to `$2000` with
four HBlank-DMA (HDMA) stalls produced **3,272** `CART_WR` falling edges (two
extra wrong-data pulses per stalled store) in upstream ChromatiX `81ce565`.
This self-contained Verilator bench reproduces the exact `3,272 / 3,264` defect,
sweeps every T-state and `hclk` offset across `1x` and `2x` CPU speeds for both
ROM-source and WRAM-source HDMA, verifies both a one-line `gb.v` write gate and
an independent `cart.v` timing fix, and audits `vcart_mbc_cache.v`
(`origin/feat/v2-vcart-mbc-cache-rtl`, commit `17b29802`).

## Root Cause in Upstream ChromatiX (`81ce565`)

Three files interact to produce extra wrong-data write pulses when HDMA stalls
the CPU on `TState = 1` of a cartridge write M-cycle (e.g. `LD ($2000), A` or
`LD ($A000), A`):

1. **`chromatix/verilog/emu/CORE/T80/T80.vhd:819` & `GBse.vhd:80, 139, 251-257`**
   - `Write` (`WRITE_CYCLE`) is decoded combinationally across the **entire**
     write M-cycle (`T1..T4`).
   - With `T2Write = 2` (default), `cpu_wr_n` is asserted low only during `T2`
     and `T3` — during `T1` and `T4`, both `cpu_rd_n` and `cpu_wr_n` are `1`.
   - `DO` (`cpu_do` / `CART_DOUT`) is only updated when the `CLKEN` edge leaves
     `T1` (`if TState = 1 then DO <= BusB;`). During `T1`, `cpu_addr` already
     points at the mapper address while `cpu_do` still holds the **stale**
     previous byte.

2. **`chromatix/verilog/emu/CORE/gb.v:348-351, 1134, 1158`**
   - `hdma_cpu_stop = (isGBC & hdma_active & cpu_rd_n & cpu_wr_n);` (line 350)
   - `cpu_clken = ~hdma_cpu_stop & ce_cpu;` (line 351)
   - `hdma_read_ext_bus = (isGBC & hdma_rd & hdma_sel_ext_bus);` (line 1134)
   - `cart_wr = cart_sel & WRITE_CYCLE & ~hdma_read_ext_bus & ~dma_read_ext_bus;` (line 1158)
   - When `hdma_active` rises during `T1`, `hdma_cpu_stop` freezes the CPU in
     `T1` with `cart_sel == 1`, `WRITE_CYCLE == 1`, and stale `cpu_do`.
   - `cart_wr` is **not** gated by `~hdma_cpu_stop`. During `hdma.v`'s
     `START_DELAY = 3'd4` and `END_DELAY = 3'd4` (`MiSTer-devel/Gameboy_MiSTer`
     commit `44f43d57`, `rtl/hdma.v:37, 139-163`), `hdma_active == 1` while
     `hdma_rd == 0`, so `hdma_read_ext_bus == 0` and `cart_wr` remains **`1`**.
   - For WRAM-source HDMA (`hdma_sel_ext_bus == 0`), `hdma_read_ext_bus == 0`
     for the **entire** 16-byte transfer as well.

3. **`chromatix/verilog/emu/cart.v:90-182`**
   - `counter` (`reg [3:0]`) only resets when `~cpu_halt | (TSTATEo == 3'd4) & p2`
     (`1x`, line 92) or `(TSTATEo == 3'd4) & ~ce_2x` (`2x`, line 135).
   - While frozen at `TSTATEo == 3'd1`, `counter` free-runs modulo 16 and
     asserts `CART_WR <= 1'd0` at `counter == 8` (`1x`, line 123) or `counter == 4`
     (`2x`, line 172) on every wrap where `wr == 1`:
     - **1 extra wrong-data pulse** during `START_DELAY` (`4 ce = 16 hclk`).
     - **0 pulses** during a ROM/CRAM-source burst (`hdma_read_ext_bus == 1`),
       or **multiple extra wrong-data pulses** during a WRAM-source burst.
     - **1 extra wrong-data pulse** during `END_DELAY` (`4 ce = 16 hclk`).
   - **Secondary phase-drift defect:** when `hdma_cpu_stop` drops and `T1`
     resumes, `counter` is out of phase with `TSTATEo`. In our `1x` ROM-source
     trace, `counter` hits `8` on the resumed `T1` cycle **before** `T1 -> T2`
     updates `DO`, causing even the resumed pulse to latch stale `DO` and leave
     `CART_RD == 0` while `CART_DATA_DIR == 1`! This happens even with the
     one-line `gb.v` gate alone (`DUT1`).

### Why Naive Alternatives Fail

- **Gating `gb.v:1158` with `~hdma_active`** (`DUT3`): when `hdma_active` rises
  during an in-flight `T2`/`T3` write (`cpu_wr_n == 0`), `gb.v:350` intentionally
  lets the CPU finish the write, but `~hdma_active` suppresses `cart_wr` and
  **drops** the legitimate store (2 dropped cases per sweep).
- **Replacing `WRITE_CYCLE` with `~cpu_wr_n` in `gb.v:1158`**: `cart.v:108`
  (`1x`, `counter == 3`) and `cart.v:161` (`2x`, `counter == 1`) sample `wr`
  during `T1` to deassert `CART_RD <= 1'd1` before `CART_DATA_DIR` turns on.
  Dropping `wr` during active `T1` leaves `CART_RD` low during writes.

## Minimal Proposed Patch (For Codex / Owner Review)

1. **One-line write gate in `chromatix/verilog/emu/CORE/gb.v`** (plus exposing
   `hdma_cpu_stop` and `cpu_wr_n` to `cart` and `vcart`):

```diff
--- a/chromatix/verilog/emu/CORE/gb.v
+++ b/chromatix/verilog/emu/CORE/gb.v
@@ -88,6 +88,8 @@ module gb (
     output speed,   //GBC
     output DMA_on,
     output hdma_active,
+    output hdma_cpu_stop_o,
+    output cpu_wr_n_o,
     output cpu_stop,
     output cpu_halt,
@@ -349,6 +351,8 @@ wire ce_cpu = cpu_speed ? ce_2x:ce;
 // when hdma is enabled stop CPU (GBC). Finish read/write before stopping CPU
 wire hdma_cpu_stop = (isGBC & hdma_active & cpu_rd_n & cpu_wr_n);
 wire cpu_clken = ~hdma_cpu_stop & ce_cpu;
+assign hdma_cpu_stop_o = hdma_cpu_stop;
+assign cpu_wr_n_o      = cpu_wr_n;
@@ -1155,7 +1159,7 @@ assign cart_sel = ext_bus_rom_sel | ext_bus_cram_sel;
 assign cart_rd = cart_sel & ext_bus_rd;
 wire cart_wrold = cart_sel & ext_bus_wr;
-assign cart_wr = cart_sel & WRITE_CYCLE &  ~hdma_read_ext_bus & ~dma_read_ext_bus;
+assign cart_wr = cart_sel & WRITE_CYCLE & ~hdma_cpu_stop & ~hdma_read_ext_bus & ~dma_read_ext_bus;
```

2. **Independent timing hardening in `chromatix/verilog/emu/cart.v`** (wired via
   `emu_system_top.v`):
   - Add inputs `cpu_stall` (`hdma_cpu_stop_o`) and `cpu_wr_n` (`cpu_wr_n_o`).
   - While `cpu_stall` is asserted, hold `CART_WR <= 1'd1`, `CART_DATA_DIR <= 1'd0`,
     `CART_CS <= 1'd1`, `CART_RD <= 1'd0`, and realign `counter` (`2` in `1x` /
     `1` in `2x` for `TSTATEo == 3'd1`; `0` for `TSTATEo == 3'd4`) so `counter`
     cannot drift during a stall.
   - Gate `CART_DATA_DIR <= 1'd1` and `CART_WR <= 1'd0` on `wr && ~cpu_wr_n`
     (leaving `CART_RD <= 1'd1` gated on `wr` so active `T1` still deasserts
     `CART_RD` before the write driver enables).
   - Also release `CART_WR <= 1'd1; CART_DATA_DIR <= 1'd0;` inside the `T4`
     `counter <= 4'd0` reset branch so a `2x` phase-shifted recovery can never
     leak `CART_DATA_DIR = 1` past `T4`.

## Virtual Cartridge Audit (`vcart_mbc_cache.v`, commit `17b29802`)

Audited against `origin/feat/v2-vcart-mbc-cache-rtl:chip/vcart_cache/vcart_mbc_cache.v`
(lines 162–163, 258–260, 307–345, 366–451). **Finding: NOT immune as written.**

- `emu_system_top.v:247` connects `VCART_WR` directly to `gb.v`'s `cart_wr`.
- `vcart_mbc_cache.v:162-163` (`mbc_wr_req`, `ram_wr_req`) samples `wr`
  level-sensitively on every `posedge hclk` with **no** `~cpu_wr_n` write-phase
  qualification and **no** `wr_done` single-fire latch (unlike upstream
  `chromatix/gateware/vcart.py:278-280`, which tracks `wr_done`).
- Consequence 1 (ungated `cart_wr`): during `START_DELAY` of a ROM-source HDMA
  stalled on `T1`, `dma == 0` so `mbc_wr_req` corrupts the MBC bank register to
  stale `din` right before HDMA begins reading ROM.
- Consequence 2 (even with `~hdma_cpu_stop` on `gb.v:1158`): active `T1` still
  exposes stale `din` to `mbc_wr_req` and `ram_wr_req`, and without `wr_done`
  the Save-RAM FSM immediately re-triggers a second PSRAM write-through when it
  returns to `H_IDLE` while `wr` is still high.
- **Recommended guard for Codex:** qualify virtual cartridge writes with
  `wr_qual = wr && ~cpu_wr_n` (valid `DO` phase) and add a `wr_done` latch
  (`wr_eff = wr_qual && !wr_done`, cleared when `!wr_qual`).

## Verification Results

Run `bash chip/bench/cart_hdma_gate/run.sh` (Verilator 5.020, 0 lint warnings,
0 waivers):

| Test | Configuration | Result |
|---|---|---|
| Test 1: 3,264 stores to `$2000` (`1x`, 4 ROM-src HDMA stalls on `T1`) | `DUT0` ungated (`81ce565`) | `pulses=3272` (`+8` = `4×2` extra), `wrong_data=12` (`8` extra + `4` drifted resumed), `rd_dir_conflict=0` |
| | `DUT1` `~hdma_cpu_stop` only | `pulses=3264`, `wrong_data=4` (resumed `T1` drift), `rd_dir_conflict=28` |
| | `DUT2` gate + `cart.v` timing fix | **`pulses=3264`, `wrong_data=0`, `rd_dir_conflict=0`** |
| | `DUT3` naive `~hdma_active` | `pulses=3264`, `wrong_data=4` (and drops `T2`/`T3` writes in Test 2) |
| Test 2: `1x` ROM (16 T-state × offset cases) | ungated / gate-only / **gate+timing** / naive | `+8` (`12` wrong) / `0` count err (`4` wrong) / **`0` errs** / `2` dropped |
| Test 2: `1x` WRAM (16 cases) | ungated / gate-only / **gate+timing** / naive | `+24` (`28` wrong) / `0` count err (`4` wrong) / **`0` errs** / `2` dropped |
| Test 2: `2x` ROM (8 cases) | ungated / gate-only / **gate+timing** / naive | `+2` (`4` wrong) / `0` count err (`2` wrong) / **`0` errs** / `2` dropped |
| Test 2: `2x` WRAM (8 cases) | ungated / gate-only / **gate+timing** / naive | `+14` (`16` wrong) / `0` count err (`2` wrong) / **`0` errs** / `2` dropped |
| Test 3: `vcart_mbc_cache.v` audit (4 MBC + 4 Save-RAM stores, 2 stalls each) | ungated (no guard) | `mbc_ev=6`, `mbc_wrong_clk=80`, `ram_starts=12`, `ram_wrong=8`, `ram_repeats=6` |
| | gate-only (no guard) | `mbc_ev=4`, `mbc_wrong_clk=16`, `ram_starts=8`, `ram_wrong=4`, `ram_repeats=4` |
| | **guarded (`wr_n` + `wr_done`)** | **`mbc_ev=4`, `mbc_wrong_clk=0`, `ram_starts=4`, `ram_wrong=0`, `ram_repeats=0`** |

## Files

- `cart_ctrl_model.v` — cycle-exact model of upstream `cart.v` and `MODE_TIMING_FIX` hardening.
- `vcart_wr_contract_model.v` — write-handshake contract model of `vcart_mbc_cache.v` (`GUARDED=0/1`).
- `cart_hdma_gate_top.v` — top-level comparison harness for `gb.v:348-351, 1134-1161`.
- `tb_cart_hdma_gate.cpp` — deterministic `GBse`/`T80` + `hdma.v` stimulus driver and assertions.
- `run.sh` — Verilator `-Wall` lint, build, and test runner (wired into `.github/workflows/ci.yml` `chip` job).
