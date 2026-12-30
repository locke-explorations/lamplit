# A cartridge in the slot, simulated

`slot_top.v` joins the Game Boy core, ModRetro's cartridge switch-on sequence (`cartridge_interface.v`) and the light part. `tb_slot.cpp` plays the level shifter
and a cartridge with up to 8 MB and 128 KB of its own memory. **Digital simulation only.** It says nothing about voltages, heat or a real cartridge's timing. One console has run this path with the light, [with two games, once each](../../../TESTED.md#has-it-run-from-a-real-cartridge).

```sh
./run.sh /path/to/chromatix ../../../kit/example/rgbds/garden.gbc 40        # ChromatiX with ../../patch applied
stress/build.sh && KEEP=1 ./run.sh /path/to/chromatix stress/cram.gbc 32    # needs RGBDS. KEEP=1 skips the build
```

It ends with an error if a lit pixel differs from `../../engine/uc.h`, if a write at the slot is extra, missing or wrong, or if two sides drive the same wires. The first 20 or so pictures are
the start-up and have no light, so ask for at least 30.

| Setting | What it does |
|---|---|
| `NEWBOARD=1` | The revised board instead of the older one |
| `LAT=16` | How long the cartridge takes to answer, in steps of 14.9 ns |
| `KEYS=30:33:A` | Holds a button from one picture to another |
| `EV=40:power=0,44:power=1` | Moves the power switch, the menu button (`menu`) or the cartridge's reset line (`crst`), counted in 60ths of a second |

## Extra writes to the cartridge

`stress/main.asm` keeps writing to the cartridge's bank switch and memory while HBlank DMA copies data, and moves the picture sideways by single dots. In the Game Boy core at `44f43d5`,
a DMA that starts in the first step of a write freezes the processor with its write signal still up and the previous byte on the wires. The cartridge then gets one write too many.
One more condition on `cart_wr` in `gb.v` stops it. It is part of `../../patch`. 32 pictures each:

| Copy from | Writes the game makes | At the slot before | With the condition |
|---|---|---|---|
| Cartridge ROM | 21,377 | 21,563 | 21,377 |
| Cartridge RAM | 21,377 | 21,563 | 21,377 |

At double speed these cartridges never hit the critical moment, so `fastrom` and `fastwram` show nothing about it.
