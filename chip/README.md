# The chip side

A block between the Game Boy's picture unit and the screen. The base is [ChromatiX](https://github.com/enjoy-digital/chromatix) at commit
`81ce565`, with its Game Boy core at `44f43d5`.

**One build of this has run on one real Chromatic:** first as [`layout/light-demo-4.fs`](layout/light-demo-4.fs), then with another game inside as `light-demo-11.fs`. The file in the download, [`light-demo-12.fs`](../chromatic/README.md), is the same with a third game, and it ran there too. A mistake in a chip design
can drive a pin the wrong way, so please don't load a file you built from this unless you can check it yourself.

## Please don't

- **Don't write it to permanent memory.** That means no `chromatix.py --flash` and no `chromatix_flash.py flash`. This design has no USB of its own, so you can't count on
  ModRetro's updater to get back.
- **Don't build without `--with-light-demo`.** That gives an early version that switches on the cartridge's power and drives its pins. It was never checked or run.
- **Don't load a file made with unpatched yosys steps, nextpnr or Apicula.** Besides a dark picture, eight cartridge pins and pin L3 can end up driving all the time.
  `pins/all.sh` checks a finished file for that.
- **Don't expect the other options to work:** `--with-bios`, `--with-debug-bridge`, `--with-utmi-monitor` and Gowin's own tool were never tried with this patch.

Known fault: if the memory test fails, this version starts it again and again instead of stopping. The screen then shows the squares described below.

## What is where

| Folder | What |
|---|---|
| [`engine/`](engine) | The light part (`light_engine.v`), its link to the Game Boy core (`light_tap.v`) and the exact model it must match, bit for bit (`uc.h`). `test.sh` compares them, and `light_checks.sv` stops the simulation when the design breaks one of its own rules |
| [`vcart_cache/`](vcart_cache) | Zero-BRAM distributed-LUT-RAM Virtual Cartridge controller (`vcart_mbc_cache.v`: ROM-only, MBC1, MBC2, MBC3 without RTC, MBC5; 64 × 16 B lines) co-simulated with `chromatic_light` (`BASE=23'h200000`) on one `MultiPortRAMCtrl`-priority PSRAM |
| [`patch/`](patch) | Everything that differs from ChromatiX, the light part included |
| [`sim/`](sim/README.md) | The Game Boy core with the light part, every picture compared with the model. Also the logs and recordings behind [TESTED.md](../TESTED.md) |
| `whole/` | The whole console in simulation: Game Boy core, light, memory controller and screen. `run.sh <patched ChromatiX> <game.gbc> [pictures]` |
| `bench/` | The finished chip at its pins: cartridge, screen memory, two-wire bus, screen, power switch. Takes the source or the finished netlist |
| `layout/` | What the file that ran was laid out from: top level, pin list, clock limits, scripts (`make-netlist.sh` first), and the start content of the memory that holds its game |
| `open-tools/` | Changes to nextpnr (`08f929d`) and Apicula (`2b32dff`, with the 0.36 chip database), needed to make a file for this chip without Gowin's tool |
| `pins/` | Checks a finished file against its layout (lookup tables, flip-flops, multipliers, memory blocks, and every wire that has a switch in the file) and against a public file that somebody else made with Gowin's own tool (pins, banks, clocks). `all.sh` runs everything, `judge.sh` decides from the reports, `known/` holds what each report has to say, line by line |
| [`fit/`](fit/README.md) | Size counts of several versions |
| [`vcart/`](vcart/README.md) | Simulated-only RTL for the `GW_JTAG` → PSRAM virtual-cartridge bridge (`jtag_vcart_bridge.v`) and `$3F0000` external `.table` auto-boot loader (`table_autoload.v`), co-simulated with `light_engine.v` |
| [`vcart_system/`](vcart_system/README.md) | Unified Lamplit 2.0 system co-simulation (`vcart_system_top.v`) combining `jtag_vcart_bridge`, `table_autoload`, 0-BRAM `vcart_mbc_cache`, hardened `light_cdc`, and fast `chromatic_light` (`BASE=23'h200000`) with warm-reset burst drain |

