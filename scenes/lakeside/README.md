# Lakeside: a sunset walk in 16 KB

A walk by a lake, from sunset to moonlight and back. It was made for the light part in [Lamplit](../../README.md), and it is the game inside the
[first file whose light worked on a real Chromatic](../../chip/README.md#how-the-file-was-built).

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/lakeside-first-still.webp"><img src="../../media/lakeside-first.webp" alt="The lakeside walk twice, without the light and with it"></picture>

*From the emulator, at its real speed. Left: any Game Boy Color. Right: with the light part. [Longer film](../../media/lakeside.mp4)*

## Play it in a browser

[Play it now](https://locke-explorations.github.io/lamplit/play.html#lakeside), nothing to install. On a phone it shows buttons.

| On the page | Button | What it does |
|---|---|---|
| Arrow keys left, right | Left, right | Walk |
| Arrow keys up, down | Up, down | Move the hour: sun, dusk, moon |
| Shift | Select | Light off, light on |
| X | A | Stop, walk on |
| Z | B | A test card: one lamp, a white square and a gray one that no light changes |

**To film it, touch nothing.** After four seconds the hour moves by itself: about half a minute from sunset to moonlight, half a minute back, and again.
Choose **With the light** and **Full screen** for a clean picture.

## Play it on a Chromatic

[The download for the Chromatic](../../chromatic/README.md) now has [the night](../lakeside-night/README.md) built in, which grew out of this walk. This one is in
[`chip/layout/light-demo-4.fs`](../../chip/layout/light-demo-4.fs), which loads the same way, by hand. **Switch off, then remove the cartridge,** and read that page, which also has the way back. The buttons are the same. Holding Start shows two rows of squares, a
[readout from inside the chip](../../chip/README.md#the-squares-on-the-screen).

[`lakeside.gbc`](lakeside.gbc) is the same game as a normal cartridge file, for any Game Boy Color emulator. There, and on a Chromatic with its own software, it plays without
the light.

## How it looks like more than 16 KB

- The picture is drawn without any light in it. Leaves, wood and ground only say how much light they stop, and everything warm in it is the light part's.
- It is one picture, 256 pixels around. The scroll changes 44 times on the way down the screen, so crowns, far shore, ripples and grass move at their own speeds.
- The light from everywhere changes at the same 44 places: warm at the horizon, cool above.
- The lake is the far shore's own tiles upside down.
- The trunk close by is made of sprites that block light, so its shadow sweeps across the picture.

## Build

`GBDK_HOME=/path/to/gbdk ./build.sh` draws the art, packs it and builds the cartridge. With GBDK 4.4.0 the result is `lakeside.gbc` to the last byte. It also
makes the start content of the chip's memory, `chip/layout/light_demo.hex`.

| File | What |
|---|---|
| `scenery.py`, `art.py` | Draw the trees, the shore and the ground |
| `fit.py`, `build.py` | Fit the picture into 8 palettes, and write the tables in `data.c` |
| `main.c`, `sound.c` | The game. `light.c` and `light.h` come from the [light kit](../../kit/README.md) of Lamplit 1.0, kept in [`lakeside-day/`](../lakeside-day/) |

## Checked

On the simulated Game Boy core with the light part, every lit picture against the exact model: see [`chip/sim/runs/`](../../chip/sim/runs/README.md).
Its sound was only tried in an emulator.
