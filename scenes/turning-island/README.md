# The Turning Island

A small island for an ordinary Game Boy Color. It turns, and one year passes in one day: golden afternoon, pink sunset, a moonlit night with snow, blossom at sunrise, blue summer. No console update, no light chip, no save memory. 4 MB cartridge (MBC5).

`turning-island.gbc`, SHA-256 starts with `a5a32653`. A [title](../title/README.md) with the buttons comes first, for four seconds. Any button skips it, and then the island comes up out of the dark.

| Button | What it does |
|---|---|
| Left, right | turn the island, and the year with it |
| Up, down | whirl once around, half a year on or back |
| A | stop and go |
| B | faster |
| Select | music on or off, the waves stay |
| Start | pause, go on |
| All four together: A, B, Select, Start | from the start |

## How it works

1. **A stack of slices.** `model.cpp` carves the island out of 112 slices of 192 x 192 little cubes, for any moment of the year: leaves, flowers, snow and all. Nothing is drawn by hand and no outside art is used.
2. **The light is worked out on a PC.** `lit.cpp` looks at the stack from 230 sides and lights it: sun and moon with shadows through the stack, light from the sky, light through the leaves, lit windows and a lantern, clouds, rays, and a lake that mirrors it all. Two turns make one year, 460 pictures.
3. **The colors are fitted to the console.** A Game Boy Color shows 32 background colors at a time. Here 16 of them are replaced on every second line, so one picture can use far more. `fit_colors.cpp` chooses the colors, `fit_pixels.cpp` then places every dot by direct search under a soft blur, and keeps the dots calm from one picture to the next where nothing moves.
4. **The cartridge plays them.** On every odd line an interrupt waits for the end of the line and writes 16 colors straight from the cartridge. In the gap after every even line, 16 bytes of the next picture are copied, and the rest between two refreshes. A picture is 396 blocks of 16 bytes and takes 3 refreshes, so the island can turn with 20 new pictures a second. By itself it turns with 15.

Petals, leaves, snow, smoke, fireflies and geese are sprites, on top of the painted light. The open water in front ripples by shifting pairs of lines.

## What it costs

| Resource | Use |
|---|---|
| Cartridge | 8,672 bytes a picture, 460 pictures; code, music and tables 13 KB, the title 31 KB, the light coming up 28 KB. The 4 MB are nearly full |
| Video memory | all of it: two pictures and 48 sprite tiles |
| Processor | the color interrupt takes more than half of the time |
| Sprites | at most 5 were seen on one line. More would make the colors come too late |

So this is a way to make a scene, not a background for a busy game. Fewer pictures cost less: about 8.5 KB each.

## Build

`GBDK_HOME=/path/to/gbdk ./make.sh` needs g++, python3 with numpy, and GBDK-2020 (4.5.0 was used). About two minutes on four cores. A build from an empty folder gave the same file, byte for byte.

## Tested, never on a real console

In the emulators every refresh was compared, dot by dot, with the pictures the cartridge was made from. Left out of the comparison: the dots under sprites, and the rippling water in front. The title, the light coming up, the pause and the restart came later, so the first five rows are about the version before them (`5b04bf57`). The other rows are about this one.

| Emulator and input | Observed result |
|---|---|
| SameBoy 1.0.5 core, Game Boy Color | whole year, 1,850 refreshes: 0 wrong dots, all 460 pictures, 4 refreshes each |
| Gambatte (gambatte-core), Game Boy Color mode | whole year, 1,840 refreshes: 0 wrong dots |
| All buttons but Start, SameBoy core and Gambatte in Game Boy Advance mode | 1,270 and 1,260 refreshes: 0 wrong dots, 3 refreshes a picture while turning |
| The Game Boy design inside the ModRetro Chromatic (ChromatiX 81ce565), simulated with Verilator | 812 refreshes from four parts of the year, with turning, whirl and fast: 811 the same as in the SameBoy core, sprites included. In the other one the last two lines of the lake are one dot aside. For this the starting picture was changed, nothing else. Button presses are read up to 2 refreshes earlier or later there, so they were shifted to match |
| Room to spare (measured on the version before, same program) | the colors may come 6 machine cycles later (of 112) before the first dot goes wrong |
| This version against the one before, SameBoy | once the light is up, a whole year: the same pictures, except that in 3 of 1,000 refreshes two lines of the rippling water are one dot aside |
| This version, SameBoy against Gambatte and mGBA, a whole year from the moment it's switched on | Gambatte: 5,873 refreshes, 0 different dots. mGBA: 22 refreshes with one or two lines of the rippling water one dot aside |
| Random buttons, SameBoy, Gambatte and mGBA | only pictures the cartridge was made from. After all four buttons it ran like just switched on, picture for picture |
| An original gray Game Boy (PyBoy) | THIS GAME CAN ONLY BE PLAYED ON GAME BOY COLOR |

**It has not run on a real console yet**, and nobody has listened to the music critically.

`test/` holds the scripts: `run.js` (SameBoy core, `LIGHTCORE=/path/to/lightcore.js`), `gambatte_run.cpp`, `check.py`, and `chip_top.v` with `chip_tb.cpp` for the simulated chip. Those two build the way `chip/sim/run.sh` in this project does.

## Credits

- Code, island, light and music were made for this project with Claude.
- Placing dots by direct search: M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", 1992.
- Walking a ray through cubes: J. Amanatides and A. Woo, "A Fast Voxel Traversal Algorithm for Ray Tracing", 1987.
- Replacing colors while the picture is drawn is an old Game Boy Color technique, used by several games and demos. Stacking slices into a turning object is an old one too, known as sprite stacking, and so is showing a world drawn beforehand from many sides.
- Built with GBDK-2020. Parts of its library are in the cartridge file.