Words in capitals in the scripts (`CHROMATIX`, `BENCH`, `NEXTPNR`, `APYCULA`, ...) stand for your own folders. Tools: yosys 0.72, Verilator 5.

## Get the patched design

```sh
git clone --recursive https://github.com/enjoy-digital/chromatix && cd chromatix
git checkout 81ce565 && git submodule update
git apply /path/to/chip/patch/chromatix-81ce565-light.patch
```

## The light demo

It needs no cartridge: a small game, [`scenes/lakeside/`](../scenes/lakeside/README.md), sits in the unused half of the Game Boy's work memory. The cartridge
side stays in ModRetro's own "off" state, the menu is off, and there is no USB. The finished layout uses 76% of the lookup tables and all 56 memory
blocks, and meets every timing limit by the layout tool's estimate:

| Clock | Reached | Needed |
|---|---|---|
| The Game Boy | 17.75 MHz | 16.84 |
| The light and the memory | 77.3 MHz | 67.3 |
| The memory's pins | 334 MHz | 134.8 |

### How the file was built

**`light-demo-4.fs` and `light-demo-12.fs` were built from the source [as it was in Lamplit 1.0](https://github.com/locke-explorations/lamplit/tree/v1.0/chip).** Several safety fixes have landed in `chip/engine/` since, for the next file:
ambient values and pending mark writes clear cleanly on reset, mark writes avoid same-address block-RAM read/write collisions on `acr`, uninitialized PSRAM is masked to zero until the first finished light picture swaps in, `MULTALU27X18` sets `.C_SEL(1'b1)` explicitly (with an `LT_NO_DSP` guard), and `light_tap.v` takes over values only when new while keeping pixels at least 16 memory clocks apart under clock jitter. No file has been built from the changed source, and nothing in it has been on a console. To repeat the steps below and get the same files, start from the tag `v1.0`.

Versions: LiteX `06029811c770`, Migen `e19524c963a8`, LiteDRAM `04a7bba07a22`, LiteI2C `9aadd8b9fab3`, LiteICLink `9ebb1cd86ded`, LiteScope `1ed85cb16d9a`,
Amaranth 0.5.8, LUNA 0.2.3, usb-protocol 0.9.2, yosys 0.72 (`d7023d2a3`), nextpnr `08f929d` and Apicula `2b32dff`, the last two with the patches in `open-tools/`.

1. `python3 chromatix.py --build --no-compile --with-light-demo` in the patched ChromatiX writes `chromatic.v` and `chromatic.cst`. The ones used are in
   `layout/`. In the pin list, the USB pins were then set to plain inputs by hand.
2. `whole/gb_vhdl.v` is the VHDL part of the Game Boy core, translated once with GHDL.
3. `layout/make-netlist.sh <patched ChromatiX> layout whole/gb_vhdl.v netlist.json` puts everything where yosys looks for it, then runs yosys, `fixneg.py` and `markce.py`.
4. `place-and-route.sh`, seed 1. About 8 minutes.
5. Only when you change the game and nothing else, you can skip step 4: do step 3 with the new `light_demo.hex`, then `transplant.py old-netlist new-netlist layout out`. It stops unless the two
   netlists differ only in cell settings, and writes those into the finished layout. For the lakeside scenes these are the start values of 8 memory blocks. `layout/another-game.sh` does steps 3, 5 and 6 in one go.
6. `open-tools/pllfix.py`, then the packer: `pack.py -d GW5A-25A --mspi_as_gpio --cpu_as_gpio --sspi_as_gpio --i2c_as_gpio -o out.fs layout.json`.
   `open-tools/patchdb.py` prepares its chip database. `pins/all.sh` does this step and then runs every check of the finished file, in about half a minute:

       git clone https://github.com/tmagri/chromatic_fpga_sgb_oc     # the public file, not made by ModRetro. We used commit 8cff8d8
       chip/pins/all.sh chip/layout/light-demo-4.layout.json.gz <patched Apicula> chromatic_fpga_sgb_oc <new folder> chip/layout/light-demo-4.fs

   It needs Python with Apicula's libraries and numpy, and yosys 0.72 for its list of the chip's cells. It ends with "all 12 checks passed" and 0, or names what failed and ends with 1. With the second
   fault below put back into the packer, it stops at the multipliers. The last file is the known one, and the packed file has to be the same, byte for byte: a changed lookup table shows up nowhere else.
   For a design of your own there is no known file. Write `none` instead. Then it ends with 2 and says that this is not a release check.

   About the wires: the layout has 201,916. 185,652 have switches in the file, and all of them are set. 8,007 are listed without a switch, so the file can't show them. The other 8,257 aren't in the tool's list of the chip:
   each is the fixed link from a lookup table to the flip-flop beside it. No switch is set that no wire asks for.

**The packer has to be the patched one.** One of the two fixes below is only there, so an unpatched Apicula makes a dark file.

`layout/light-demo-4.layout.json.gz` is the finished layout after `pllfix.py`. Packing it gives `light-demo-4.fs`, the first file that glowed on a console, byte for byte.

**`chromatic/light-demo-12.fs`, the file in the download, is that same layout with [the night at the lakeside](../scenes/lakeside-night/README.md) inside.** That scene's `build.sh` writes the
`light_demo.hex`, and `another-game.sh` makes the file from it, byte for byte.

All steps but the second were repeated from these files on 24 December 2026, with the versions above. Steps 3, 4 and 6 gave the same `light-demo-4.fs`, byte for byte, and so did the shortcut in
step 5. Step 3 was also repeated on a second computer, with the same netlist. Other versions of the tools were not tried, and they may well give another file. If you regenerate the start contents in step 1, LiteX writes the
current date into `chromatic_mem.init`, and the checksum changes.

### Two faults only the console could show

The first two files ran their game, but nothing glowed. Both faults came from building with the free tools, and the simulations couldn't show either.

1. **The memory never answered.** Each pin of the console's extra memory had its own 4:1 serializer (OSER4, IDES4), and each starts counting when its own reset
   ends. The pins could disagree. They now use plain double-rate registers and a 2:1 step in logic, which can't fall out of step
   (`chromatix/gateware/psram_phy.py` in the patch). The second file showed that the memory now worked.
2. **The light never added up.** Apicula leaves the third input of a multiply-and-add block (`MULTALU27X18`, setting `C_SEL`) switched off when a design
   doesn't mention it. Gowin's own default is on. Ten blocks lost their "+ c". Fixed in the packer. With that fault put into the simulation on purpose,
   the picture went dark the same way as on the console.

### The squares on the screen

The demo draws a readout over the picture while Start is held, or by itself when the memory doesn't work. The upper part shows what the memory's nine data pins carried
during the first read. Below it are two rows of 20 squares, green for 1 and red for 0. The first six say: memory ready, setup error, answer too late, data too slow,
self-test finished, self-test failed. So green, red, red, red, green, red is good. The counter of finished light pictures in the second row should keep changing.

## Two versions of the console's board

ModRetro's newest source (v18.14) knows an older and a revised board, which switches cartridge power and the link port's direction. This design
follows it: `cartridge_interface.v` in the patch is ModRetro's file with two lines changed, because yosys turned the original form into data pins that
always drive against the cartridge.

## What the free tools get wrong for this chip

Found while building the demo, and worked around here. Each deserves a second look.

- yosys: `assign CART_RST = 1'bZ` becomes an unknown driver, holds the Game Boy in reset and silently removes logic. A `z` inside a nested `?:` is
  lost. Falling-edge flip-flops with an enable become rising-edge ones behind an inverter (`layout/fixneg.py` puts them back).
- Apicula: `C_SEL`, above. The memory's bank has two bank tiles and only one is known, so its voltage was never written. `SSTL18_I` is renamed to a type that doesn't
  exist. The clock table puts every PLL at (0,0). An unused pin (L3) is left driving. The battery reading's input buffer is left out.

## License

GPL-3.0, except `open-tools/`, whose patches are under the licenses of nextpnr (ISC) and Apicula (MIT). The generated files hold parts of other
projects: see [NOTICES.md](NOTICES.md).
