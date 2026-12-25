# Lamplit

**Glowing light for the Game Boy Color.** Sunsets, lanterns and fireflies that light up the scene around them.

**[Play now, also on a phone](https://locke-explorations.github.io/lamplit/play.html)** · [Make your own scene](https://locke-explorations.github.io/lamplit/maker.html)

**Making a game?** The scene maker, the light kit, the code they put in your game and the music are under the [MIT license](#credits-and-license), also for games you sell. The finished scenes and the chip side are under the GPL-3.0.

<p align="center">
<img src="media/lakeside-first.gif" width="98%" alt="A walk along a lake from sunset into the night, twice. On the left the plain game. On the right the sun glows through the trees, a trunk throws a shadow, and fireflies light the path">
</p>

**The live light.** Left: the game as it is. Right: the same game with **a light part we added to a ModRetro Chromatic's chip**. Filmed in an emulator, and this scene has also glowed on
a real one. [What that is](#the-live-light)

<p align="center">
<img src="media/lakeside-walk.gif" width="98%" alt="The same walk along a lake, twice, through sunset, a pink sky and a moonlit night with fireflies. On the right the light is smooth. On the left it is almost the same, with small dots and squares in the sky">
</p>

**The baked light, for everyone.** Left: [an ordinary cartridge](scenes/lakeside-walk/README.md) made for any Game Boy Color, with nothing added. Right: the live light again, to compare. You
can walk through both, from sunset into the night and back. The light on the left was worked out beforehand, so it's a little coarser. Filmed in an emulator, at twice the speed, and not on a
real console yet.

<p align="center">
<img src="media/turning-island.gif" width="49%" alt="A small island turns on the water while a year passes: autumn trees at sunset, snow and lit windows at night, blossom at sunrise">
<img src="media/sunset-wind.gif" width="49%" alt="The sun sets behind trees by a lake. The leaves sway in the wind and the sky turns pink">
<img src="media/pond.gif" width="49%" alt="Three lanterns, amber, blue and rose, hang around a round pond in autumn. Their light shimmers in the water, a stone skips across it, and a small walker switches them off and on">
<img src="media/light-creature.gif" width="49%" alt="A round creature of light swims over a lake at dusk. The trees glow as it passes">
</p>

**More baked light.** Four more ordinary cartridges, filmed in an emulator too. The island turns about three times as fast here, the others at about their real speed. The sunset has also run on a real, unmodified Chromatic, in an earlier build without waves or wind.
The pond is made with [the scene maker](https://locke-explorations.github.io/lamplit/maker.html), from one drawing and three lanterns. The creature isn't an animation: the Game Boy works it out live, and it heals when you bite it.

## Start here

Playing, making a scene and lighting a game all work in your browser. There is nothing to download or install.

1. **Play.** [Open the player](https://locke-explorations.github.io/lamplit/play.html) and pick one of twelve scenes. On a phone it shows buttons.
2. **Play it on a cartridge or in your emulator.** These are made for any Game Boy Color: [the lakeside walk](scenes/lakeside-walk/lakeside-walk.gbc),
   [be the firefly](scenes/firefly/firefly.gbc) and [the turning island](scenes/turning-island/turning-island.gbc) (4 MB each), [sunset by the lake](baked/sunset-water/sunset.gbc) (1 MB) and [lanterns by a pond](baked/pond/pond.gbc) (256 KB). Writing one to a rewritable cartridge replaces the game on it
   and may erase its save. [All scenes](scenes/README.md), or [all the cartridges in one small zip](scenes/lamplit-cartridges.zip) (8 MB)
3. **Make your own.** [Open the scene maker](https://locke-explorations.github.io/lamplit/maker.html), load a picture, tap it to hang lamps, tap the water in it to give it waves, and press **Make the cartridge**. You get a cartridge file for any Game Boy Color, and the
   parts to put the scene in a game you're writing, in C or assembly. [The guide](baked/README.md)
   Making your game in **GB Studio**? The maker also gives you a plugin, no code needed. [The clicks](baked/player/gbstudio/README.md)
4. **Light a game you're writing.** Open your game in [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html), click a lamp, click a wall, and add the few lines it gives you. The light moves with the
   game, on a console or an emulator with the light part. [The guide](kit/README.md)
5. **For the brave: see the live light on your own ModRetro Chromatic.** [Five steps with pictures](chromatic/README.md), a small download and a Mac. Nothing is installed on the console, and it's gone again when you switch off and unplug. [What that is](#the-live-light)

**Want all of it on your computer?** Press **Code**, then **Download ZIP** (about 150 MB, most of it films), and unpack it. `play.html`, `maker.html` and `kit/editor.html` open from there in a browser on a computer, also offline.
Keep the folder `play/` beside `play.html`, the larger scenes are in it.

## Two kinds of light

| | Baked light | Live light |
|---|---|---|
| **Made for** | Any Game Boy Color | A ModRetro Chromatic with **a part added to its chip**, or an emulator with that part |
| **How it looks** | Rich colors, with small dots and squares where the light fades | Better: much smoother |
| **How** | A computer works the light out ahead of time. The cartridge shows it with ordinary tiles and colors | The added part works the light out while you play. In simulation it finishes 30 times a second |
| **What can change** | In a scene from the maker, up to 4 lamps switch, dim and flicker, and water moves in real waves. The view doesn't scroll, and the lamps stay where they are. The lakeside walk scrolls, but it was built by hand for that one place and fills 4 MB | Everything, also what nobody planned. Lamps move, the view scrolls, and shadows follow |
| **What it costs a game** | For a scene from the maker 6 KB, and 2.3 KB for each state of the light. While it's on the screen, a third of the processor is left, or two thirds in a lighter version. At most 4 sprites side by side on a line, or 6 with a switch in assembly | About 300 bytes, and almost no processor time |
| **On a real console** | One scene, an earlier build of the plain sunset, on one unmodified Chromatic. Not yet on a Game Boy Color made by Nintendo | One Chromatic so far, with a small game built into the chip. Not with a cartridge yet |
| **Start here** | [The scene maker](https://locke-explorations.github.io/lamplit/maker.html) and [its guide](baked/README.md) | [The light editor](https://locke-explorations.github.io/lamplit/kit/editor.html) and [its guide](kit/README.md) |

The baked light builds on **hi-color**, a trick Game Boy developers have used since about 1999, by Icarus Productions, Jeff Frohwein and Glen Cook, kept alive by bbbbbr's
[png2hicolorgb](https://github.com/bbbbbr/png2hicolorgb). What we added: you hang lamps in a drawing, and the player can switch and mix them. The tiles never say how bright a dot is, only which of four colors it takes. So when the light changes, only colors change, about 70,000 of them a second. [Who did what before us](EARLIER-WORK.md)

## The live light

This is the look the baked light reaches for. The sun shines through the leaves, a trunk throws a shadow that slides over the lake as you walk past, and every firefly lights the grass
around it. Below, the sun breaks through pink clouds, and at the end a burning meteor breaks apart over the lake. The game only says what glows. Nobody drew that light.

<p align="center">
<img src="media/lakeside-night.gif" width="98%" alt="The same scene twice. On the left flat colors. On the right the moon shines on dark trees, the sun rises in a pink sky, then a burning meteor falls, lights up trees and water, and its pieces drop into the lake">
</p>

*Filmed in an emulator. [The whole night with music](media/lakeside-night.mp4), 30 seconds. This scene has also run on a real Chromatic.* [Play it in your browser](https://locke-explorations.github.io/lamplit/play.html#lakeside-night).

A game says which of its colors glow and which block light. The part does the rest. A console without it ignores the few extra bytes, so the same cartridge plays on every Game Boy Color, just without the light.

**Put it in your game:** open the game in [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html), click what should glow and what should block light, and copy the lines it gives you, for C with GBDK or
assembly with RGBDS.

**See it on a ModRetro Chromatic.** [Five steps with pictures](chromatic/README.md): a small download, a Mac, about five minutes. It's an experiment, and nothing is installed on the console. It runs its own small demo, not your cartridges.

- **To undo it:** switch the console off, unplug the USB cable, wait a few seconds, switch it on. The file is loaded for the moment only and forgets itself without power.
- **Switch off, then remove the cartridge.** With one in, its game and its save may be lost.
- The download holds one small game, the night by the lake with its sunrise and meteor. It doesn't play cartridges. It is exactly the file that ran on a real console.

## What was tested, and what wasn't

- **Seen on a real Chromatic:** the first Lakeside with the live light. It glows, trees block the light, the game and the buttons work. The night with the sunrise and the meteor, the one in the download, has run there too.
- **Seen on a real, unmodified Chromatic:** [the plain sunset](baked/sunset/README.md), from a rewritable cartridge. That was an earlier build.
- **Only in emulators or simulated:** everything else here, also every film and picture.
- **Not tested:** a second console of either kind, the other baked scenes on a console, a Game Boy Color made by Nintendo, cartridge games with the live light on a console, hours of play.

[TESTED.md](TESTED.md) has every claim with how it was checked.

## Help wanted

The light works. It glows on a real console, and we'd love your help to make it something everyone can use. Know chips? No engineer has looked at this one yet, so you'd be the first.

- **An easy installer for the Chromatic demo:** an app to double-click, or a web page, instead of a line in Terminal.
- **Windows and Linux:** nobody has tried the demo from there.
- **More consoles:** try [a cartridge](scenes/README.md) or [the demo](chromatic/README.md) on yours, a Game Boy Color made by Nintendo most of all, and tell us what you see.
- **Real games:** light one up, [with live light](kit/README.md) or [on an ordinary cartridge](baked/README.md).
- **Corrections:** what's wrong, and who did it before us.

[Where to start with each of these](CONTRIBUTING.md). Beginners are welcome.

## Look inside

| If you want to | Go to |
|---|---|
| See every scene, with its source | [`scenes/`](scenes/README.md) |
| Bake light with your own script, or into your game | [`baked/`](baked/README.md) |
| Put a glowing scene in a GB Studio game | [`baked/player/gbstudio/`](baked/player/gbstudio/README.md) |
| Use the music, or write some | [`music/`](music/README.md) |
| Add the live light to a game | [`kit/`](kit/README.md) |
| Add it to an emulator | [`emulator/`](emulator/README.md) |
| Read or build the chip part | [`chip/`](chip/README.md) |
| Watch films | [`media/`](media/README.md) |
| See who did something like this before | [EARLIER-WORK.md](EARLIER-WORK.md) |

The live light uses [Holographic Radiance Cascades](https://arxiv.org/abs/2505.02041) by Rouli Freeman, Alexander Sannikov and Adrian Margel (2025). It builds long rays of light out of
short ones, so the cost depends on the size of the picture and not on how many lights are in it. The baked scenes place their dots with a method by
[Mostafa Analoui and Jan P. Allebach](https://doi.org/10.1117/12.135959) (1992). The moon's path on the water has the shape Charles Cox and Walter Munk
[measured on the sea](https://doi.org/10.1364/JOSA.44.000838) (1954).

## Made with AI

The design, the code, the art, the music and these pages were made with Anthropic's Claude Opus 5.6, directed by [@locke-explorations](https://github.com/locke-explorations).
OpenAI's Astra 6.3 reviewed the code, the download and these pages, and its findings led to fixes. No engineer has reviewed the chip design. If you find something wrong, please open an issue.

## Credits and license

[CREDITS.md](CREDITS.md) names everyone this stands on: ModRetro, the MiSTer Game Boy core's authors, ChromatiX, SameBoy, GBDK, and more.

- **What goes into your game** is under the MIT license, also for games you sell: the maker and its code in [`baked/`](baked/LICENSE), [`kit/`](kit/LICENSE), [`music/`](music/LICENSE), and the emulator's light in
  [`emulator/`](emulator/LICENSE).
- **Everything else** is under the [GPL-3.0](LICENSE): the finished scenes, so that changed copies stay open too, and the chip side, because it changes GPL code.
- A few parts keep other licenses, uCity and its film among them. The credits list them.

*Unofficial. Game Boy is a trademark of Nintendo. ModRetro and Chromatic are trademarks of ModRetro. This project isn't made, supported or endorsed by either.*
