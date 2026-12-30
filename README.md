# Lamplit

**Glowing light for Game Boy Color games.** Sunsets, lanterns and fireflies that light up the scene around them.

[![Checks on pushes to main](https://github.com/locke-explorations/lamplit/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/locke-explorations/lamplit/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush)
[![License for your game: MIT](https://img.shields.io/badge/for_your_game-MIT-895602)](#license)
[![License for the chip and the scenes: GPL-3.0](https://img.shields.io/badge/chip_and_scenes-GPL--3.0-6a5acd)](#license)

**[▶ Play it in your browser](https://locke-explorations.github.io/lamplit/play.html#lakeside-night) · [Light up your game](https://locke-explorations.github.io/lamplit/kit/editor.html) · [Light your own picture](https://locke-explorations.github.io/lamplit/maker.html) · [Chromatic demo guide](chromatic/README.md)**

<p align="center">
<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="media/on-a-real-chromatic-still.webp">
<img src="media/on-a-real-chromatic.webp" width="840" alt="The same moment of the same game, three times. Large, on a see-through ModRetro Chromatic with purple buttons: moonlight, then a pink sun rises behind the trees by a lake. Beside it the plain game without the light, in flat colors, and the lit game in an emulator">
</picture>
</p>

One moment, three views. The film shows the built-in demo on one ModRetro Chromatic. Beside it, an emulator shows the same scene without and with live light. Nobody drew that glow. The chip works it out while you play.

[Try the same scene](https://locke-explorations.github.io/lamplit/play.html#lakeside-night). Choose **Play** if it appears. Outside full screen, press **Escape** after starting with the keyboard to send keys to the game. **Select** switches the glow off and on. Tap **Shift** alone for Select or hold **Backspace** for a longer press. Drag the divider or Tab to it and use the arrow keys.

[Watch the 30-second film with sound](media/on-a-real-chromatic.mp4). The phone camera made the colors look bluer. [How we loaded the demo](TESTED.md#has-it-run-on-a-real-chromatic)

## Pick your way in

**Just play.** Choose from twelve scenes. Seven are made as ordinary cartridges. Five use the live lighting engine in the emulator.<br>
**[▶ Play](https://locke-explorations.github.io/lamplit/play.html)** · [All scenes](scenes/README.md)

**Make a game with it.** There are two kinds of light. Both are free, also for games you sell.

| | Live light | Baked light |
|---|---|---|
| **What it does** | You say which colors glow and which block light. Everything can move: lamps, walls, shadows, the view, an evening that passes | Lamps switch, dim and flicker and water moves, but the lamps stay where they are |
| **Where it shows** | In the editor and the player here. A console needs a changed chip: for a ModRetro Chromatic there is [a demo with one game](chromatic/README.md), and nothing yet for your own games. On an ordinary console your game is made to look as usual | Made for any Game Boy Color. Not yet tried on a Nintendo one |
| **What you use** | C (GBDK) or assembly (RGBDS) | GB Studio, C, assembly, or no code at all |
| **What it costs your game** | A 132-byte table, about 300 bytes with its code, and almost no processor time for still lights. Moving lights add about 450 bytes, an evening sky 8 to 13% of the processor | 6 KB for a scene, 2.3 KB for each state of its lamps, and a third to two thirds of the processor while it shows |
| **Open** | **[The light editor](https://locke-explorations.github.io/lamplit/kit/editor.html)** | **[The scene maker](https://locke-explorations.github.io/lamplit/maker.html)** |
| **Download** | **[Developer kit 2.0](https://github.com/locke-explorations/lamplit/raw/0615712f5b3922f14a279b583afa42d9d551fc53/kit/download/lamplit-dev-kit-2.0.0.zip)** (0.7 MB): the editor, the code, five small games and a command-line tool | **[GB Studio starter kit](https://github.com/locke-explorations/lamplit/raw/5681efc331e9d80001a81dafc3a129b7c637f2b5/baked/player/gbstudio/lamplit-gb-studio-starter-1.1.0.zip)** (0.2 MB) |
| **Read** | [The kit guide, with your first lamp in nine steps](kit/README.md#your-first-lamp) | [Scene maker guide](baked/README.md) |

<p align="center">
<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="media/editor-still.webp">
<img src="media/editor.webp" width="840" alt="The light editor in a browser, with a campfire game in flat colors. One click on Light it for me turns it to night and the fire glows. The moon is clicked and lights the sky, the fire starts to flicker, and a line slides across the picture to compare it with the game before">
</picture>
</p>

A game without light, and the light editor in a browser: **Light it for me,** then a click on the moon and one on the fire.

**Five small games to build on,** with fires that flicker, fireworks, fireflies and a sun that sets. [Play them in your browser](https://locke-explorations.github.io/lamplit/index.html#examples), change their light, or [take the code](kit/scenes/README.md) in C or assembly. The art is yours to use too.

<p align="center">
<img src="kit/scenes/campfire/lit.png" width="19%" alt="A campfire lights a clearing, a tent and a camper">
<img src="kit/scenes/fireflies/lit.png" width="19%" alt="Fireflies glow in a meadow by a pond">
<img src="kit/scenes/fireworks/lit.png" width="19%" alt="Pink fireworks over a harbor town">
<img src="kit/scenes/lanterns/lit.png" width="19%" alt="Colored paper lanterns light a street of old houses">
<img src="kit/scenes/sunset/lit.png" width="19%" alt="The sun sets over the sea beside a lighthouse">
</p>

**Has the live light run on a real console?** On one so far. On 29 December 2026 games on a real cartridge showed it for the first time, on one Chromatic with an experimental chip file: the kit's small garden, then a full homebrew game. [What was seen](TESTED.md#has-it-run-from-a-real-cartridge). That file isn't public, and nobody else has tried it. **So you can't play your own lit game on a console yet.** The demo you can load yourself has [its own guide](chromatic/README.md).

## Start here

Playing, making a scene and lighting a game all work in your browser, with nothing to install.

> **Flashing light:** some scenes flash. Pressing A or Select quickly can make the picture flash more than three times a second, so don't do that if flashing light can harm you. Two of [the films](media/README.md) flash quickly too.

1. **Play.** [Open the player](https://locke-explorations.github.io/lamplit/play.html) and choose a scene. The player starts muted. With reduced motion turned on, press **Play** to start. We checked phone-size layouts in Chromium on Linux. We still need results from physical phones.
2. **Try an ordinary cartridge.** For games designed for Game Boy Color, try [the lakeside walk](scenes/lakeside-walk/lakeside-walk.gbc),
   [be the firefly](scenes/firefly/firefly.gbc) and [the turning island](scenes/turning-island/turning-island.gbc) (4 MB each), [sunset by the lake](baked/sunset-water/sunset.gbc) (1 MB) and [lanterns by a pond](baked/pond/pond.gbc) (256 KB).
   Writing one to a rewritable cartridge replaces its game and may erase its save. [Browse all scenes](scenes/README.md) or [get the cartridge collection](https://github.com/locke-explorations/lamplit/raw/0615712f5b3922f14a279b583afa42d9d551fc53/scenes/lamplit-cartridges.zip) (8 MB, [checksum](kit/download/SHA256SUMS.txt)).
3. **Make your own.** Open [the scene maker](https://locke-explorations.github.io/lamplit/maker.html), choose **Example: lanterns** or open a picture, hang lamps and press **Make the cartridge**.
   Leave moving water off for the [GB Studio plugin](baked/player/gbstudio/README.md) or GBDK C. For waves, choose **Tap the water**, tap the pond and build again. Use the cartridge or follow the [assembly guide](baked/README.md).
   New to this? The [GB Studio starter kit for 4.3.3](https://github.com/locke-explorations/lamplit/raw/5681efc331e9d80001a81dafc3a129b7c637f2b5/baked/player/gbstudio/lamplit-gb-studio-starter-1.1.0.zip) is a small finished game to take apart.
4. **Light a game you're writing.** Open it in [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html) and choose **Light it for me**. That is a first guess. Click a lamp or a wall to change it, then choose **Download everything for my game** and add the few lines it shows you. [The guide has your first lamp in nine steps](kit/README.md#your-first-lamp).
   No game yet? Start from one of the five above. In the unpacked developer kit, `node kit/lamplit.js init my-game --scene campfire` makes a project of its own, and `make dev` there shows every change as you save. [What you need](kit/README.md#three-ways-to-start)
5. **See the live light on a Chromatic.** [Read all five steps first](chromatic/README.md). The demo runs one built-in game with the cartridge slot empty. The film shows the demo after a direct load with openFPGALoader. The current Mac script has been tested with stand-ins only.

> [!WARNING]
> **Before step 5: switch the console off, then remove the cartridge.** With one in, its game and its save may be lost.
> To undo the demo, switch off, unplug the USB cable, wait a few seconds, switch on.

## Baked light, for any Game Boy Color?

We filmed these four examples in an emulator. They are designed for ordinary Game Boy Color cartridges. We still need test results on Nintendo hardware.

<p align="center">
<picture><source media="(prefers-reduced-motion: reduce)" srcset="media/turning-island-still.webp"><img src="media/turning-island.webp" width="49%" alt="A small island turns on the water while a year passes: autumn trees at sunset, snow and lit windows at night, blossom at sunrise, green summer"></picture>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="media/sunset-wind-still.webp"><img src="media/sunset-wind.webp" width="49%" alt="The sun sets behind trees by a lake. The leaves sway in the wind, a stone skips across the water, and the sky turns pink"></picture>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="media/pond-still.webp"><img src="media/pond.webp" width="49%" alt="Three lanterns, amber, blue and rose, hang around a round pond in autumn. Their light shimmers in the water, and a small walker switches them on and off"></picture>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="media/light-creature-still.webp"><img src="media/light-creature.webp" width="49%" alt="A round creature of light swims over a lake at dusk. The trees glow as it passes"></picture>
</p>

- **[The turning island](scenes/turning-island/README.md):** one year in one day. You turn it with the arrows. Three times as fast here.
- **[Sunset in the wind](scenes/sunset-wind/README.md):** the leaves move like a real apple branch, measured in a film. A skips a stone. A little faster here.
- **[Lanterns by a pond](baked/README.md):** made with the scene maker, from one drawing and three lanterns. A and B switch them.
- **[The creature of light](scenes/light-creature/README.md):** not an animation. The Game Boy works it out live. Press A to bite a piece out of it, and it grows back.

A computer works the light out beforehand, for every state of the lamps. The cartridge then shows it with **hi-color**, a trick that Game Boy developers have used since about 1999, by Icarus Productions, Jeff Frohwein and Glen Cook, kept alive by bbbbbr's
[png2hicolorgb](https://github.com/bbbbbr/png2hicolorgb). What we added: all states share one set of tiles, so changing the light means only reading other colors, about 70,000 palette entries a second, written between the lines of the picture.

**What it costs a game:** for a scene from the maker 6 KB, and 2.3 KB for each state of the light. While it's on the screen, a third of the processor is left, or two thirds in a lighter version. The view doesn't scroll, and at most 4 sprites fit side by side on a line, or 6 with a switch in assembly.

### How close does it get to the live light?

<p align="center">
<a href="media/lakeside-walk.mp4"><img src="media/lakeside-walk-still.webp" width="98%" alt="The same place on a walk along a lake, twice, under a pink sky. On the right the light is smooth. On the left it is almost the same, with small dots and squares in the sky"></a>
</p>

[The lakeside walk](scenes/lakeside-walk/README.md) scrolls through a day and a night on an ordinary cartridge. It was built by hand for this one place and fills 4 MB. [Watch both move](media/lakeside-walk.mp4) (90 seconds, in an emulator).

## Live light, in the chip

The sun shines through the leaves, a trunk throws a shadow that slides over the lake as you walk past, and every firefly lights the grass around it. A game only says which of its colors glow and which block light.
The game is designed to play without the glow on an ordinary Game Boy Color. We haven't tested it on Nintendo hardware yet.

[Play the scene from the top of this page](https://locke-explorations.github.io/lamplit/play.html#lakeside-night) and press Select to switch the light off and on.

```mermaid
flowchart LR
  subgraph live["LIVE: in the FPGA, while you play"]
    direction LR
    A["Picture unit (PPU):<br/>15-bit color and palette<br/>index of every pixel"] --> B["Light table:<br/>how much it glows,<br/>how much it blocks"] --> C["Holographic Radiance<br/>Cascades on an<br/>80×72 grid"] --> D["Every pixel times its light,<br/>18-bit color to the screen"]
  end
  subgraph baked["BAKED: computed ahead of time for ordinary Game Boy Color cartridges"]
    direction LR
    E["Your picture<br/>and its lamps"] --> F["Light for every<br/>state of the lamps"] --> G["Halftoning by<br/>direct binary search"] --> H["One set of tiles,<br/>one set of colors<br/>for each state"] --> I["New palettes between<br/>the lines (hi-color)"]
  end
```

<details>
<summary><b>The whole hardware interface: two registers</b></summary>

`$FF78` picks an address in the light table, `$FF79` writes a byte there and moves on. Both are unused on an ordinary Game Boy Color and read `$FF` there. That is also how a game finds out whether the light part is there.

```asm
    ldh a, [$FF78]
    cp $4C              ; is the light part there?
    jr nz, .ordinary    ; no: keep your normal night colors
    ld a, $80           ; one mark for each of the 64 colors, then ambient light, then the switch
    ldh [$FF78], a
    ld hl, LightTable
    ld b, 68
.next
    ld a, [hl+]
    ldh [$FF79], a
    dec b
    jr nz, .next
.ordinary
```

In C with GBDK it's one call from the kit, `light_set(&my_light);`. The light editor writes the table.
[SPEC.md](SPEC.md) has every detail, for emulator and FPGA authors.

</details>

### FPGA build and verification

| Measurement | Result | How we know |
|---|---|---|
| **Chip** | Gowin GW5A-25, in a ModRetro Chromatic | [Ran on one console](TESTED.md#has-it-run-on-a-real-chromatic) |
| **Lookup tables** | 76% | Finished layout, without USB |
| **Block memory** | 56 of 56 blocks | Finished layout |
| **Game Boy clock** | 17.75 MHz, needs 16.84 | Layout tool's estimate |
| **Light and memory clock** | 77.3 MHz, needs 67.3 | Layout tool's estimate |
| **Slowest light picture** | 29.83 ms observed, 33.49 ms allowed | Simulated with estimated memory delays |
| **Pictures with a wrong pixel** | 0 of 8,475 checks across overlapping runs | [RTL simulation](chip/sim/runs/README.md) against [the reference model](chip/engine/uc.h) |

It's an RTL core between the Game Boy's picture unit and the LCD, built with free tools only: yosys, nextpnr and Apicula. [The source and how to build it](chip/README.md), and [two faults that only the real console could show](chip/README.md#two-faults-only-the-console-could-show).
Its limits: the light has an 80×72 grid for the 160×144 screen, it doesn't bounce off things, and it's 50 to 67 ms behind the game.

## What was tested, and what wasn't

| Coverage | On a real console | In emulators or simulation |
|---|---|---|
| **Live light** | One Chromatic. With a game built into the chip, and with [two games on a real cartridge](TESTED.md#has-it-run-from-a-real-cartridge), once each: the kit's garden and a full homebrew game. The owner observed the glow, shadows and controls | Simulated chip output matched the reference model in the recorded checks. So did a game read through [a simulated cartridge slot](chip/sim/slot/README.md). [The emulator can differ when light changes during a frame](emulator/README.md#what-was-checked) |
| **Baked light** | One unmodified Chromatic with an earlier build of [the plain sunset](baked/sunset/README.md) on a rewritable cartridge | [Scene-by-scene emulator results and known differences](TESTED.md) |
| **Not tested** | A Game Boy Color made by Nintendo, a second Chromatic, the live light with a cartridge on anyone else's console, hours of play | |

[Read the test record](TESTED.md) for methods and limits. The Checks badge follows pushes to `main`. Each [open pull request](https://github.com/locke-explorations/lamplit/pulls) has its own checks. [Get help or report a problem](SUPPORT.md).

## Help wanted

The light has glowed on one real console. We'd love your help to make it something everyone can use. Beginners are welcome.

- **[Share an existing Game Boy Color result](https://github.com/locke-explorations/lamplit/issues/2).** Tell us which scene you tried and what you saw.
- **[Share existing Linux or Windows loading results](https://github.com/locke-explorations/lamplit/issues/3).** The shell script does not support Windows. We have no recorded console result on either platform.
- **[Help design an installer](https://github.com/locke-explorations/lamplit/issues/4)** for the Chromatic demo. The browser test checks detection only. Sharing a short result in public issue 4 is optional. Omit identifiers and raw reports.
- **[Light up a real game](https://github.com/locke-explorations/lamplit/issues/5),** with live light or on an ordinary cartridge.
- **[Read the chip design with an expert's eye](https://github.com/locke-explorations/lamplit/issues/6).** The [static review in issue 6](https://github.com/locke-explorations/lamplit/issues/6#issuecomment-8118333233) lists timing questions for independent review.
- **Correct us:** what's wrong, and [who did it before us](EARLIER-WORK.md).

[CONTRIBUTING.md](CONTRIBUTING.md) says where to start with each of these.

## Look inside

| If you want to | Go to |
|---|---|
| See every scene, with its source | [`scenes/`](scenes/README.md) |
| Bake light with your own script, or into your game | [`baked/`](baked/README.md). It can also make [the time of day and sunlight through leaves](baked/README.md#time-of-day-curves-and-dappled-sunlight) |
| Put a glowing scene in a GB Studio game | [`baked/player/gbstudio/`](baked/player/gbstudio/README.md) |
| Add the live light to a game | [`kit/`](kit/README.md). Its [command-line tool](kit/README.md#command-line-tool-lamplitjs) starts a project for you, there are [five scenes](kit/scenes/README.md) and [six light tables](kit/presets/README.md) to begin with, [lights can move](kit/README.md#lights-that-move) and [an evening](kit/README.md#an-evening-that-passes) can pass while the game runs |
| Add it to an emulator or another FPGA | [`SPEC.md`](SPEC.md), then [`emulator/`](emulator/README.md) |
| Read or build the chip part | [`chip/`](chip/README.md) |
| Use the music, or write some | [`music/`](music/README.md) |
| Watch films | [`media/`](media/README.md) |
| Know what may come next | [ROADMAP.md](ROADMAP.md) |

**Keeping an offline copy?** Replace a `maker.html` from 1.0 before opening scene files, because 1.1 made that safe. [The newest release](https://github.com/locke-explorations/lamplit/releases/latest) links to the ZIPs, and [here are their checksums](kit/download/SHA256SUMS.txt).

**Want all of it on your computer?** The two kits above are enough to make a game. For the whole project, choose **Code**, then **Download ZIP** (about 150 MB, mostly films), and unpack it.

`maker.html`, `kit/editor.html` and `play.html` work offline. Keep `play/` beside `play.html`. If a scene script fails to load from disk, the player tries the project website. The maker’s **Play the finished scenes** link also goes to the website. Open `play.html` directly to use the local player.

## Standing on

The live light uses [Holographic Radiance Cascades](https://arxiv.org/abs/2505.02041) by Rouli Freeman, Alexander Sannikov and Adrian Margel (2025). It builds long rays of light out of
short ones, so the cost depends on the size of the picture and not on how many lights are in it. The baked scenes place their dots with a method by
[Mostafa Analoui and Jan P. Allebach](https://doi.org/10.1117/12.135959) (1992). The moon's path on the water has the shape Charles Cox and Walter Munk
[measured on the sea](https://doi.org/10.1364/JOSA.44.000838) (1954).

[CREDITS.md](CREDITS.md) names everyone else this is built on: ModRetro, the MiSTer Game Boy core's authors, ChromatiX, SameBoy, GBDK, and more.

**Made with AI.** The design, the code, the art, the music and these pages were made with Anthropic's Claude Opus 5.6, directed by [@locke-explorations](https://github.com/locke-explorations).
OpenAI's GPT-6.3 Astra reviewed the code, the download and these pages, and its findings led to fixes. Some later additions were prepared with OpenAI's Codex and Google's Gemini, and Claude reviewed them before they went in. If you find something wrong, please open an issue.

## License

| Component | License | What it covers |
|---|---|---|
| **What goes into your game,** including games you sell | **MIT** | The [scene maker and its player](baked/LICENSE), the [light kit](kit/LICENSE), the [music](music/LICENSE), the [lighting code for emulators](emulator/LICENSE), and [the specification](SPEC.md) |
| **Our finished scenes, and the chip** | **GPL-3.0** | [`scenes/`](scenes/README.md), [`chip/`](chip/README.md), and three things inside the MIT folders: `baked/sunset/`, `baked/sunset-water/` and `emulator/tests/` |

A few parts by others keep their own licenses, uCity and its film among them. [CREDITS.md](CREDITS.md) lists them, and [REUSE.toml](REUSE.toml) says it for every file in a form that tools can read.

*Unofficial. Game Boy is a trademark of Nintendo. ModRetro and Chromatic are trademarks of ModRetro. This project isn't made, supported or endorsed by either.*
