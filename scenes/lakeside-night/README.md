# Lakeside, the sunrise and the meteor: thirty seconds in 16 KB, with music

The [lakeside walk that glowed on a real Chromatic](../lakeside/README.md), taken further, in half a minute. The moon comes up over the fireflies, the sun breaks out on the music's first drop, the walk goes on through pink and golden light, and
on the second drop a burning meteor hits the lake. It breaks into pieces that fly over the water, splash down and burn on, and all of it shows in the lake. Then the moon rises again.

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/lakeside-night-still.webp"><img src="../../media/lakeside-night.webp" alt="The moon, the sunrise and the meteor, twice, without the light and with it"></picture>

*From the emulator, a part of it, at its real speed. Left: without the light part. Right: with it. [The whole night with music](../../media/lakeside-night.mp4), 30 seconds. **That film flashes quickly** for half a second at 22 seconds, when the meteor hits.*

**Calmer since 30 December 2026:** the ground used to shake so fast after the hit that a large picture flashed about ten times a second. Now it shakes eight times slower, and our own estimate stays below three flashes a second up to about five times the console's size. It isn't a certified test. The film, and the chip file you can download, still have the fast shake.

**[Play it now](https://locke-explorations.github.io/lamplit/play.html#lakeside-night)** in your browser.

**To film it, touch nothing.** The screen stays black for about 5 seconds while the scene is unpacked. After that it runs by itself, 30 seconds in a loop without a cut.
Select switches the light off and on at any moment, and the scene goes on by itself.

| Button | What it does |
|---|---|
| Left, right | Walk that way |
| Up, down | Turn the time back, forward |
| A | Stop, walk on |
| B | Time-lapse while held |
| Select | Light off, light on |

After a button has moved the time, the scene waits for the music and then goes on by itself, so the sunrise and the hit always come on the beat.

`lakeside.gbc` is a plain 32 KB cartridge file without banks. Only 0x0000-0x1FFF (7,382 bytes used) and 0x4000-0x5FFF (8,027 bytes used) have anything in them, so it
also fits inside the Chromatic's chip: `build.sh` also writes `light_demo.hex`, the start content of that memory. Without the light part it is a normal Game Boy Color game with plain colors.

## Build

`GBDK_HOME=/path/to/gbdk sh build.sh` draws the art, packs it, builds the cartridge and compares it with the one here. With GBDK 4.5.0 the result is the same to the last byte. `DEF=-DCHIP_FILE` in front gives the version inside the chip file, with the fast shake.
It needs python3 with numpy and Pillow.

| File | What |
|---|---|
| `scenery.py`, `art.py` | Draw the trees, the leaves above you, the clouds, the shore and the ground, without any light in them |
| `meteor.py` | Works out the tumbling rock and draws the fire behind it |
| `fit.py` | Fits the picture into 8 palettes and into tiles |
| `build.py` | The hours of the scene, the sprites and all tables. **The sky's colors are in the lists `SKYCOL`, `AIR`, `PINK` and `CLOUDS`** |
| `squeeze.py`, `unpack.s` | Two small packers and their unpackers, made for this game |
| `main.c`, `fast.s` | The game. When things happen is at the top of `main.c`: `SUNRISE`, `HIT`, `WALK` |
| `music.s` | Skyfire from the [`music`](../../music/README.md) folder, cut to 16 bars: both drops and what leads up to them. `build.py` packs its notes |
| `light.c`, `light.h` | From the [light kit](../../kit/README.md) |
| `check/` | The tests below |

## Thirty seconds, in order

Times are for an untouched run from power-on, 60 pictures a second.

| Picture | Seconds after the first light | What happens |
|---|---|---|
| 1 to 309 | | The screen is black, the scene is unpacked |
| 310 | 0 | The moon rises, fireflies light the path |
| 450 | 2 | The walk begins |
| 758 | 7.5 | **Sunrise**, on the first drop. Pink sky, sun rays past the clouds, then gold |
| about 1,300 | 17 | The sun is down, stars and fireflies come back |
| 1,392 | 18 | **Meteor.** A new star, then a rock on fire that comes closer and closer |
| 1,652 | 22.5 | It hits the lake, on the second drop. One flash |
| 1,660 to 1,750 | 22.7 to 24 | Eight pieces fly over the lake and splash down. Small fires burn on the water, along the shore and one on the path |
| 2,102 | 30 | The fires are out, the moon rises again |

- **The pink light:** the picture has no light in it. The dark middles of the clouds say that they stop light, the thin parts let it through. The rays are the light part's own work: light that got past a cloud.
- **The meteor** is a lump of rock with craters, worked out as a body in space by `meteor.py` in 18 pictures, each turned a little further and a little larger. Its light is live: it falls on the
  leaves, the hills, the path and the water while it moves.
- **The pieces** fly in arcs, each to its own place on the lake. Half of them take a step in each picture, because there isn't time for all. The fires they leave give off light, and so do their reflections.
- **The flash** is a single one that fades within a second and never flickers.
- **Scene and music count the same hours**, 16 to a bar, so they can't drift apart.
- **The loop** has 1,792 pictures. The walk takes 1,024 steps, after which shore and trunk stand where they stood before.
- **The light in the air** has 44 heights. They are mixed into a second list while the first one is on show, and then the lists change places. So a change always reaches the whole screen at once.

## How it fits

- All tiles, 10,208 bytes, take less than half of that: each dot is stored by how likely its color is next to the dots on its left and above it (a range coder of the rANS kind). Unpacking them takes most of the 5 seconds before the first light.
- Tables, notes and maps are packed by looking back for the same bytes. The hours and the map are stored as steps from one byte to the next, which packs far better.

## Checked in the light emulator (`emulator/core`, SameBoy 1.0.5 with the light part)

- 2,822 screens, 2,086 of them with random buttons: every background line is the drawn line moved by one whole shift, 0 wrong pixels (`check/screens.py`, sprites left out).
- 60 pictures a second: over 39,500 pictures, 28,000 of them with random buttons, the latest work ended on line 133 of 144 (`check/late.js`). That is a build with the measuring in it (`-DMEASURE`), not the bytes of `lakeside.gbc` itself.
- Select pressed 233 times: the light went off and on every time, and without it the picture is the plain one.
- After Up, Down or B, the sunrise and the hit fall on the same note as in an untouched run.
- With random bytes in the two empty ranges, 5,000 pictures come out the same, so nothing is read there. The program never writes the register for more work memory.
- Started with four different random contents of the work memory, the first 900 pictures are the same.
- The console shows 10 sprites on a line. In 448 of the 1,792 pictures of a loop some line asks for more, most of them after the hit, up to 25 on one line while the pieces fly (`check/sprites.js`). What is left out then are bits of fire and embers, and now and then a falling piece for a picture or so.

- On the simulated chip: a whole loop in fast motion and at its own pace, 3,782 lit pictures, 0 with a wrong pixel ([logs](../../chip/sim/runs/README.md)). That is the light on the picture, worked out from the chip's source, not the finished file.
- On a real Chromatic: it ran inside the chip on 24 December 2026, with the light part ([the download](../../chromatic/README.md)). Watched by its owner, not measured.

**Not checked:** any other emulator, and the sound by ear.

    LIGHTCORE=$PWD/../../emulator/core/lightcore.js node check/run.js lakeside.gbc labels.bin labels 9000 "10:9000:RANDOM" 700 7 && python3 check/screens.py labels.bin
    OUT=/tmp/measure DEF=-DMEASURE GBDK_HOME=/path/to/gbdk sh build.sh; node check/late.js /tmp/measure/lakeside.gbc 11500

## Where it comes from

Art, game, packer and music were made from scratch for this project. Nothing is borrowed from another game, tune or engine. The packer uses Elias gamma codes and the
reuse of the last distance, which are well-known ideas (Elias 1975; aPLib and ZX0 do the latter), and rANS (Jarek Duda, arXiv 1311.2540).
