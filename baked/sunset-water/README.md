# The sunset with living water

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/sunset-still.webp"><img src="../../media/sunset.webp" width="60%" alt="The sun sets behind trees by a lake, a stone skips over the water, then the moon rises and its light glitters on the waves"></picture>

*From an emulator, at its real speed. [Longer film with music](../../media/sunset.mp4)*

`sunset.gbc` is one day and one night by a lake, made for any Game Boy Color and tested in emulators, in 1 MB. **Press A to skip a stone.** Real waves spread from every touch and bend the mirrored picture. Leaves that land on the water leave rings too. Up and down move the hour, B speeds up time while you hold it. Select switches the music off and on, Start is pause, and all four buttons together begin again. A [title](../../scenes/title/README.md) shows these buttons for four seconds, and any button skips it. Left alone, a day takes 90 seconds.

It was run in SameBoy, Gambatte 0.5.0 and mGBA 0.10.2, and on a simulation of the ModRetro Chromatic's own chip ([ChromatiX](https://github.com/enjoy-digital/chromatix) in Verilator), not on a real console yet. Writing it to a rewritable cartridge replaces the game on it, and may erase its save.

## How the water works

- The Game Boy Color can only scroll the whole picture up or down. But it reads that setting again for every 8 dots it draws, so while a line of the lake is drawn, the program changes it 20 or 21 times. Every sliver of 8 x 1 dots can show another line of the mirror.
- A small simulation says which one. It keeps about 650 heights and moves a quarter of the lake on in every picture, 60 pictures a second. A height becomes half the sum of its four neighbors, minus itself one step earlier, less a little friction. The slope bends the mirror. Very steep slivers flash or go dark.
- The slivers of every second line sit half a sliver to the left, like bricks. The colors change along the same edges, so the usual 8 x 8 squares can't be seen in the lake.
- The mirror's dots are chosen on a PC (`../lake.js`) so that they still look right when the waves have moved them, at all 16 hours that share them.
- The moon's sparkling path is painted into the mirror on the PC, with the facets Cox and Munk measured on the sea in 1954. The waves then break it up, live.

While the lake is drawn it needs the whole processor, that's a quarter of the time. The waves take another sixth, and 2,304 bytes of work memory. With the colors, the music and everything else, about 5 percent of the processor is left over here.

## How it's made

| Step | Command | What happens |
|---|---|---|
| 1 | `node bake-lake.js` | Paints the lake of 255 hours again. 20 seconds with 4 cores. Needs `../sunset/day.rgb` from `../sunset/capture.js` |
| 2 | `GBDK_HOME=/path/to/gbdk sh build.sh` | Writes the water's assembler code with `../water.js`, compiles `program/` with the title from `../../scenes/title/` and puts everything into `sunset.gbc` |

The results of step 1 are here already (`baked/`). You need [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0, Node.js 22 and Python 3.

## Known limits

- Where a leaf or the stone is in front of the water, the console draws those lines a little later, and a few dots beside it can be wrong. Emulators don't agree on which.
- mGBA draws some slivers two dots too early, so its lake looks a little different.
- The music uses all four voices. A splash borrows the drum's voice between two drums, so now and then a stone lands without a sound.

## Built on

- Halftoning by direct binary search: M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", Proc. SPIE 1666, 1992.
- Changing the vertical scroll in the middle of a line is known from [GBVideoPlayer](https://github.com/LIJI32/GBVideoPlayer) by LIJI32. No code was taken from it.
- The rule for the waves is the textbook wave equation in whole numbers.

## License

This scene is under the [GPL-3.0](../../LICENSE), and `program/music.s`, `splash.s` and `water.s` under the MIT license.
