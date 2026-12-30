# Light kit

Give your Game Boy Color game live light. You say which colors shine and which block light. The light part, in our
emulator or in a changed chip, does the rest: the light spreads, mixes and casts soft shadows, for one lamp or a hundred. It costs your game
about 300 bytes of ROM, no working memory and next to no processor time. On an ordinary Game Boy Color, the game
is designed to keep its usual appearance. We have no test result on Nintendo hardware.

**You can't play your own lit game on a console yet.** That needs a changed chip, and the chip file for it isn't public. You see it in the editor and in the player.

You don't need a special console to start. [The light editor](https://locke-explorations.github.io/lamplit/kit/editor.html), `editor.html` in this folder, has the light part inside and shows what it would draw.
On a real console, the light part is a change to the chip of the ModRetro Chromatic. It has run on
one real Chromatic, with a small game built into the chip, and on a real cartridge [with this kit's garden and with a full homebrew game](../TESTED.md#has-it-run-from-a-real-cartridge), once each.
The chip file for cartridges isn't public. So for now you see your own game lit in the editor and in the player, not on a console.

| In this folder | What it does |
|---|---|
| `editor.html` | [open it in your browser](https://locke-explorations.github.io/lamplit/kit/editor.html): play your game, click a lamp, save the light. Works offline |
| `lamplit.js` | the [command-line tool](#command-line-tool-lamplitjs): start a project, check a game, convert light tables, make pictures and pack a game with its light into one file |
| `presets/` | six [ready-made light tables](presets/README.md) to start from: torches, a moonlit garden, fireworks, a neon street, a sunset and candles |
| `gbdk/` | `light.c` and `light.h`, for games in C with GBDK. Tested with 4.4.0 and 4.5.0. `effects.c` makes [lights that move](#lights-that-move) |
| `rgbds/` | `light.asm` and `light.inc`, for games in assembly with RGBDS. Tested with 1.0.1 and 1.0.4. `effects.asm` makes [lights that move](#lights-that-move). Optional [binary tables](TABLE.md#using-a-binary-table-in-rgbds) use `light_table.inc` |
| `scenes/` | [five small scenes](scenes/README.md) with moving light to take apart and build on: a campfire, fireflies, fireworks, a lantern street and a sunset |
| `example/` | a small garden, written for both: run `make GBDK_HOME=/path/to/gbdk` in `example/gbdk/`, or `make RGBDS=/path/to/rgbds/` in `example/rgbds/` |
| `test_*.js` and `editor/` | our tests, and the source of `editor.html`. You don't need them, and the developer kit leaves them out |

Your game has to be marked as a Game Boy Color game: `-Wm-yC` for GBDK's `lcc`, `-C` for `rgbfix`.

## Three ways to start

- **You have a game:** [light it in the editor](#your-first-lamp). Nothing to install.
- **You want something to build on:** start from [a glowing scene](scenes/README.md). You need Node, make, and GBDK or RGBDS.

  ```sh
  node kit/lamplit.js doctor
  node kit/lamplit.js init ../my-game --scene campfire
  cd ../my-game
  make dev
  ```

  The scenes come in C. For assembly, add `--kit rgbds` to `init`.

  `make dev` prints an address that only your computer can reach. Open it, and you see the light editor with your game in it. Save a source file, and it builds the game and shows the new one.
- **You want to see how it's done:** read [the garden](example/). The lines marked `>>> LIGHT` are everything the light needs.

## Your first lamp

1. **Open [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html) and drop your game's `.gbc` file on it.** The game stays on your computer. Walk to a scene with a lamp in it.
   With reduced motion turned on, choose **Play on** to start. If you start with the keyboard, press **Escape** on that button to send keys to the game.
2. **Choose "Light it for me".** It guesses the lamps, the walls and the text in this picture, and says what it marked. It is only a guess
   from colors and shapes: it can miss walls and text, or take a bright monster or potion for a lamp. **Undo** takes it back.
3. **Click what it got wrong.** Choose **Freeze the picture**, then click a lamp and choose "Gives light", or a wall and choose "Blocks light", so that it casts a shadow.
   If other things are outlined too, they share its color: choose "Only this object". A text box or status bar should be "Always plain". It keeps its own colors, day and night.
   If the outline includes other objects, drag a box around the text and choose **Only this area** when available.
   With the keyboard, choose **Select area** while the picture is frozen. Move with the arrow keys. Hold Shift to move eight pixels at a time. Press Enter at each corner. Escape cancels the box. Use the arrow keys to choose a scope when one is offered.
4. **Should it move?** Under a lamp's brightness, choose Fire, Candle, Pulse, Firefly or Flash.
   **More lamps further on?** Choose **Play on**. If you used the keyboard, press **Escape** before walking. Freeze again and mark the other lamps. One table holds the whole scene.
5. **Choose GBDK or RGBDS, then "Download everything for my game".** The `.zip` has your light table, the code it needs and `START-HERE.txt` with the steps for your game. Your game isn't in it.
6. **Unpack it, and copy the files inside next to your source files.** They are in a folder with your light's name. If they stay in there,
   the build can't find `light.h` or `light.inc`.
7. **Add the lines the editor shows you.** It has one box for each place: the top of your file, after your map is drawn, and the command for step 8.
   A light that moves adds a box with lines for every picture. The first two look like this.

   GBDK, in `main.c`:

   ```c
   #include <gb/gb.h>
   #include <gb/cgb.h>
   #include "light.h"
   #include "my_light.h"

   void main(void) {
       // ... your own code loads the tiles and palettes and draws the map ...

       VBK_REG = VBK_ATTRIBUTES; // these three lines only for "Only this object" or "Only this area"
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

       ld   a, 1          ; these lines only for "Only this object" or "Only this area"
       ldh  [$FF4F], a
       ld   hl, $98C9
       set  4, [hl]
       xor  a
       ldh  [$FF4F], a

       ld   hl, my_light
       call LightSet
   ```

   Take the real lines from the editor, because they name the tiles in your game. If you chose "Only this object" or "Only this area" and
   leave out its lines, the lamp stays dark.

   **Does your game draw those tiles again,** while it scrolls or when something changes? Then these lines alone don't last, because writing
   the attributes again takes the bit away. Add `| LIGHT_SECOND` wherever your game writes the attributes of those tiles.

   **When you leave the scene,** turn the light off, or its marks light the next screen's colors too: `light_control(LIGHT_OFF_TWO);` in C,
   or `ld a, LIGHT_OFF_TWO` and `call LightControl` in assembly. `light_set` or `LightSet` turns it on again.
8. **Add `light.c` or `light.asm` to your build.** If a light moves, add `effects.c` or `effects.asm` too. The editor's last box
   has the command for your light. In a Makefile, also list `my_light` as something your game depends on,
   so that a new light table gets built in. The indented lines start with a tab. Write out where `lcc` is, even if it is on your PATH:
   by its name alone it can't find the rest of GBDK.

```make
game.gbc: main.c light.c light.h my_light.h
	/path/to/gbdk/bin/lcc -Wm-yC -o game.gbc main.c light.c
```

```make
game.gbc: main.asm light.asm light.inc my_light.inc
	rgbasm -o main.o main.asm
	rgbasm -o light.o light.asm
	rgblink -o game.gbc main.o light.o
	rgbfix -v -C -p 0xFF game.gbc
```

9. **Build, and open the new `.gbc` in the editor.** Under the picture it now says that your game brings its own light table.
   Press **Unlit** to see that nothing changed there.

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
- **Menus that open and close:** in a light table from the editor, every mark in the second set is plain until you change it. So draw the menu's tiles with
  `LIGHT_SECOND` in their attributes, and it stays readable without a mark of its own.
  The presets and `init --blank` don't have this: there, give the menu's colors `$0F` in the second set yourself.
- **Map tools usually write whole attribute bytes.** Set `LIGHT_SECOND` after they have run.
- **In a game that also runs on the first Game Boy,** bit 4 of a sprite picks its gray palette. Don't use that sprite's bit for light.

## While your game runs

| Task | GBDK | RGBDS |
|---|---|---|
| Is the light part there? | `light_found()` | `call LightFound`, nz if so |
| Hand over a [68-byte table](TABLE.md) with one set of marks | `light_set_one(table);` | `ld hl, table`, `call LightSetOne` |
| Change the mark of background palette 2, color 1 | `light_mark(LIGHT_BKG(2, 1), LIGHT_GLOW(8));` | `ld b, LIGHT_BG + 2*4 + 1`, `ld c, LIGHT_GLOW*8`, `call LightMark` |
| The same in the second set | `LIGHT_BKG(2, 1) + LIGHT_SECOND_MARKS` | `LIGHT_BG + LIGHT_SECOND_MARKS + 2*4 + 1` |
| Sprite palette 2, color 1 | `LIGHT_SPRITE(2, 1)` | `LIGHT_OBJ + 2*4 + 1` |
| Light everywhere: red, green, blue | `light_ambient(9, 12, 26);` | `b`, `c`, `d`, then `call LightAmbient` |
| Stop all of it, so the picture looks as on an ordinary console, and start again | `light_control(LIGHT_OFF_TWO);` `light_control(LIGHT_ON_TWO);` | `ld a, LIGHT_OFF_TWO` or `LIGHT_ON_TWO`, `call LightControl` |

- **On an ordinary console,** every one of these calls looks for the light part first and then does nothing, so you don't have to check.
- **A pause menu:** the editor's tables use both sets of marks, so stop and start them with `LIGHT_OFF_TWO` and `LIGHT_ON_TWO`. For a table with one set they are `LIGHT_OFF_ONE` and `LIGHT_ON_ONE`.
  `light_off()` and `light_on()` are still there from Lamplit 1.0. They switch the second set off and on too, so the first picture after `light_on()` can be missing its lamps.
- **Switch one lamp off and on:** click the lamp in the editor. Its last box has the lines, with the right palette and color.
  They take the brightness from your table, so there is only one place to change it.
- **Another room:** save a table for each, under its own name, and call `light_set` or `LightSet` when the room starts. If the picture stays on in between, call it right after VBlank starts, and it is done before the next picture.
- **Day to night:** draw your colors as they look by day. `255, 255, 255` is full day and `9, 12, 26` a moonlit night. Change it a little each picture to fade.
- **Night on ordinary consoles:** they show your day colors. If you want night there too, press "Save night colors" in the editor, under "Single files and other formats", and load those palettes when `light_found()` says no.
- **Best moment to change marks:** right after VBlank starts. It works at any time, but halfway down the screen it can show for one picture.

## Lights that move

One line gives a lamp its brightness for this moment. Call it once per picture, right after VBlank starts.

GBDK, with `effects.c` in your build:

```c
#include "effects.h"

light_mark(LIGHT_BKG(2, 1), light_wave(LIGHT_FIRE, clock, LIGHT_GLOW(11)));
```

RGBDS, with `effects.asm` in your build:

```asm
INCLUDE "effects.inc"

    ld   a, [wClock]
    ld   b, LIGHT_FIRE
    ld   c, LIGHT_GLOW*11
    call LightWave             ; c = its mark now
    ld   b, LIGHT_BG + 2*4 + 1
    call LightMark
```

| Wave | What it looks like |
|---|---|
| `LIGHT_FIRE` | a campfire or a torch: restless |
| `LIGHT_CANDLE` | steady, with a small dip now and then |
| `LIGHT_PULSE` | breathes slowly |
| `LIGHT_FIREFLY` | glows twice, and is dark in between |
| `LIGHT_FLASH` | a burst that dies away, for fireworks |

- `clock` is a byte of your own that goes up by one every picture. A wave takes 256 pictures, a little over 4 seconds, and starts again.
- Two lamps with the same clock move together. Add a different number for each, such as `clock + 90`, and they don't.
- What a mark blocks stays the same. The waves and their code take about 400 bytes of ROM in assembly, 450 in C, and no working memory.
- For one firework burst, start a clock at 0 when it goes off and stop at 124. It is dark by then.
- **Keep big flashes to three a second or fewer.** Faster ones can cause seizures in people with photosensitive epilepsy. Stop a burst from starting when the one before is still fresh, and don't let quick presses switch a large light on and off faster than that.

[The five scenes](scenes/README.md) use all of them.

## An evening that passes

The light can move from day through a sunset to night while your game runs. In the editor, choose a kind under **Evening**, then your
toolkit, and press **Save the evening**. The editor shows the lines for your game. The files are in `gbdk/` and `rgbds/`.
Draw your colors as they look by day.

| Kind | GBDK | RGBDS | Interrupt |
|---|---|---|---|
| **Seen from above:** one light for the whole screen | `evening.c` | `evening.asm` | none |
| **Sky above a horizon:** another light every 8 lines | `evening_sky.c` in place of `evening.c`, in bank 0 | `evening.asm`, and the handler the editor shows | STAT |

An evening has 32 hours, from 0 (day) to 31 (night). Your game says which hour it is, and the light glides there.

With a sky:

- **The STAT interrupt belongs to the sky.** If your game already uses it, choose "Seen from above". In GBDK, a second handler only gives
  the warning "Multiple write of 3 bytes at 0x48".
- **Keep bit 1 of `$FFFF` set.** `EveningStart` sets it. If your game writes `$FFFF` after that, as the garden example does, add the bit there:
  otherwise the whole screen gets one flat color. In GBDK, include `LCD_IFLAG` when you call `set_interrupts()`.
- **Change marks, the table or the light everywhere only in VBlank,** or with interrupts off. In GBDK, that is right after `vsync()`.
- **Call `evening_frame()` or `EveningFrame` in every picture.** In a picture without it, the last band's light covers the whole screen.
- **It takes processor time.** We measured this in the emulator:

  | | Normal speed | Double speed |
  |---|---|---|
  | RGBDS | about 10% | about 8% |
  | GBDK | about 13% | about 9% |

The editor's preview and the emulator agree, except on the first line of each band of a sky. The light changes partway through that line.
There the largest difference we found was 17 of 255. Without the light part, the garden example looked the same in all 900 pictures we compared.

This has only been tested in an emulator, with RGBDS 1.0.4 and GBDK 4.5.0. It hasn't run on a console or from a cartridge.
To repeat the tests, run `RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_evening.js` in the repository.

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

A mark is glow * 16 + block. `$0F` is plain. The editor saves 132 bytes after editing.
An untouched imported table retains its length. The [short form](TABLE.md#using-a-binary-table-in-rgbds)
leaves out the first 64 bytes, which are implicitly zero.
`LightSet` and `light_set` take the 132 bytes, `LightSetOne` and `light_set_one` the 68.

## Command-line tool (`lamplit.js`)

`kit/lamplit.js` is a zero-dependency Node.js CLI (MIT-licensed) for working with live-light ROMs, light tables, PNG previews, `.lamplit` bundles, and starter projects. It uses `emulator/core/lightcore.js` and `baked/png.js` from this repository.

| Command | What it does |
|---|---|
| `node kit/lamplit.js inspect <game.gbc> [--frames N] [--json]` | Parses the cartridge header (warns if not CGB-compatible with `-C` / `-Wm-yC`, bad checksums, or size mismatch), scans for `$FF78`/`$FF79` register hints, and runs `N` frames (default 60) to report live lighting state |
| `node kit/lamplit.js table <file> [--to table\|short\|gbdk\|rgbds\|json] [--name my_light] [-o out]` | Reads 132-byte full or 68-byte short `.table`, JSON, GBDK `.h`, or RGBDS `.inc`; validates every mark and control byte; summarizes or converts between formats (short 68-byte export is allowed only when the second set is unused) |
| `node kit/lamplit.js table diff <a.table> <b.table> [--json]` | Lists every mark, ambient RGB, and control byte difference between two tables |
| `node kit/lamplit.js preview <game.gbc> [--table file.table] [--frames N] [--keys "from:to:KEY,..."] [--mode lit\|plain\|split] [--split X] -o out.png` | Shows the game at the requested frame, or a settled preview for an enabled external table. A disabled table leaves the underlying colors visible. Writes a 160×144 PNG (`lit`, `plain`, or side-by-side `split` with a divider line) |
| `node kit/lamplit.js bundle <game.gbc> [file.table] -o out.lamplit [--name my_game]` | Packs a `.gbc` ROM and optional normalized 132-byte `.table` into a versioned `.lamplit` v1 JSON bundle (`format: "lamplit-bundle"`, `version: 1`, `name`, `title`, `cgb`, `romSize`, `romSha256`, base64 `rom`, optional `tableSize`, `tableSha256`, base64 `table`) |
| `node kit/lamplit.js bundle verify <file.lamplit> [--json]` | Validates magic, version, safe name (no path traversal), base64, sizes, SHA-256 digests, CGB header match, and table bytes |
| `node kit/lamplit.js bundle unpack <file.lamplit> -o <dir>` | Safely verifies and extracts `<name>.gbc` and optional `<name>.table` with atomic writes |
| `node kit/lamplit.js init <dir> [--kit gbdk\|rgbds] [--scene name \| --blank] [--name my_game]` | Starts a project of its own from a glowing scene, with a `Makefile`, a `build.bat` and a README. It never writes over an existing folder. `init --list` shows the scenes. `--blank` gives one lamp and two walls |
| `node kit/lamplit.js dev [game.gbc \| folder] [--port N] [--open] [--no-make]` | Opens the light editor on your game, for this computer only. When you save a source file it builds the game and shows the new one, or what went wrong. **Save into my project** in the editor writes the light table and keeps the version before as `.bak` |
| `node kit/lamplit.js doctor` | Says whether Node, make, GBDK and RGBDS are here, and where to get what's missing |
| `node kit/lamplit.js --version` | Prints the version, for bug reports |

`build.bat` is for Windows without make. We haven't tried it, or `dev`, on Windows yet.

In the repository, `node kit/test_lamplit.js` and `node kit/test_dev.js` test all of this.

### Start with a scene from Maker

A baked `.gbc` already contains the colors for each lighting state. To change the lamps or animation, edit your source scene and bake it again. Keep the source files and artwork. A bundle contains the whole ROM and optionally a live-light table. It does not include the Maker project. Share it only if you can distribute the game and its assets under their licenses.

From the project root, replace `out/scene.gbc` with your exported file’s path. These commands keep the original ROM and add no external table.

```sh
node kit/lamplit.js bundle out/scene.gbc --name dusk -o dusk.lamplit
node kit/lamplit.js bundle verify dusk.lamplit --json
```

Expect `"valid": true` and `"hasTable": false`. Verification checks the file format and contents. Check playback separately. In a local `play.html` with bundle support, choose **Open a game** and select `dusk.lamplit` alone. If your player only accepts games, open the original `.gbc` instead. The two views in **Compare** can look identical because the game already draws its baked lighting.

The editor opens an unchanged game as it runs. Add a mood to preview live lighting over its baked colors. Choose **Unlit** to see the underlying picture.

### Move a game between the editor, player and CLI

1. Open `kit/editor.html`. Choose **Examples** or **Open your game** and select a finished Game Boy Color ROM.
2. Choose **Freeze the picture** if the game is running. Pick **Dusk**, select a lamp and choose **Gives light**. Select a wall and choose **Blocks light**. Try **Split**. **Undo** reverses an edit. **Pin moment** stores a local game state.
3. Name the scene `garden_dusk`. Under **Single files and other formats**, choose **Save .lamplit bundle** to include the whole game. **Save a .table file** exports lighting only. Share a bundle only if you can share the game.
4. In `play.html`, choose **Open a game** and select `garden_dusk.lamplit` by itself. Press **Play** if prompted. Choose **Compare**. Open the same file with **Open your game** in the editor to keep editing.
5. From the project root, run `node kit/lamplit.js bundle verify path/to/garden_dusk.lamplit --json`, replacing the example path with the downloaded file’s path. Use `bundle unpack` for a copy of the original ROM and any external table.

A bundle leaves the ROM unchanged. Undoing every edit returns to the lighting you opened. An external table imported with a bundle stays attached and can override the game’s live-light switches and fades. When a table is present, select **Keep the game’s own lighting and leave out my table** to export just the game without losing the open edits. **Only this area** and similar selections need the editor’s `LIGHT_SECOND` lines in your game source. Rebuild the game before bundling to keep those changes. Pinned moments and Undo stay in the editor. Save or copy the generated C or RGBDS table to clear the unsaved warning. The player’s unlit view runs a separate ordinary console. The editor and CLI use the colors before lighting on the same frame. For an enabled external table the editor and CLI show a settled still. The player carries light forward between frames, so moving lights and shadows can look different. With no external table or edits, the preview uses the frame the game displayed. The CLI PNG has a white divider in Split mode. Compare outside that column.

#### Files these tools can exchange

- Use a finished game from 32 KiB through 8 MiB with a valid header. Keep the entire bundle at or below 16 MiB. These limits describe the software format. Browser bundle support requires Web Crypto.
- The v1 fields in the command table are required except for the three table fields. Include all three or omit them together. Optional `meta` is a JSON object. Use canonical base64, byte lengths, and lowercase hexadecimal SHA-256 of the original bytes. The CGB flag must match the ROM.
- Use letters, digits, underscores, dots and hyphens in a bundle name. Start with a letter, digit or underscore. Avoid consecutive dots. The editor converts names into C and RGBDS identifiers separately.
- Higher bits of the control byte are reserved. The CLI expands short tables before packing them. Editing a mark or mood on a disabled imported table turns the light on. Activating the second set starts other palettes with their visible marks.
- A starter’s game sources travel with it. After moving the folder, set `LAMPLIT_CLI` to the checkout’s `kit/lamplit.js` for Make’s inspect, preview and bundle targets. Use `LCC` or `GBDK_HOME` for GBDK. The optional `RGBDS` directory prefix includes a trailing slash. Use a C identifier such as `garden_dusk` with `init --name`. The generated `README.md` lists the commands and output paths.
- New starters reserve `generated/preview.png` and `generated/<name>.lamplit` for `make preview` and `make bundle`. Each command replaces its output. Keep edited bundles and artwork outside `generated/`. The bundle includes the ROM with its embedded lighting. To include an external table, pass it to the CLI and choose a separate output path.
- `make clean` removes those two generated outputs, the project ROM and any starter RGBDS objects. Earlier Makefiles still use the project root for previews and bundles. Check their output paths before rebuilding or cleaning.
