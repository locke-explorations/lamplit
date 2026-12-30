# The lakeside walk, made for any Game Boy Color

The [lakeside with the live light](../lakeside-day/README.md), rebuilt so that it needs no added part: you walk along a lake through sunset, a pink sky with sun rays, blue
dusk, a moonlit night with fireflies, and sunrise. The sun shines past the trees, the big trunk throws its shadow, and leaves and grass light up as you pass. In emulators
it runs at 60 pictures a second, from an ordinary 4 MB cartridge file (MBC5).

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/lakeside-walk-still.webp"><img src="../../media/lakeside-walk.webp" alt="The same walk with the live light on the right and as an ordinary cartridge on the left"></picture>

*Filmed in the emulator, at twice the speed. Left: this cartridge. Right: the live light. [The whole day with music](../../media/lakeside-walk.mp4), 90 seconds.*

**Emulators only so far.** Writing it to a rewritable cartridge replaces the game on it and may erase its save.

| Button | What it does |
|---|---|
| Left, right | Walk that way |
| Up, down | Turn the hour back, forward |
| A | Stop, walk on |
| B | Time-lapse while held |
| Select | Music off, on |
| Start | Pause, go on |
| All four together: A, B, Select, Start | From the start |

A [title](../title/README.md) with these buttons comes first, for four seconds. Any button skips it. After three seconds without a button the day goes on by itself. A day and
night take 90 seconds.

## Next to the live light

Both show the same walk at the same moment. Over a whole day the average color is off by about 8 of 255. You can still tell them apart:

- The live light is smooth. Here the sky near the sun and the moon has small dots and, in places, squares of 8 dots.
- When the big trunk passes the sun, the light changes sides in one step. The live light fades over about 10 pictures.
- The firefly light on the grass is made of small squares.
- The live light works for things nobody planned. Here every place and every hour was worked out beforehand.
- The moon's path on the lake is only in this one.

## How it works

The picture has three layers, and each gets its light in its own way.

**The far shore** (lines 24 to 111) is stored lit. There are 64 places along it, 4 dots apart, for each of 13 parts of the day. While you look at one place, the next one is
copied into the other half of video memory, a few columns in every refresh, and then the two change places at once. Within a part of the day only the colors change, and
there is a set of colors for every one of the 256 hours. The picture's colors are changed 23 times on the way down, up to 16 at a time.

**Leaves and ground** (lines 0 to 23 and 112 to 143) are plain tiles. Their palettes hold 8 steps of light, from shadow to full sun. The program picks the step for every
cell while you walk, so the light stays under the sun and the ground moves through it. A table says how free the sun is of the far trees at every place.

**The big trunk** throws a real shadow. When it passes the sun, the light has to change from one side of it to the other. The picture with the light on the other side is made
ready in the hidden half of video memory and shown in one step, while the trunk covers the sun.

**Where the light comes from.** A PC runs the live light's own program ([`light.c`](light/light.c)) for all 256 hours and 64 places, with the trunk's shadow besides. Then
`fit.cpp` looks for the tiles and colors that come closest, in turns: dots under a soft blur, then colors under the same blur. It also keeps the dots calm from one place to
the next, because dots that jump while you walk are what the eye sees first.

## What it costs

| Resource | Use |
|---|---|
| Cartridge | 4 MB. The lit far shore takes 208 of the 256 banks |
| Video memory | All of it: two far shores, leaves, ground, sprites |
| Processor | Nearly all of it while you walk at night. A game would have to give up something |

So this is a way to make a scene, not a background for a busy game. For a still scene with lamps you can switch, [the baked light](../../baked/README.md) is far cheaper.

## Build

    GBDK_HOME=/path/to/gbdk sh build.sh

You need [GBDK](https://github.com/gbdk-2020/gbdk-2020) 4.5.0 (the Linux package) and python3 with numpy and Pillow. It takes ten seconds and tells you if the result is the
same, byte for byte, as the cartridge that was tested.

`sh build.sh light` works out the light of leaves, grass and trunk again, in a minute. `sh build.sh all` works out all of the light again, in about six minutes on 4 cores,
and needs 1.1 GB of disk. After either of them the cartridge looks the same but isn't the same byte for byte.

| Source | Purpose |
|---|---|
| `cart/` | The program: `main.c`, the fast parts `walk.s` and `fast.s`, the music `music.s`. The title comes from [`../title`](../title/README.md) |
| `build.py` | Puts pictures, colors, tables and program into the cartridge |
| `data/` | The finished light: 13 parts of the day for the far shore (`far-*.npz`), leaves, grass, trunk and sprites (`near.npz`), the sky under the leaves (`sky.npz`), how free the sun is of the far trees (`opened.npz`) |
| `light/` | How that light is worked out: `scene.py` (any hour, any place, in the live light), `far.py`, `groups.py` and `fit.cpp` (far shore), `near.py`, `sky_light.py`, `sky_row.py` and `opened.py` (the rest), `glitter.py` (the moon's path) |
| `src/` | Trees, trunk, sprites and the day's colors, the same files as in [`lakeside-day`](../lakeside-day/README.md) |

## What was tested

`lakeside-walk.gbc`, SHA-256 starts with `279ee881`. Every refresh was compared, dot by dot.

| Comparison | Observed result |
|---|---|
| Gambatte against SameBoy | A whole day, 5,579 refreshes: 0 different dots. Four runs with buttons held, 12,516 refreshes: 0 |
| mGBA against SameBoy | The same runs: 1 dot different over the day, never more than 2 with buttons held |
| The Chromatic's own chip, **simulated**, without the light part, against SameBoy | 1,802 pictures from the pink sky to the deep night, about 50 of them counted twice: all the same. The morning and the buttons weren't run there |
| Place, hour and trunk against the live light's walk | The same in every one of 5,700 refreshes |
| Late pictures (SameBoy) | None after the start, over a day and five runs with buttons held |

Emulators that don't change colors in the middle of a picture can't show it.

**Not checked:** a real console, and the sound by ear.

## Where it comes from

Art, program and music were made from scratch for this project with Claude. Nothing is borrowed from another game, tune or engine. The cartridge contains parts of GBDK's library.

- The light: holographic radiance cascades, by Rouli Freeman, Alexander Sannikov and Adrian Margel, 2025 ([arXiv 2505.02041](https://arxiv.org/abs/2505.02041)).
- Placing dots by direct search under a blur: M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", 1992.
- The moon's path: Charles Cox and Walter Munk, 1954 ([doi 10.1364/JOSA.44.000838](https://doi.org/10.1364/JOSA.44.000838)).
- Changing colors while the picture is drawn is an old Game Boy Color technique, known as hi-color. [Who came before](../../EARLIER-WORK.md).

License: GPL-3.0-only. The music (`cart/music.s`) is under the MIT license.
