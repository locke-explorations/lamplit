# Light kit

Give your Game Boy Color game real light. You say which colors shine and which block light. A console with the light
part does the rest: the light spreads, mixes and casts soft shadows, for one lamp or a hundred. It costs your game
about 300 bytes of ROM, no working memory and next to no processor time. On an ordinary Game Boy Color, the game
is designed to keep its usual appearance. We have no test result on Nintendo hardware.

You don't need a special console to start. [The light editor](https://locke-explorations.github.io/lamplit/kit/editor.html), `editor.html` in this folder, has the light part inside and shows what it would draw.
On a real console, the light part is a change to the chip of the ModRetro Chromatic. It has run on
one real Chromatic, with a small game built into the chip. It hasn't run there with a cartridge yet.

| In this folder | What it does |
|---|---|
| `editor.html` | [open it in your browser](https://locke-explorations.github.io/lamplit/kit/editor.html): play your game, click a lamp, save the light. Works offline |
| `gbdk/` | `light.c` and `light.h`, for games in C with GBDK. Tested with 4.4.0 and 4.5.0 |
| `rgbds/` | `light.asm` and `light.inc`, for games in assembly with RGBDS. Tested with 1.0.1. Optional [binary tables](TABLE.md#using-a-binary-table-in-rgbds) use `light_table.inc` |
| `example/` | a small garden, written for both: run `make GBDK_HOME=/path/to/gbdk` in `example/gbdk/`, or `make RGBDS=/path/to/rgbds/` in `example/rgbds/` |
| `editor/` | the source of `editor.html`. You don't need it |

Your game has to be marked as a Game Boy Color game: `-Wm-yC` for GBDK's `lcc`, `-C` for `rgbfix`.

## Your first lamp

1. **Open [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html), then open your game's `.gbc` file in it.** With reduced motion turned on, choose **Play on** to start. If you start with the keyboard, press **Escape** on that button to send keys to the game. Find a lamp and choose **Freeze the picture**.
   Everything is dark, because nothing shines yet.
2. **Click the lamp.** If other things are outlined too, they share its color: choose "Only this object". Then choose "Gives light".
3. **Click a wall and choose "Blocks light".** Now the walls cast shadows. The wall's other colors come along by themselves.
4. **Click your text box or status bar, if you have one, and choose "Always plain".** It keeps its own colors, day and night.
   If the outline includes other objects, drag a box around the text and choose **Only this area** when available.
   With the keyboard, choose **Select area** while the picture is frozen. Move with the arrow keys. Hold Shift to move eight pixels at a time. Press Enter at each corner. Escape cancels the box. Use the arrow keys to choose a scope when one is offered.
   **More lamps further on?** Choose **Play on**. If you used the keyboard, press **Escape** before walking. Freeze again and mark the other lamps. One table holds the whole scene.
5. **Choose GBDK or RGBDS.** With the default name, press **Save my_light.h** for GBDK or **Save my_light.inc** for RGBDS. Move the saved file next to your source files.
6. **Copy the code there too:** `light.c` and `light.h` for GBDK, `light.asm` and `light.inc` for RGBDS.
7. **Add the lines the editor shows you.** It has three boxes, one for each place they go. The first two look like this.

   GBDK, in `main.c`:

   ```c
   #include <gb/gb.h>
   #include <gb/cgb.h>
   #include "light.h"
   #include "my_light.h"

   void main(void) {
       // ... your own code loads the tiles and palettes and draws the map ...

       VBK_REG = VBK_ATTRIBUTES; // these three lines only if you chose "Only this object"
       fill_bkg_rect(9, 6, 2, 2, 1 | LIGHT_SECOND);
       VBK_REG = VBK_TILES;

       light_set(&my_light);

       // ... your game ...
   }
   ```

   RGBDS, in `main.asm`:

   ```
   INCLUDE "light.inc"
   INCLUDE "my_light.inc"

       ; ... your own code loads the tiles and palettes and draws the map, with the screen off ...

       ld   a, 1          ; these lines only if you chose "Only this object"
       ldh  [$FF4F], a
       ld   hl, $98C9
       set  4, [hl]
       xor  a
       ldh  [$FF4F], a

       ld   hl, my_light
       call LightSet
   ```

   Take the real lines from the editor, because they name the tiles in your game. If you chose "Only this object" and
   leave out its lines, the lamp stays dark.
8. **Add `light.c` or `light.asm` to your build.** In a Makefile, also list `my_light` as something your game depends on,
   so that a new light table gets built in:

   ```make
   game.gbc: main.c light.c light.h my_light.h
   	lcc -Wm-yC -o game.gbc main.c light.c
   ```

   ```make
   game.gbc: main.asm light.asm light.inc my_light.inc
   	rgbasm -o main.o main.asm
   	rgbasm -o light.o light.asm
   	rgblink -o game.gbc main.o light.o
   	rgbfix -v -C -p 0xFF game.gbc
   ```

9. **Build, and open the new `.gbc` in the editor.** Under the picture it now says that your game brings its own light table.
   Press "Without the light" to see that nothing changed there.

**To change the light later,** open your newest build in the editor, change it, and save the table over the old one
(a browser may call the new file `my_light (1)`, so give it the old name). Keep the lines you have already added to your
game. The editor then shows only the new ones.

## What the marks do

Each palette color has one mark. In a light table it is two digits: how much light it gives, then how much it blocks.

| Mark | In a table | GBDK | RGBDS | For |
|---|---|---|---|---|
| Gives light, 1 to 15 | `80` | `LIGHT_GLOW(8)` | `LIGHT_GLOW*8` | lamps, windows, fire, magic. Two steps up is twice as bright |
| Blocks light, 1 to 14 | `0A` | `LIGHT_BLOCK(10)` | `LIGHT_BLOCK*10` | leaves about 3, walls about 10 |
| Always plain | `0F` | `LIGHT_PLAIN` | `LIGHT_PLAIN` | text and menus: own color, day and night |
| Nothing | `00` | `0` | `0` | floors, grass, sky |

A color shines in its own color, so draw lamps in the color their light should have. Black can't shine.

## Two things that share a color

Tiles and sprites with bit 4 (`$10`, `LIGHT_SECOND`) set in their attribute byte use a second set of marks. The console
itself ignores that bit. "Only this" in the editor uses it, so a lamp can shine while a wall of the same color doesn't.

- **There is one second set for each palette.** If you split off two different things from one palette, they share their marks.
  Give one of them another palette.
- **If your game draws its map while it scrolls,** set the bit where you write the attributes: whenever you draw a lamp tile,
  write its attribute `| LIGHT_SECOND`. The editor lists the tile numbers.
- **Menus that open and close:** every mark in the second set is plain until you change it. So draw the menu's tiles with
  `LIGHT_SECOND` in their attributes, and it stays readable without a mark of its own.
- **Map tools usually write whole attribute bytes.** Set `LIGHT_SECOND` after they have run.
- **In a game that also runs on the first Game Boy,** bit 4 of a sprite picks its gray palette. Don't use that sprite's bit for light.

## While your game runs

| Task | GBDK | RGBDS |
|---|---|---|
| Is the light part there (format 1)? | `light_found()` | `call LightFound`, nz if so |
| Load a 68-byte one-set table (`$80`-`$C3`) | `light_set_one(table68);` | `ld hl, table68`, `call LightSetOne` |
| Change the mark of background palette 2, color 1 | `light_mark(LIGHT_BKG(2, 1), LIGHT_GLOW(8));` | `ld b, LIGHT_BG + 2*4 + 1`, `ld c, LIGHT_GLOW*8`, `call LightMark` |
| The same in the second set | `LIGHT_BKG(2, 1) + LIGHT_SECOND_MARKS` | `LIGHT_BG + LIGHT_SECOND_MARKS + 2*4 + 1` |
| Sprite palette 2, color 1 | `LIGHT_SPRITE(2, 1)` | `LIGHT_OBJ + 2*4 + 1` |
| Light everywhere: red, green, blue | `light_ambient(9, 12, 26);` | `b`, `c`, `d`, then `call LightAmbient` |
| Set control byte (`$C3`) directly | `light_control(LIGHT_OFF_TWO);` | `ld a, LIGHT_OFF_TWO`, `call LightControl` |
| Stop all of it (`$00`), and start two-set again (`$03`) | `light_off();` `light_on();` | `call LightOff`, `call LightOn` |

- **Ordinary consoles and newer formats:** `light_found()` / `LightFound` checks `$FF78 == $4C` and, only on a match, `$FF79 == $01`. Every kit call checks this first and makes zero writes to `$FF78` or `$FF79` otherwise.
- **Pause and resume without changing sets:** `light_off()` / `LightOff` writes `$00` (clearing bit 1) and `light_on()` / `LightOn` writes `$03` (`LIGHT_ON`). For a two-set scene, pause with `light_control(LIGHT_OFF_TWO)` (`$02`) and resume with `light_control(LIGHT_ON_TWO)` (`$03`) so bit 1 stays set across the transition. For a one-set scene, use `LIGHT_OFF_ONE` (`$00`) and `LIGHT_ON_ONE` (`$01`).
- **Switch one lamp off and on:** click the lamp in the editor. Its last box has the lines, with the right palette and color.
  They take the brightness from your table, so there is only one place to change it.
- **Another room:** save a table for each, under its own name, and call `light_set` or `LightSet` (or `light_set_one` / `LightSetOne` for 68-byte tables) when the room starts.
- **Day to night:** draw your colors as they look by day. `255, 255, 255` is full day and `9, 12, 26` a moonlit night. Change it a little each picture to fade.
- **Night on ordinary consoles:** they show your day colors. If you want night there too, press "Save night colors" in the editor, under "Other files", and load those palettes when `light_found()` says no.
- **Best moment to change marks:** right after VBlank starts. It works at any time, but halfway down the screen it can show for one picture.

## Good to know

- Light only comes from what is on the screen. A lamp that scrolls out of view takes its light along.
- Light follows the picture by about 3 pictures, a twentieth of a second. The editor leaves that out.
- Walls drawn as one thick block are dark inside. Mark them 5 or 6 instead of 10 to let light seep in.

## The table itself

`$FF78` is an address, `$FF79` writes a byte there and moves on by one. Reading `$FF78` gives `$4C` if the light part is there,
and `$FF79` gives the format, `$01`. Other consoles give `$FF`.

| Address | Bytes | Purpose |
|---|---|---|
| `$40`-`$7F` | 64 | second set of marks: background palettes 0-7, then sprite palettes 0-7, four colors each |
| `$80`-`$BF` | 64 | first set of marks, in the same order |
| `$C0`-`$C2` | 3 | light everywhere: red, green, blue |
| `$C3` | 1 | bit 0: light on. Bit 1: use the second set |

A mark is glow * 16 + block. `$0F` is plain. The editor saves these 132 bytes in a `.table` file.
The [short form](TABLE.md#using-a-binary-table-in-rgbds) leaves out the first 64 bytes.
Use the full 132-byte layout with `LightSet` and `light_set`.
