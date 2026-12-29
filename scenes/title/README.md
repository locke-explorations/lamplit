# The title

![The letters of LAMPLIT light up one after the other above a lake at dusk, then all of it goes dark](baked/walk.png)

*All 11 steps, each of them twice: on the left as the light part lights it, on the right as an ordinary cartridge shows it.*

The first four seconds of a cartridge. The letters of LAMPLIT light up one after the other, each with a soft note, and light the leaves and the lake around them. The buttons
stand below. Any button skips it. Then the scene comes up out of the dark instead of jumping in.

On an original gray Game Boy, which can't show these scenes, a plain screen says THIS GAME CAN ONLY BE PLAYED ON GAME BOY COLOR.
Nintendo asked for that message in every game made only for the Game Boy Color. Without it, those consoles show garbage or nothing.

## Use it in a cartridge

1. Put your title, your buttons and seven notes into `TITLES` in `title.py`. `python3 title.py draw` works out the pictures. It takes about five seconds a title and needs Node.js 22, numpy and Pillow.
2. Find room for 6,120 bytes of tiles in the bank of `title.c`, or in bank 1 if `title.c` stands in bank 0. The 11 sets of colors take 2,336 bytes each, 7 of them in one bank and 4 in another.
3. `python3 title.py at walk 1 0x6800 2 0x4000 255 0x5800 > title_at.h` tells the program where they are. The numbers are those of the lakeside walk.
4. Compile `title.c` and `title.s` with your game and call `title()` first of all in `main()`. If the tiles are in bank 1, choose bank 1 before.

It leaves a black screen that is switched **on**. Load your scene with `vmemcpy` and `set_vram_byte`, because a screen that is switched off is white. [`main.c` of the lakeside walk](../lakeside-walk/cart/main.c) shows how.

| Source | Purpose |
|---|---|
| `title.c`, `title.s` | The program, 1.3 KB. `title.s` has to stand in bank 0 |
| `title.py`, `letters.py` | Draw the letters and work out the pictures |
| `night.js`, `night/` | The dusk behind the letters, taken from the [lakeside with the live light](../lakeside-day/README.md). The letters are put into it as lamps, and the light part's own program lights the picture |
| `baked/` | The finished pictures |

[GPL-3.0](../../LICENSE).
