# Lakeside, the whole day: a sunset walk in 16 KB, with music

The [lakeside walk that glowed on a real Chromatic](../lakeside/README.md), taken further. This one hasn't been on a console yet. Same lake, trees and trunk. New: for a short moment around sunset and sunrise the clouds catch
the light, the whole sky turns pink, peach and lavender, and sun rays come past the clouds. After that comes a clear blue dusk. The day runs by itself, and it has music.

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/lakeside-day-still.webp"><img src="../../media/lakeside-day.webp" alt="The new lakeside twice, without the light and with it"></picture>

*From the emulator, 14 times as fast. Left: any Game Boy Color. Right: with the light part. [The whole day with music](../../media/lakeside-day.mp4), 90 seconds.*

**No light part?** [The lakeside walk](../lakeside-walk/README.md) is this place, rebuilt for any Game Boy Color.

**[Play it now](https://locke-explorations.github.io/lamplit/play.html#lakeside-day)** in your browser.

**To film it, touch nothing.** A day and night take 90 seconds, then it starts again without a cut.

| Button | What it does |
|---|---|
| Left, right | Walk that way |
| Up, down | Turn the hour back, forward |
| A | Stop, walk on |
| B | Time-lapse while held |
| Select | Light off, light on |

After three seconds without a button the day goes on by itself.

`lakeside.gbc` is a plain 32 KB cartridge file without banks. Only 0x0000-0x1FFF (7,930 bytes used) and 0x4000-0x5FFF (7,821 bytes used) have anything in them, so it
also fits inside the Chromatic's chip: `build.sh` also writes `light_demo.hex`, the start content of that memory. Without the light part it is a normal Game Boy Color game with plain colors.

## Build

`GBDK_HOME=/path/to/gbdk sh build.sh` draws the art, packs it, builds the cartridge and compares it with the one here. With GBDK 4.5.0 the result is the same to the last byte.
It needs python3 with numpy and Pillow.

| File | What |
|---|---|
| `scenery.py`, `art.py` | Draw the trees, the clouds, the shore and the ground, without any light in them |
| `fit.py` | Fits the picture into 8 palettes and into tiles |
| `build.py` | The hours of the day, the sprites and all tables. **The sky's colors are in the lists `SKYCOL`, `AIR`, `PINK` and `CLOUDS`** |
| `squeeze.py`, `unpack.s` | A small packer and its unpacker, made for this game |
| `main.c`, `fast.s` | The game |
| `music.s` | Skyfire, made by the [`music`](../../music/README.md) folder |
| `light.c`, `light.h` | From the [light kit](../../kit/README.md) of Lamplit 1.0, which this cartridge was made with |
| `check/` | The tests below |

## How the pink moment works

- The picture has no light in it. The dark middles of the clouds say that they stop light, the thin parts let it through. The rays are the light part's own work: light that got past a cloud.
- The sun has two parts. The large one glows softly, a small heart in it glows strongly and gives the rays their edges.
- Before and after, the three cloud colors turn into the color of the sky and stop no light, so nobody sees the clouds come and go. In the hours without them a second map without clouds is shown.
- The sun dims for a moment just before, and breaks through on the beat: hour 85 on the way down, hour 127 on the way up. The music and the sky count the same hours, so they can't drift apart.

## Checked in the light emulator (`emulator/core`, SameBoy 1.0.5 with the light part)

- 3,464 screens, 2,372 of them with random buttons: every background line is the drawn line moved by one whole shift, 0 wrong pixels (`check/screens.py`, sprites left out).
- 60 pictures a second: over 39,500 pictures, 28,000 of them with random buttons, the latest work ended on line 86 of 144. The hour never jumps by more than one step (`check/late.js`).
- With random bytes in the two empty ranges, 6,000 pictures come out the same, so nothing is read there. The register for more work memory is never written.
- Fireflies and grass at night are as bright as in the first version: 9.4 lit firefly points a picture against 9.2, measured at two hours.

On the simulated chip: 1,525 lit pictures, 0 with a wrong pixel, from the start of the day, the pink moment and the night ([logs](../../chip/sim/runs/README.md)).

**Not checked:** a real Chromatic, any other emulator, and the sound by ear.

    LIGHTCORE=$PWD/../../emulator/core/lightcore.js node check/run.js lakeside.gbc labels.bin labels 9000 "10:9000:RANDOM" 700 7 && python3 check/screens.py labels.bin
    OUT=/tmp/measure DEF=-DMEASURE GBDK_HOME=/path/to/gbdk sh build.sh; node check/late.js /tmp/measure/lakeside.gbc 11500

## Where it comes from

Art, game, packer and music were made from scratch for this project. Nothing is borrowed from another game, tune or engine. The packer uses Elias gamma codes and the
reuse of the last distance, which are well-known ideas (Elias 1975; aPLib and ZX0 do the latter).
