# The simulated runs

Recorded on 24 December 2026 with [`run.sh`](../run.sh): the Game Boy core of ChromatiX 81ce565 with `../../patch/` applied, simulated in Verilator.
This is simulation, with a memory chip that always answers. The patch is the one the file that glowed on a real Chromatic was built from, [as it was in Lamplit 1.0](https://github.com/locke-explorations/lamplit/tree/v1.0/chip/patch).

**The source has changed since, for the next chip file.** The first two cartridges were run again with the changed source on 25 December 2026: the first 324 of the 326 recorded pictures and the first 254 of 256, every one the same as the recorded one, bit for bit. The other runs weren't repeated yet.

| Cartridge | Checked against the exact model, `../../engine/uc.h` | Compared with the emulator |
|---|---|---|
| [`scenes/test-garden/glow.gbc`](../../../scenes/test-garden/glow.gbc) | 295 lit pictures, 0 with a wrong pixel ([glow log](chip-sim-glow.log)) | 297 pictures, 0 drawn or lit differently |
| [`kit/example/rgbds/garden.gbc`](../../../kit/example/rgbds/garden.gbc) | 234 lit pictures, 0 with a wrong pixel ([garden log](chip-sim-garden.log)) | 236 pictures, 0 drawn or lit differently |
| [`scenes/lakeside/lakeside.gbc`](../../../scenes/lakeside/lakeside.gbc), its first 12 seconds with no button pressed | 675 lit pictures, 0 with a wrong pixel ([lakeside log](chip-sim-lakeside.log)) | 679 pictures, 0 drawn differently. The light differs by a hair, see below |
| [`scenes/lakeside-day/lakeside.gbc`](../../../scenes/lakeside-day/lakeside.gbc), its first 12 seconds | 675 lit pictures, 0 with a wrong pixel ([day log](chip-sim-lakeside-day.log)) | 673 pictures, the same |
| The same game, started just before the pink moment (hour 76) | 475 lit pictures, 0 with a wrong pixel ([hour 76 log](chip-sim-lakeside-day-pink.log)) | 473 pictures, the same |
| The same game, started at night (hour 150) | 375 lit pictures, 0 with a wrong pixel ([hour 150 log](chip-sim-lakeside-day-night.log)) | 373 pictures, the same |
| An earlier version of [the night at the lakeside](../../../scenes/lakeside-night/README.md), 90 seconds long and no longer in this repository, from power-on through its eclipse | 686 lit pictures, 0 with a wrong pixel ([eclipse log](chip-sim-lakeside-night.log)) | 686 pictures, the same as the first Lakeside |
| The same game, started before the meteor (hour 178) | 446 lit pictures, 0 with a wrong pixel ([hour 178 log](chip-sim-lakeside-night-meteor.log)) | 446 pictures, the same |
| The same game, started just before midnight (hour 234) | 386 lit pictures, 0 with a wrong pixel ([hour 234 log](chip-sim-lakeside-night-midnight.log)) | 386 pictures, the same |
| The same game, started just before the hit (hour 140) | 446 lit pictures, 0 with a wrong pixel ([hour 140 log](chip-sim-lakeside-night-hit.log)) | 446 pictures, the same |
| Together | **4,693** | **4,695** |

The [30-second night in the download](../../../scenes/lakeside-night/README.md) was checked afterwards, against the exact model only: 3,782 lit pictures expected, 3,782 compared, 0 with a wrong pixel.

| Run | Buttons and pictures | Expected | Compared | With a wrong pixel | Slowest light picture |
|---|---|---|---|---|---|
| The whole loop in fast motion ([fast loop log](chip-sim-lakeside-30s-fast.log)) | `KEYS=1:700:B`, 700 | 673 | 673 | 0 | 29.74 ms |
| Black start, moon and sunrise at its own pace ([moon and sunrise log](chip-sim-lakeside-30s-start.log)) | none, 1,050 | 1,023 | 1,023 | 0 | 29.74 ms |
| From the sunrise to the meteor ([sunrise to meteor log](chip-sim-lakeside-30s-middle.log)) | `KEYS=1:410:B`, 1,030 | 1,003 | 1,003 | 0 | 29.74 ms |
| The meteor, the hit and the pieces, into the next loop ([impact log](chip-sim-lakeside-30s-impact.log)) | `KEYS=1:486:B`, 1,110 | 1,083 | 1,083 | 0 | 29.74 ms |

A light picture may take 33.49 ms. The first 27 pictures of each run are left out, because the light needs that long to start. The last picture of a `KEYS` range is not part of it. The runs overlap, so some moments count twice.
This is the Game Boy core and the light part from source, not the finished chip file: no pins, no real memory chip, no console.

The model check starts two pictures later, once the first light is on show. The lakeside walks change their table 44 times a picture, and every
pixel is judged by the table that held for it. For the runs that start at another hour, `hour` and the direction it moves in (`hour_step`) were given other starting values in `main.c`, nothing else.
The four logs of the night count higher, because each also holds 287 pictures of the black start, all right too. A light picture took 29.83 ms at most.

**Where the emulator differs from the chip.** When a game changes the light from everywhere in the middle of a picture, the emulator is a few pixels early or late. In the 4,162 lakeside pictures
that touched at most 253 of 23,040 pixels, at the left end of lines, by at most 13 of 63 brightness steps. Games that write their table between pictures, like the first two, come out the same.

`chip_glow.bin.xz` and `chip_garden.bin.xz` are the chip's own pictures. With them the comparison can be repeated without simulating the chip.
Unpack them, then, from `emulator/tests/` after `test.sh` has run:

```sh
../build/test_timing ../../scenes/test-garden/glow.gbc 400 "" "" glow.bin
python3 compare_with_chip.py ../../chip/sim/runs/chip_glow.bin glow.bin 29
../build/test_timing ../../kit/example/rgbds/garden.gbc 330 "" "" garden.bin
python3 compare_with_chip.py ../../chip/sim/runs/chip_garden.bin garden.bin 20
```

The garden has been built again since, with a kit that looks for the light part before every write. In the emulator, 1,200 pictures of the two came out the same. The file the chip played is `git show v1.1:kit/example/rgbds/garden.gbc`.

SHA-256:

```
dae3148775cab149b46e922595bdeff2304326a3a870da57ddbb92a82e8b3e3b  scenes/test-garden/glow.gbc
1fedc46e4546bb660638984f365fa416d1e07ef9a4068c4e052b161f2973b263  kit/example/rgbds/garden.gbc, as in Lamplit 1.1
01a19efc2617bc70315b3cec025f7246ae3cffbef9af7af7962177d953cdef33  scenes/lakeside/lakeside.gbc
f849cfd4b83b364f251543c2d855f703b5b245847909376afd3e4f3e10b1bf45  scenes/lakeside-day/lakeside.gbc
aa6bdcae2554ecc0086148c88b3d91d4eabc7dcf84995782ec466b7933106bd0  chromatix-81ce565-light.patch, as in Lamplit 1.0
3bc35d343454d8bda09435879609e2c06c9a7df59b0eedcf73f199f0e55a8445  chip_glow.bin
19ff36372bab93cefe395fffa951aa3eaa767fccebd16d5d4ac68a9fec31da37  chip_garden.bin
```
