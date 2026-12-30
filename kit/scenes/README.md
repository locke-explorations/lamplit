# Five small scenes with live light

Each one is a finished little game that you can play, take apart and build on. All of them have been seen in an emulator.
Without the light part they play there in their plain colors. None has run on a console: the glow needs a changed chip, and the chip file for it isn't public.

<p align="center">
<img src="campfire/lit.png" width="19%" alt="A campfire lights a clearing, a tent and a camper">
<img src="fireflies/lit.png" width="19%" alt="Fireflies glow in a meadow by a pond">
<img src="fireworks/lit.png" width="19%" alt="Pink fireworks over a harbor town">
<img src="lanterns/lit.png" width="19%" alt="Colored paper lanterns light a street of old houses">
<img src="sunset/lit.png" width="19%" alt="The sun sets over the sea beside a lighthouse">
</p>

| Scene | What it shows | Controls |
|---|---|---|
| [`campfire`](campfire) | three colors that flicker together, sparks, a sprite that throws a shadow | Left and right: walk. A: put wood on the fire |
| [`fireflies`](fireflies) | eight groups that glow in turn, a lamp that gets brighter | D-pad: catch them. A: let them go |
| [`fireworks`](fireworks) | bursts that flash and fade, a fainter reflection with the second set of marks | Left and right: walk. A: launch |
| [`lanterns`](lanterns) | five lamps with a color and a flicker of their own, switched by palette | Left and right: walk. A: light one, or put it out |
| [`sunset`](sunset) | an evening with another light every 8 lines, a sun that sets, stars | Left and right: turn the clock. A: the lighthouse |

Open a `.gbc` file in [the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html) to see it lit and change its light.

## In a scene's folder

- `rgbds/main.asm` and `gbdk/main.c`: the same game twice. Lines marked `>>> LIGHT` are everything the light needs.
- `<scene>_light.inc` and `<scene>_light.h`: its light table.
- `art/`: what the game loads. `picture.png` shows the background.
- The finished `.gbc` is the RGBDS version. The C version looks the same, but isn't the same bytes.

To build one, run `make RGBDS=/path/to/rgbds/` in `rgbds/` or `make GBDK_HOME=/path/to/gbdk` in `gbdk/`.
We used RGBDS 1.0.4 and GBDK 4.5.0.

## Good to copy

- **Light that moves** comes from `effects.c` or `effects.asm`: one call gives a lamp its brightness for this moment.
- **Lamps without walls behind them:** house fronts, sky and grass block nothing. Only posts, trees and people do. A lamp in front of a wall that blocks light would stay dark around it.
- **Few changes in each picture:** a wave moves on every 4 pictures, so the scenes with many lamps take turns.

`draw.py` drew all of it (needs Python with NumPy and Pillow) and also writes the light tables. The sunset's evening is from the light editor:
**Sky above a horizon**, line 88.
`node kit/scenes/test_scenes.js` checks the scenes in the emulator. With `RGBDS` and `GBDK_HOME` set, it builds them too.

MIT license, art included: use any of it in your own game.
