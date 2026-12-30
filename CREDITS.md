# Credits and licenses

This project is under the GNU General Public License, version 3 ([LICENSE](LICENSE)), except where this page says otherwise.
Every file has a license line in its first lines or an entry in [REUSE.toml](REUSE.toml), in the [REUSE](https://reuse.software) form that tools can read. The license texts are in [`LICENSES/`](LICENSES).

## What it is built on

| Work | By | License | Where it is used |
|---|---|---|---|
| [Chromatic FPGA design](https://github.com/ModRetro/oss-chromatic-console-fpga) | ModRetro | GPL-3.0 | The console design the light part is added to. `cartridge_interface.v` in our patch is their file from v18.14, with two lines changed |
| [ChromatiX](https://github.com/enjoy-digital/chromatix), commit 81ce565 | Florent Kermarrec (Enjoy-Digital) and ChromatiX developers | GPL-3.0 for the parts from ModRetro, BSD-2-Clause for its own | The version of that design we change |
| [Game Boy for MiST](https://github.com/mist-devel/gameboy) and [MiSTer](https://github.com/MiSTer-devel/Gameboy_MiSTer) | Till Harbaum, Sorgelig and contributors | GPL-3.0 or later in the two files we change (`gb.v`, `video.v`) | The Game Boy itself |
| T80 processor, inside that core | Daniel Wallner, MikeJ and others | Its own BSD-style license | The Game Boy's processor |
| [SameBoy](https://github.com/LIJI32/SameBoy) | Lior Halphon | Expat (MIT) | The emulator we add the light to, and the start-up program inside the chip design |
| [Holographic Radiance Cascades](https://arxiv.org/abs/2505.02041) | Rouli Freeman, Alexander Sannikov, Adrian Margel (2025) | A paper. No text, pictures or code copied | How the live light spreads. The light in the sunsets, the lakeside walk and around the creature was worked out with it, on a computer beforehand |
| [Model-based halftoning using direct binary search](https://doi.org/10.1117/12.135959) | Mostafa Analoui, Jan P. Allebach (1992) | A paper. No text or code copied | The baked light, the lakeside walk, the sunset's lake and the turning island place their dots with this kind of search |
| [A Fast Voxel Traversal Algorithm for Ray Tracing](https://diglib.eg.org/items/60c72224-00f3-416d-9952-ee41e8c408da) | John Amanatides, Andrew Woo (1987) | A paper. No text or code copied | Lighting the turning island, on a computer beforehand |
| [Lenia - Biology of Artificial Life](https://arxiv.org/abs/1812.05433) | Bert Wang-Chak Chan (2019) | A paper. No text or code copied, and no creature | The rule that the creature of light lives by |
| [Generative Image Dynamics](https://arxiv.org/abs/2309.07906) | Zhengqi Li, Richard Tucker, Noah Snavely, Aleksander Holynski (CVPR 2024) | A paper. No text or code copied. Its neural network isn't used | Storing the motion of leaves as 16 frequencies for every point |
| [Fleur de pommier 18](https://commons.wikimedia.org/wiki/File:Fleur_de_pommier_18.ogv), a film of an apple branch | Coyau / Wikimedia Commons | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | The wind in one sunset was measured in it. No picture of the film is here. The measured motion, `scenes/sunset-wind/make/motion.npy`, is under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [GB Studio](https://github.com/chrismaltby/gb-studio) 4.3.3 and its engine [GBVM](https://github.com/chrismaltby/gbvm) | Chris Maltby, Toxa and contributors | [MIT](baked/player/gbstudio/LICENSE-GB-Studio.txt) | The plugin in `baked/player/gbstudio/` changes two lines of its engine. The example game there contains the engine, and the example project its fonts, text frame, palettes and settings |
| Hi-color, the technique | Icarus Productions and Jeff Frohwein, Glen Cook, bbbbbr: see [EARLIER-WORK.md](EARLIER-WORK.md) | A technique. No code copied | How the baked scenes show their colors |

None of these people or companies has reviewed or endorsed this project.

**What inspired it:** [BX3D](https://www.bxfoundry.com/bx3d/) by Benj Edwards, a 3D engine for the NES. It made us ask what else an old console can do. No code or
pictures from it are used here.

Parts of those projects are in this repository:

- `chip/patch/` changes files of ChromatiX, ModRetro and MiSTer, so it quotes them. New files in it are ours, except `cartridge_interface.v`
  (above) and `audio_biquad_dsp.v` and `audio_iir1_dsp.v`, which are derived from ChromatiX's sound filter, and
  `psram_phy.py`, whose interface comes from LiteX (BSD-2-Clause).
- `chip/whole/oddr_verilog.v` is a file of LiteX (BSD-2-Clause), not changed.
- `chip/whole/gb_vhdl.v` is MiSTer's core with the T80, translated to Verilog. `chip/whole/sim.v` and `chip/layout/chromatic.v` are written by
  [LiteX](https://github.com/enjoy-digital/litex) (BSD-2-Clause) from ChromatiX with our patch. Notices: [`chip/NOTICES.md`](chip/NOTICES.md).
- `chip/open-tools/` changes [nextpnr](https://github.com/YosysHQ/nextpnr) (ISC) and [Apicula](https://github.com/YosysHQ/apicula) (MIT). Those patches
  are under the same licenses.
- SameBoy, compiled, is inside `emulator/core/lightcore.js`, `play.html`, `maker.html` and `kit/editor.html`.

`chip/pins/` compares files with one from [chromatic_fpga_sgb_oc](https://github.com/tmagri/chromatic_fpga_sgb_oc). It is a build by somebody else from source based on ModRetro's, not a file from ModRetro, and it isn't included here.

## The baked light

`baked/` is under the [MIT license for the scene maker](baked/LICENSE): the maker, the code that goes into your game and the example drawings. The two sunsets in it are scenes, so they are under the GPL-3.0 like the others,
except their music, splash and wave code and the light's `lakeside/light.c` and `light.h` (MIT). [`baked/CREDITS.md`](baked/CREDITS.md) lists what is inside by others.
`maker.html` is built from `baked/` by `baked/page/build.js`.

The turning island, its art and its tune were made from scratch for this project. `fit_colors.cpp`, `fit_pixels.cpp` and `prep.h` in it come from the first version of the maker.

## The live light's kit

`kit/` is under the [MIT license for the light kit](kit/LICENSE), because its code ends up inside other people's games. Nothing in it comes from the GPL parts above.
It holds two things by others:

- `kit/example/rgbds/hardware.inc`, from [gbdev](https://github.com/gbdev/hardware.inc), CC0.
- SameBoy, compiled, inside `kit/editor.html`, with its license text.

`kit/example/gbdk/garden.gbc`, `baked/gbdk/game.gbc`, `baked/sunset/lakeside/lake.gbc`, the three `lakeside.gbc` files in `scenes/`, `lakeside-walk.gbc`, both `sunset.gbc` files, `sunset-wind.gbc`, `light-creature.gbc`, `turning-island.gbc`, `firefly.gbc` and, through GB Studio, `example.gbc` are built with [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) (4.4.0 or 4.5.0) and hold
parts of its library (GPL-2.0 or later, with an exception that lets any program link to it). Most of them are also inside
`play.html` or its folder `play/`, the night at the lakeside is inside `chromatic/light-demo-12.fs`, and the first Lakeside inside `chip/layout/light-demo-4.fs`.

## The emulator

The change to SameBoy, the light in plain C and the web player, without the games and scenes in it, are under the [MIT license for the emulator code](emulator/LICENSE), the same license as SameBoy, so
that SameBoy and other emulators could take them. `emulator/tests/` is under the GPL-3.0, because it uses the chip's model. The web version is
compiled with [Emscripten](https://emscripten.org) 4.0.9 and holds parts of its system libraries (MIT license).

## The music

Skyfire, its engine and the tools to write your own songs, in [`music/`](music/README.md), are under the [MIT license for the music tools and score](music/LICENSE). Tune, chords, instruments and engine were written from scratch for this
project; no existing tune, sample or music engine was used. The melody was compared with 12,978 folk and dance tunes and nothing came close. That collection holds no pop, electronic or game music.

## uCity, inside the player

`play/ucity.js`, a part of the player, holds [uCity](https://codeberg.org/SkyLyrac/ucity) 1.3 by Antonio Niño Díaz (AntonioND, SkyLyrac), **not changed**. It is the same,
byte for byte, as a build of commit
[71fb08e](https://github.com/AntonioND/ucity/tree/71fb08e7ca53fe4228e66316968d9c6bea3439ba), which is its source. Its code is under the GPL-3.0 or
later, except parts such as GBT Player (BSD-2-Clause). Its graphics and music are under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The full notices are in [`emulator/web/NOTICES.txt`](emulator/web/NOTICES.txt) and inside
the player. The table that lights it is ours and under the MIT license, also the copy `scenes/test-garden/city-night.table`, and `emulator/web/city.state` is a saved moment of the game, under the game's own licenses.

## The uCity film

`media/ucity-at-night.mp4` shows the same game. Its graphics are under CC BY-SA 4.0. We changed how the picture is lit and nothing in the
game. **The film is shared under CC BY-SA 4.0 too.**

## Made for this project

The light part, its model and tests, the test cartridge, the four lakeside walks, Be the firefly, the turning island, the creature of light and the sunsets with their art, the maker, the GB Studio plugin, the music, the uCity light table and the other films.
Copyright (C) 2026 locke-explorations.

**The AI models:** Anthropic's Claude Opus 5.6 built most of it, directed by locke-explorations. OpenAI's GPT-6.3 Astra reviewed the code, the download and the pages, and its findings led to fixes.

**With Google's Gemini:** the first versions of the command line, the light tables, the player's one-file games, the simulated cartridge slot, the tool for daytime curves, and safer code in the light kit.

**With OpenAI's Codex:** corrections to these, to the pages, the light part's reference program, the guides and the checks, and the start of "Only this".

Claude has reviewed what went in since 29 December 2026. None of these companies has reviewed or endorsed this project.

## If you share a built file

[`chromatic/NOTICES.md`](chromatic/NOTICES.md) has the notices for the one in this repository. A file built for the console contains all of the above. Share it under the GPL-3.0, with the exact source it was built from,
and include the T80, LiteX, ChromatiX and SameBoy notices.
