# GW5A-25A `GW_JTAG` Discovery & Apicula Patching Toolkit

Self-contained kit for discovering the `GW5A-25A` (`GW5A-EV25UG256CC1/I0` (UBGA256C))
`GW_JTAG` tile, wires, and fuse bits so `USER1 (0x42)` / `USER2 (0x43)` work in
`nextpnr-himbaechel` + `gowin_pack`.

> **Safety rule (ironclad):** Everything in this folder is for **volatile SRAM
> only**. Never write permanent flash, OTP, or efuse. Always keep the Chromatic
> cartridge slot **empty** before loading; power-cycling (with USB unplugged)
> reverts the console completely.

## Files

| File | Purpose |
|---|---|
| [`gw_jtag_loopback.v`](gw_jtag_loopback.v) | Minimal zero-pin-output `GW_JTAG` `USER1 (0x42)` / `USER2 (0x43)` 32-bit echo design (plus `USE_SIM_STUB` behavioral TAP model) |
| [`gw_jtag_empty.v`](gw_jtag_empty.v) | Identical zero-pin baseline top module with no `GW_JTAG` instance for 1-to-1 `.fs` fuse diffing |
| [`test_loopback.cpp`](test_loopback.cpp) | Verilator testbench verifying `USER1` magic/echo, `Pause-DR`, `BYPASS`, `USER2` counter, and `Test-Logic-Reset` |
| [`run_sim.sh`](run_sim.sh) | Lints both Verilog files with `verilator --lint-only -Wall` and runs the Verilator simulation |
| [`probe_gw5a_jtag.py`](probe_gw5a_jtag.py) | Stdlib-only CLI with `diff-fs`, `inspect-chipdb`, and `emit-patch` |
| [`test_probe_gw5a_jtag.py`](test_probe_gw5a_jtag.py) | Unit tests for `.fs` parsing, diffing, chipdb inspection, patch emission, and safety checks |

## Runbook (Mac mini with Gowin EDA + Apicula + openFPGALoader)

### Step 1: Check `GW5A-25A.msgpack.xz` and build the two `.fs` files

First inspect what your Apicula chipdb currently has for `GW_JTAG`:

```sh
python3 chip/open-tools/gw5a_jtag/probe_gw5a_jtag.py inspect-chipdb \
  --db APYCULA/apycula/GW5A-25A.msgpack.xz \
  --json gw5a_chipdb_jtag.json
```

In Gowin EDA, create two projects targeting `GW5A-EV25UG256CC1/I0` (UBGA256C) with the exact
same bitstream options and **no pin constraints** (zero external I/O pins):

1. `gw_jtag_empty.v` (top: `gw_jtag_empty`) -> `gw_jtag_empty.fs`
2. `gw_jtag_loopback.v` (top: `gw_jtag_loopback`, `USE_SIM_STUB` **undefined**) -> `gw_jtag_loopback.fs`

Note: check whether your Gowin EDA release instantiates `GW_JTAG` directly as
a black box on `GW5A-25A` or wraps it inside a GAO/JTAG IP stub. If the port
names differ, adjust only the `GW_JTAG` instantiation block.

### Step 2: Diff `gw_jtag_empty.fs` vs `gw_jtag_loopback.fs`

```sh
python3 chip/open-tools/gw5a_jtag/probe_gw5a_jtag.py diff-fs \
  --base gw_jtag_empty.fs \
  --jtag gw_jtag_loopback.fs \
  --json jtag_diff.json
```

On GW5A-25A (536-bit frames), `diff-fs` skips the trailing 16-bit frame
CRC/padding slice by default (pass `--include-trailer` to inspect those bits)
and also reports any `0x6a`/`0x6b` extra slot differences separately.

### Step 3: Load into volatile SRAM only and scan `USER1` / `USER2`

Remove any cartridge first. On Chromatic, confirm the chip and load strictly to
volatile SRAM (matching [`chromatic/try-the-light.sh`](../../../chromatic/try-the-light.sh)):

```sh
openFPGALoader --cable gwu2x --detect
openFPGALoader --cable gwu2x --write-sram gw_jtag_loopback.fs
```

On a generic dev board, use `openFPGALoader -b <board> -m gw_jtag_loopback.fs`
(SRAM mode).

Then scan with an 8-bit IR (LSB first):

- **`USER2 (0x43)`**, 32-bit DR: expect `0x4C540000` (`"LT"` + `0` updates).
- **`USER1 (0x42)`**, 32-bit DR, shift in `0x12345678`: expect `0x4C544A31` (`"LTJ1"`).
- **`USER2 (0x43)`**, 32-bit DR: expect `0x4C540001`.
- **`USER1 (0x42)`**, 32-bit DR, shift in `0x00000000`: expect `0x12345678 ^ 0xA5A55A5A` = `0xB7910C22`.

Power-cycle (and unplug USB) to return to the console's normal state.

### Step 4: Emit draft Apicula patch and verify

Once you identify the `GW_JTAG` tile `ROW,COL` from Step 1 / Step 2:

```sh
python3 chip/open-tools/gw5a_jtag/probe_gw5a_jtag.py emit-patch \
  --diff jtag_diff.json \
  --tile ROW,COL \
  --out gw5a_jtag_patch_draft.txt
```

Review the generated `apycula/chipdb.py` (`fse_create_jtag`) and
`apycula/gowin_pack.py` (`get_GW_JTAG_fuses`) snippets, apply them to your local
Apicula checkout, rebuild `gw_jtag_loopback.fs` with the open tools
(`yosys` + `nextpnr-himbaechel` + `pack.py`), and re-run `diff-fs` against
Gowin's `gw_jtag_loopback.fs` to confirm the fuses match.

## Local checks (no hardware needed)

```sh
python3 -m unittest chip/open-tools/gw5a_jtag/test_probe_gw5a_jtag.py
chip/open-tools/gw5a_jtag/run_sim.sh
```
