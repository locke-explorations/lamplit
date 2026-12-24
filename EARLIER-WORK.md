# Earlier work

Checked 24 December 2026. We don't claim to be first at anything. If we missed something, please open an issue.

## Many colors on an ordinary Game Boy Color

The baked light shows its colors with a technique that Game Boy Color developers know as **hi-color**: 16 background colors are replaced again and again while the picture is being drawn, and
two groups of four palettes take turns. None of that is ours.

- **Icarus Productions** had the idea, and **Jeff Frohwein** wrote the code. His [Hicolor Animation Engine](https://www.gamebrew.org/wiki/Hicolor_Animation_Engine_GB) from 1999 already played many-colored pictures in a row.
- **Glen Cook** wrote the converter for the PC in 2000.
- **[png2hicolorgb](https://github.com/bbbbbr/png2hicolorgb)** by **bbbbbr**, with Toxa and ISSOtm, is today's version of it. It comes with [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020).
- Games changed colors this way around 2000. [Wikipedia](https://en.wikipedia.org/wiki/Game_Boy_Color) names The Fish Files, The New Addams Family and Alone in the Dark: The New Nightmare.

**Which one should you use?** For one picture whose light doesn't change, png2hicolorgb: dot by dot it comes closer to the original than ours. Ours is for light that changes. All states of the lamps share one
set of tiles, so a lamp goes on by reading other colors, and nothing is copied. On our lantern scene, 64 states of light take 152 KB. As separate hi-color pictures they would take 695 KB.

## Light that is worked out beforehand

- **Quake** (1996) has lamps whose baked light switches and flickers, and [UberBake](https://research.activision.com/publications/2020-09/the-design-and-evolution-of-the-uberbake-light-baking-system) (Seyb, Sloan,
  Silvennoinen, Iwanicki and Jarosz, 2020) does it for big modern games.
- **Paul Haeberli**, [Synthetic Lighting for Photography](https://graficaobscura.com/synth/index.html) (1992): one photo for each lamp, added up afterwards. Our maker adds its lamps the same way.
- **[Automated Palette Cycling Animations](https://scitepress.org/PublishedPapers/2024/124325)** (Ali Javid and David Mould, 2024): one shared picture and a set of colors for each moment, fitted to each
  other in turns. Close to how our states share their tiles. We found it after ours was built.
- **Color cycling.** Mark Ferrari's landscapes of the 1990s show one drawing at every hour of the day. Joseph Huckaby's [Canvas Cycle](https://experiments.withgoogle.com/canvas-cycle) brought them to the browser.
- **[Palette lighting tricks on the Nintendo 64](https://30fps.net/pages/palette-lighting-tricks-n64/)** by Pekka Väänänen (2025) lights textures through their palettes.

**Two pictures that take turns**, in [be the firefly](scenes/firefly/README.md), so that the eye sees their average: the Commodore 64's [MCI and IFLI](https://www.studiostyle.sk/dmagic/gallery/gfxmodes.htm) pictures
did it long ago, MCI with one of the two shifted by a dot, and games for the first Game Boy flickered between shades.

## Water, wind and living things

- **Oblo** by Benj Edwards: a swimming and ripple demo for the NES, shown in December 2026.
- **[retro-3d-water](https://github.com/monteslu/retro-3d-water)** by monteslu, inspired by it: water you can touch on 19 systems, the Game Boy and Game Boy Color among them.
- **[GBVideoPlayer](https://github.com/LIJI32/GBVideoPlayer)** by LIJI32 moves the picture several times inside one line, as our lake does. No code was taken from it.
- **[Dead C Scroll](https://gbdev.io/guides/deadcscroll)**, a guide by Bob, shifts each line to make water reflections.
- **The moon's sparkling path on the water** follows Charles Cox and Walter Munk, ["Measurement of the Roughness of the Sea Surface from Photographs of the Sun's Glitter"](https://doi.org/10.1364/JOSA.44.000838) (1954).
  Its shape comes from their numbers, its brightness we chose by eye.
- **The rule for the waves,** half the sum of the four neighbors minus the height before, is an old one. Hugo Elias described it on his page "2D Water" in the 1990s.
- **Sprite stacking,** an object cut into slices that turns when the slices turn, and playing a world drawn beforehand from many sides are both old techniques. The turning island uses them.

- **Artificial life on a Game Boy.** Conway's Game of Life has run on it, for example in [Game (Boy) of Life](https://studioguma.itch.io/game-boy-of-life). [Lenia](https://arxiv.org/abs/1812.05433) by Bert Wang-Chak Chan (2019)
  is its smooth relative, and our creature of light follows a coarse version of it.
- **Real motion for still plants.** [Generative Image Dynamics](https://arxiv.org/abs/2309.07906) (Li, Tucker, Snavely, Holynski, 2024) stores the swaying of a plant as a few slow swings. Our wind is stored that way, but measured in a film, not guessed by a network.

In our lake the waves are worked out while you play. We didn't look at closed games, Discord or videos, so somebody may well have done that too.

## Light for Game Boy games

We looked for anyone adding light, glow or shadows to Game Boy games in a chip, an emulator or the game itself.

| Project | What it does | How this differs |
|---|---|---|
| [3dSen](https://geodstudio.net/) (Geod Studio) | NES emulator that rebuilds games as 3D scenes, with moving light and cast shadows | NES, on a PC, with a hand-made profile for each game. The closest we found to lighting an old game live |
| [Dynamic Lighting for GB Studio](https://projectsrya.itch.io/dynamic-lighting) | Fakes light on a Game Boy with sprites that show only over chosen colors | Runs on any Game Boy. Drawn by hand, without spreading or shadows |
| [gb-torch-effect](https://github.com/bbbbbr/gb-torch-effect), [gb-flashlight](https://codeberg.org/ISSOtm/gb-flashlight) | Torch and flashlight effects in ordinary Game Boy code | Run on any Game Boy. We read their descriptions, not their code |
| [gbshader](https://github.com/nukep/gbshader) (Danny Spencer) | A 3D object on a real Game Boy Color, lit live from any side | One object with stored surface directions, not a whole scene |
| [VoxelBoy](https://github.com/SH4DOW4RE/VoxelBoy) | Turns Game Boy pictures into 3D blocks, shaded from one side | No light from the game's own lamps in the version we read |

## Closest in hardware

- [SuperRT](https://www.hackster.io/news/superrt-an-external-ray-tracing-co-processor-for-the-30-year-old-gaming-console-892b026e0a7e)
  by Ben Carter (2020): a chip beside a real Super Nintendo that traces rays through 3D scenes. The clearest ancestor of
  the idea of giving an old console a light part.
- Other Chromatic designs whose source we searched: ChromatiX, ChroMagic (two versions), Magic Trick, Project Halcyon, Aid Kit,
  chromatic-custom-firmware and one copy of ModRetro's own. None lights the game's picture. Halcyon's "night levels" make
  the screen's white warmer.
- The Analogue Pocket's community Game Boy Color core and MiSTer's Game Boy core: no lighting found in their source.

## The method

[Holographic Radiance Cascades](https://arxiv.org/abs/2505.02041) (Freeman, Sannikov, Margel, 2025). Others have built it for
graphics cards: [Amitabha](https://github.com/entropylost/amitabha), the reference version,
[Volumetric-HRC](https://github.com/Yaazarai/Volumetric-HRC), [bevy_hrc](https://github.com/nixonyh/bevy_hrc) and
[TypeGPU](https://github.com/software-mansion/TypeGPU). Our version was written from the paper. We found no
other version built as a chip design.

## What we couldn't check

- RayBoy, described as a "GBC emulator but with ray tracing". Its page is gone, so we don't know what it lit.
- Closed designs, such as the Analogue Pocket's own, and work shared only on Discord or in videos.
