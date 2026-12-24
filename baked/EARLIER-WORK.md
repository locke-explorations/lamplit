# Earlier work

Checked on 24 December 2026, by searching the web. It isn't complete, and we don't claim to be first at anything. If we missed something, please open an issue.

## Many colors by changing palettes while the picture is drawn

- Commercial games did it for still pictures around 2000. [Wikipedia](https://en.wikipedia.org/wiki/Game_Boy_Color) names The Fish Files, The New Addams Family and Alone in the Dark: The New Nightmare.
- The idea is credited to **Icarus Productions** (Andreas Ess and Sam Davies) in png2hicolorgb's own notes.
- **Jeff Frohwein** released a [Hicolor Animation Engine](https://gamebrew.org/wiki/Hicolor_Animation_Engine_GB) in 1999. It showed many-colored pictures in a row, each with its own tiles.
- **Glen Cook's** `hicolour.exe` turned pictures into this kind of format on a PC.
- **[png2hicolorgb](https://github.com/bbbbbr/png2hicolorgb)** by bbbbbr (with Toxa and ISSOtm) is today's tool for a single picture, and the one to use if you only need one without changing light. It's based on Glen Cook's program, and part of GBDK-2020 since 4.2.0.

## Placing dots so that few colors look like many

- **M. Analoui and J. P. Allebach**, "Model-based halftoning using direct binary search", Proc. SPIE 1666, 1992. The maker's last pass is this method, with colors.

## Changing the light by changing colors

- **Color cycling:** Mark Ferrari's landscapes of the 1990s show one drawing at every hour of the day with changing palettes. Joseph Huckaby's
  [Canvas Cycle](https://experiments.withgoogle.com/canvas-cycle) brought them to the browser.
- **One photo for each lamp, added up:** Paul Haeberli, [Synthetic Lighting for Photography](https://graficaobscura.com/synth/index.html), 1992.
- **Light worked out ahead that still switches:** Quake's light styles, and [UberBake](https://research.activision.com/publications/2020-09/the-design-and-evolution-of-the-uberbake-light-baking-system) (Seyb and others, 2020).
- **One picture of color numbers, many sets of colors:** Ali Javid and David Mould, [Automated Palette Cycling Animations](https://scitepress.org/PublishedPapers/2024/124325), 2024. It solves for both in turns, which is the core idea here too. We found it afterwards.
- **[Palette lighting tricks on the Nintendo 64](https://30fps.net/pages/palette-lighting-tricks-n64/)** by Pekka Väänänen (2025) lights textures through their palettes.
- **[Dynamic Lighting for GB Studio](https://projectsrya.itch.io/dynamic-lighting)** draws light with sprites, by hand. It works on any Game Boy.

## Moving water

- Changing the vertical scroll in the middle of a line, so that every few dots show another line of the picture: **LIJI32's** [GBVideoPlayer](https://github.com/LIJI32/GBVideoPlayer).
- The sparkling path below the moon and the lamps: **C. Cox and W. Munk**, "Measurement of the Roughness of the Sea Surface from Photographs of the Sun's Glitter", J. Opt. Soc. Am. 44, 838, 1954. Its shape follows their numbers, its brightness we chose by eye.
- The rule for the waves (half the sum of the four neighbors, minus the height before) is an old one. Hugo Elias described it on his page "2D Water" in the 1990s.

## What we haven't found elsewhere

One set of tiles fitted to many states of light at the same time, so that lamps switch live in a many-colored picture, together with a maker anyone can use. That we
didn't find it doesn't prove that nobody did it. Closed games, Discord servers and videos weren't searched.
