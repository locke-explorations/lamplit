# Glow scenes for any Game Boy Color?

The maker targets ordinary Game Boy Color hardware. We have tested its cartridges in emulators and simulation. We still need results from a Nintendo Game Boy Color.

Hang lamps in a drawing and let the player switch, dim and mix them. A computer works out the light ahead of time. The cartridge displays it with ordinary tiles and colors.

It builds on **hi-color**, a trick Game Boy developers have used since about 1999. The picture stands still: this is for title screens, rooms and story scenes, not for
scrolling maps.

![The example scene: what was wanted on top, what the console shows below](lanterns/out/preview.png)

## Make a cartridge, nothing to install

1. [Open the scene maker](https://locke-explorations.github.io/lamplit/maker.html) in a browser. It's one page, `maker.html` in this project, and a downloaded copy works offline on a computer.
2. Press **Make the cartridge** to try the example. When the build finishes, the scene starts playing. With reduced motion on, you get a still picture under **On the console**. Choose **Play it** to start the scene. On narrow screens, use **Go to preview** to see the result and **Go to save options** to return.
3. To make your own scene, choose **Open a picture**. Tap to hang up to four lamps and drag them into place. Set the darkness and mark what stops the light. Choose **Tap the water** and tap a pond to add waves. After an edit, press **Make the cartridge** again.
4. **Play it** runs the cartridge in the page. **Save the cartridge** gives you a `.gbc` file for an emulator or a rewritable cartridge.
   Writing it to a cartridge replaces the game on it and may erase its save.

**Draw with a keyboard.** Press Enter on **Draw a wall**. Use the arrow keys to move the square. Press Enter to lower the brush, draw with the arrows and press Enter again to lift it. With **Tap the water**, press Enter once on the pond. Escape returns to the tool and keeps the edit. Use **Undo** to take it back.

In the cartridge: left and right walk, A lights or puts out the nearest lamp, B all of them. In a scene without a walker, hold left or right to get to another lamp.

## The same from the command line

You need [Node.js](https://nodejs.org) (tested with version 22) and nothing else.

```
node make.js lanterns/scene.json lanterns/out
```

It writes `scene.gbc`, a preview picture, and the files for your own game. A scene is a drawing of 160x144 dots and a short list:

```json
{
  "name": "LANTERNS",
  "art": "art.png",
  "walls": "walls.png",
  "ambient": "#50506c",
  "haze": 0.05,
  "ground": 128,
  "levels": [0, 0.3, 0.82, 1],
  "lamps": [
    { "name": "amber", "color": "#ffa440", "power": 0.75, "spots": [{ "x": 60, "y": 32, "r": 3 }] }
  ]
}
```

| Entry | What it is |
|---|---|
| `art` | Your drawing as a PNG. Draw it in even daylight colors, the light comes from the lamps. See-through parts of any PNG here lie on black |
| `walls` | A gray PNG: white stops light, black lets it through. You can leave it out |
| `ambient` | The night's own light: one color, or a list from top to bottom like `[{"y": 0, "color": "#605c90"}, {"y": 143, "color": "#50506c"}]` |
| `haze` | How much the air itself glows around a lamp, 0 to about 0.2 |
| `ground` | The line the walker walks on, 0 for no walker |
| `levels` | The brightness steps of every lamp, from 0 (out) to 1. Lamps fade through them |
| `lamps` | 1 to 4. `r` is the lamp's size in dots. Bigger lamps have softer shadows |

All levels of all lamps multiplied can't be more than 85: 3 lamps with 4 levels are 64 states, 4 lamps with 3 levels are 81.

Interactive scenes use the lamp controls. A positive `--time` requires a sequence of PNGs or a scene with curves. Omit it or use `--time 0` for manual control.

Check the terminal for spelling warnings. For example, `bake.evrey` has no effect. Use `bake.every` instead. The maker suggests likely corrections without changing the file. You can keep extra notes and Maker settings in the JSON.

### Water with real waves

![Three lanterns around a pond, mirrored in moving water](pond/pond.png)

Add this to a scene, and what you've drawn there becomes a lake that mirrors everything above it, lamps included:

```json
"lake": { "from": 80, "lines": 32, "wind": 1, "front": "front.png" }
```

| Entry | What it is |
|---|---|
| `from` | First line of the lake: a multiple of 8, from 48 on |
| `lines` | Its height: 16, 24 or 32 |
| `wind` | 0 is calm until something touches the water, 3 is the most wind. With wind, every lamp above the lake also lays a sparkling path on the water, wider the more it blows |
| `own` | 0 to 1, how much of the water's drawn color shows under the mirror. 0 for water you look across, about 0.5 for a pond you look down on. You can leave it out, then it's 0 |
| `front` | A gray PNG: white stands in front of the water and stays as you drew it, such as a post, an island or the banks of a round pond. Waves bounce off it. The water right beside it, up to 7 dots, is still. You can leave it out |

[`lake/`](lake/) is a whole example, and [`pond/`](pond/) one with banks and an island. In the cartridge, Down skips a stone. In the browser page, press **Tap the water** and tap the pond in your picture, or pull the slider for a lake from side to side. With your own lit pictures: `node make.js day1.png day2.png --lake 80,32`, and for a pond with banks `--lake 80,32,banks.png`, where `banks.png` is the `front` picture.

The waves are worked out on the console while you play, 60 times a second: a small simulation moves the height of the water at 20 places on each line, and its slope bends the mirror there.
For a lake, leave out `--half`, `--gbdk` and `--gbstudio`. Keep the ground clear of the lake. In mGBA a few dots of the waves come slightly early.

**Pictures you've lit yourself**, for example in Blender, work too. They need the same view, because they share their tiles:

```
node make.js day1.png day2.png day3.png out --time 12
```

`--time 12` shows each for 12 refreshes (60 are a second). Without it, A and B turn the pages. `--half` needs half the processor time and half the space, and looks a little rougher.

`--report-space` (alias `--table-space`) compares the raw `.tiles` and `.looks` data with alternative layouts after baking. The `saved` count shows how many bytes those layouts could save in the tables alone. It excludes player code, alignment and bank placement. The flag leaves the exported `.gbc` bytes and the player unchanged.

### Time-of-day curves and dappled sunlight

To animate sky gradients, lamps, and patterned sunlight with separate keys on one timeline in a `.gbc` file, add `"curves"` to `scene.json` (using [`light-curves`](light-curves/) and optionally [`sun-cast`](sun-cast/)). It accepts `2` to `85` frames and works with `--time N`, `--half`, `--gbdk`, `--gbstudio`, and `--report-space`.

For water, add `"lake": { "from": 80, "lines": 32 }` at the top level of the JSON scene. The `--lake` flag works only with PNG inputs.

A nonzero `sunCast.poseStep` advances the sunlight pattern each frame. Set `curves.frames` or supply a per-lamp `curve` so the maker can infer the frame count. For a fixed pattern, omit `poseStep` or set it to `0`.

```json
{
  "name": "SUNCURVE",
  "art": "art.png",
  "haze": 0.02,
  "curves": {
    "frames": 8,
    "ambient": [
      { "y": 0, "keys": [[0, "#78a8ea"], [3, "#ff8b54"], [7, "#191b43"]] },
      { "y": 72, "keys": [[0, "#ffe6ce"], [3, "#fd9472"], [7, "#4c4a87"]] },
      { "y": 143, "keys": [[0, "#b5c8c8"], [3, "#73587c"], [7, "#242443"]] }
    ],
    "lamps": [
      [[0, 1], [3, 0.7], [5, 0]],
      [[2, 0], [5, 1]]
    ]
  },
  "lamps": [
    {
      "name": "sun",
      "color": "#ffe5ac",
      "power": 0.4,
      "sunCast": {
        "pattern": ["...#....", "..###...", ".##.##..", "###.#..#", "..##.##.", "..#....."],
        "camera": { "height": 1.8, "focal": 96, "repeat": 3.4, "poses": 16 },
        "placement": { "left": -0.4, "span": 1.25, "depth": 1.4, "position": 0.65, "skew": 0.175, "rake": -0.044, "penumbra": 0.05 },
        "horizon": 72,
        "samples": 2,
        "pose": 0,
        "poseStep": 1
      }
    },
    { "name": "window", "color": "#ffb04a", "power": 0.85, "spots": [{ "x": 115, "y": 55, "r": 4 }] }
  ]
}
```

```sh
node make.js scene.json out --time 6 --report-space
```

Each sky stop and lamp has its own keys. They all use the same frame numbers. Here `"frames": 8` makes looks 0 through 7. The sun fades out by look 5 as the window reaches full brightness. Reducing `frames` to 4 keeps only looks 0 through 3.

`--time 6` holds each look for six refreshes. At the end this example jumps from night back to daylight. Leave out `--time` and use A and B to inspect every look. The sheet in `preview.png` shows only looks 0, 2, 5 and 7 here. Step to 3 to see the sunset key.

You can also put `"curve": [[0, 0], [4, 1]]` directly on individual lamps instead of `"curves.lamps"` (do not use both in the same file).

With curves, a lamp with `sunCast` can omit `spots`. In an interactive scene, the first spot tells the player where to switch that lamp. Add `"spots": [{"x": 80, "y": 60, "bulb": false}]` beside `"sunCast"` to place an invisible switch at x = 80. Choose the x position you want.

To limit sunlight to a path, add `"ground": "mask.png",` **inside `sunCast`**, just above `"horizon": 72`. Save a 160 × 144 black-and-white PNG beside `scene.json`. Paint the path white and everything else black. The mask uses the red channel as a switch. Zero blocks this sunlight and any nonzero value lets it through. The scene’s top-level `ground` sets the walker’s row in interactive scenes.

## Put it in your own game

You need [RGBDS](https://rgbds.gbdev.io) 1.0.1. [`own-game/game.asm`](own-game/game.asm) is a whole small game around a scene: A changes the light, Start opens a text box over it.

```
sh own-game/build.sh
```

Your game needs three things from this folder: [`player/glow.asm`](player/glow.asm), and the `.inc`, `.tiles` and `.looks` files the maker wrote. Then:

1. Screen off, double speed on. `GlowLoad` copies the tiles, once.
2. `GlowFrame` first thing in your VBlank handler, and `jp GlowLine` as your STAT interrupt.
3. `GlowLook` whenever the light should change. It only moves a pointer, so it's done from the next picture on.

With a lake your game also includes [`player/lake.asm`](player/lake.asm) and the `_water.asm` file the maker wrote. After `GlowLoad` comes `GlowLakeLoad`, then `GlowLakeStep` once for every
picture, and `GlowDropBig`, `GlowDropMid` or `GlowDropSmall` when something falls in. `game.asm` shows it between `IF DEF(GLOW_LAKE)` and `ENDC`, there B throws the stone.

The first lines of `glow.asm` list what your game has to promise while a scene is on the screen.

### In C, with GBDK

For [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0 there's [`gbdk/`](gbdk/): `glow.h`, `glow.s` and a small game around the same scene.

```
node make.js lanterns/scene.json gbdk/scene --gbdk
GBDK_HOME=/path/to/gbdk sh gbdk/build.sh
```

`--gbdk` also writes `scene.h` and assembler files that the linker spreads over the banks by itself. In your program it's four calls:

```c
glow_load(scene_tiles, BANK(scene_tiles)); // screen off, once
glow_look(&scene_look[0]);                 // whenever the light should change
glow_start(LCDCF_OBJON);                   // screen on
glow_stop();                               // when you leave the scene
```

In your own build, two things are easy to miss:

- **The banks.** Give `lcc` a cartridge type with banks and let it place them: `-Wm-yt0x19 -Wm-yoA -autobank -Wb-ext=.rel`, as in
  [`gbdk/build.sh`](gbdk/build.sh). If your game saves, use `-Wm-yt0x1B -Wm-ya1` in place of `-Wm-yt0x19`.
- **Other interrupts.** While a scene is on the screen, none of them may block the others for longer than about 60 machine cycles.
  Install a timer handler with `ISR_NESTED_VECTOR`, or play the music from your main loop. Don't use `add_LCD()` or `stdio.h`.
  [`glow.h`](gbdk/glow.h) lists everything your game has to promise.

### In GB Studio, without code

[`player/gbstudio/`](player/gbstudio/) is a plugin for [GB Studio](https://www.gbstudio.dev/) 4.3.3, with a small example game. **Plugin for GB Studio** in the maker, or `--gbstudio` with
`make.js`, gives you your scene as a background and a block for scripts that sets the lamps. Its [README](player/gbstudio/README.md) starts with the clicks.

### What it costs

| Resource | Best picture | `--half` | A lake, on top of the best picture |
|---|---|---|---|
| Cartridge, for the scene | 6,120 bytes | 6,120 bytes | 1 KB more in bank 0 and 5 to 8 KB in switchable banks |
| Cartridge, for each state of light | 2,336 bytes | 1,184 bytes | nothing more |
| The example with 64 states | 152 KB | 80 KB | |
| Processor time left for your game while it's on the screen (double speed) | about a third | about two thirds | 24%, 20% or 15% with 16, 24 or 32 lines of water |
| High memory | 12 bytes | the same | 2 bytes more |
| Work memory | none | none | 1,282, 1,794 or 2,306 bytes. All but 2 of them can go into a work memory bank |
| Video memory | 360 tiles and one map. 24 tiles, the second map and most of the second half stay free | the same | 16 tiles stay free |
| Palettes | all 8 for the background. All 8 for sprites stay yours | the same | the same |

While a lake is drawn, no other interrupt gets through for 4,332, 6,156 or 7,980 machine cycles, that's 2 to 4 of the 16.7 milliseconds of a picture. They come right after it. The top of [`player/lake.asm`](player/lake.asm) has the details.

### What it can't do

- **The view stands still.** A scene is one screen, it doesn't scroll.
- **Lamps stay where they are.** They can switch, dim and flicker. A lantern the player carries needs another trick.
- **At most 6 sprites side by side on one line,** or 9 that are lined up. From the next one on, a few background dots on that line get a wrong color. For this, write `DEF GLOW_CROWD EQU 1` before you include `glow.asm`. Without it the limit is 4.
  Lined up means that the left edge of each sprite is 5, 6 or 7 dots right of a multiple of 8, because the console draws those faster.
- **It fills the background.** A text box or menu can cover the lower lines, starting at line 56 or below.
- It needs a Game Boy Color, or a console that plays its games. It doesn't run on the first, gray Game Boy.

## The sunset

[`sunset/sunset.gbc`](sunset/) is a whole day and night by a lake in 1 MB: 255 steps of light, moving water, leaves, geese and its own music. Up and down move the hour, B speeds up time.
[How it's built](sunset/README.md). [`sunset-water/sunset.gbc`](sunset-water/) adds real waves to the same lake: A skips a stone, and falling leaves leave rings on the water ([details](sunset-water/README.md)).

## How it works

A Game Boy Color has 8 background palettes of 4 colors, and every square of 8x8 dots can use only one. Games around the year 2000 already went past that by changing palettes while the
picture is being drawn. This does it on every second line, 16 colors at a time.

The new part is on the PC. All states of light share **one** set of tiles, and the maker looks for the tiles that suit all of them together. So a lamp that goes on costs no copying:
the same tiles get other colors from the next picture on. It hides the squares by judging every dot through a soft blur, as an eye does from a little distance.

### Compared with png2hicolorgb

[png2hicolorgb](https://github.com/bbbbbr/png2hicolorgb) turns one picture into hi-color and has been part of GBDK-2020 for years. **If your picture never changes its light, it may suit you
as well or better.** We ran both on the lantern scene:

| Measurement | png2hicolorgb | Lamplit with 64 states of light |
|---|---|---|
| Difference from the wanted picture, dot by dot | 4.4 of 255 | 7.5 |
| The same seen from a little away (blurred by 1.5 dots) | 2.3 | 1.8 |
| Cartridge space for all 64 states | 695 KB | 152 KB |
| To switch a lamp | copy about 6.5 KB | read other colors, nothing to copy |

That's one scene, and the blur only stands in for an eye. [EARLIER-WORK.md](EARLIER-WORK.md) says whose tricks all of this stands on.

## Offline helpers

For the optional Node tools in your checkout, run `node baked/test_helpers.js`
from the top of the repository. It prints the directories it finds and tests
only those tools. The same checks run as part of `node baked/test_cli.js`.
A missing test inside an installed tool fails the check. The browser tests
still run separately.

Each helper has a short example in its own README. These are independent
host tools. A checkout can contain a subset while the changes are reviewed.

| Directory under `baked/` | Use it to |
| --- | --- |
| `sun-cast` | Cast a patterned shadow across a path |
| `registration` | Find a one-frame scroll slip or a color jump during a pan |
| `sprite-padding` | Test whether shifting transparent rows can recover a missing pixel |
| `ink-joins` | Keep a painted shape together across tiles and animation poses |
| `light-curves` | Time a sunset, warm windows and reflections independently |
| `borrowed-glints` | Check whether an existing animated tile can light another surface |
| `table-space` | Compare exact storage costs before changing a player |
| `sprite-stitch` | Fit an accent onto a spare color and free a sprite slot |

The tools leave the stock file formats, playback and timing unchanged.
Check any new art or data with the target game before using it on hardware.

## Tested

| What | How |
|---|---|
| The example scene, a scene made in the page, 24 pictures in a row | Every picture in SameBoy, Gambatte 0.5.0 and mGBA 0.10.2 is what the maker promised, dot by dot. Only the walker covers some |
| The sunset | The same three. Outside the moving lake only sprites differ |
| The lake example, lakes of every size at 5 other heights, and ponds of four shapes | SameBoy as five kinds of console, 7,100 pictures: every dot is right, except a few beside a sprite in the water. Gambatte and a simulation of the ModRetro Chromatic's chip: the same. mGBA: about 5% of the lake's dots differ, because it scrolls a moment early. Never on a real console |
| The page | Earlier Linux checks used Chromium at desktop and phone sizes, WebKit and Firefox 162; keyboard and reduced-motion trials used Chromium on Linux. Physical phones, Safari and Windows remain untested (see [TESTED.md](../TESTED.md)) |
| The GBDK game | Gambatte and mGBA, 670 pictures each, every dot right, also with a timer interrupt for music and in the half version |
| The GB Studio plugin | Built with GB Studio 4.3.3, then SameBoy, Gambatte, mGBA and binjgb: random buttons for 24,000 refreshes in each, every picture of the glowing scenes is right in lines 0 to 87, except the one in which a scene ends. Details in [its README](player/gbstudio/README.md) |
| **A real console** | The plain sunset ran from a rewritable cartridge on one unmodified ModRetro Chromatic, 24 December 2026. It was an earlier build, before a change of three instructions for web players. Flicker, exact colors and sound weren't checked. Nothing else here yet, and nothing on a Game Boy Color made by Nintendo |

Repeat the first line with `node check.js lanterns/out`. It uses the emulator from the same download, the folder `emulator/` beside this one.
`node page/test.js` clicks through `../maker.html` in a browser: every step and its Undo, a cartridge, saving and opening again. It needs [Playwright](https://playwright.dev/).

## License

MIT, see [LICENSE](LICENSE). It covers the maker, the player code and the example art, so you can use them in any game, also one you sell. Your own pictures stay yours.

The two sunsets, [`sunset/`](sunset/) and [`sunset-water/`](sunset-water/), are finished scenes under the [GPL-3.0](../LICENSE): you can change and share them, with their source. Their music, splash and wave code is MIT, and so are `sunset/lakeside/light.c` and `light.h`.
What comes from others is in [CREDITS.md](CREDITS.md).
