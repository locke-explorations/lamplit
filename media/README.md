# Films

One film shows a real console: [the light on a real Chromatic](on-a-real-chromatic.mp4). All others come from an emulator or from the simulated chip. The lakeside walk, the night and the whole day at the lakeside, the turning island, both sunsets and the creature have music.

| Film | What it shows | Made with |
|---|---|---|
| [**The light on a real Chromatic**](on-a-real-chromatic.mp4) | 30 seconds, one night at the lakeside. `light-demo-12.fs`, the file in the download, on 24 December 2026. The phone makes it brighter and bluer than it looks to the eye | Filmed with a phone, with the console's own sound |
| [The lakeside walk](lakeside-walk.mp4) | A day and a night in 90 seconds. Above with the live light, below from an ordinary cartridge | Emulator, [Lakeside Walk guide](../scenes/lakeside-walk/README.md) |
| [Be the firefly](../scenes/firefly/media/firefly.mp4) | One minute from the grass to the moon, from an ordinary cartridge. Two pictures mixed, as with frame blending | Emulator, [Firefly guide](../scenes/firefly/README.md) |
| [The turning island](turning-island.mp4) | One year in half a minute, from an ordinary cartridge | Emulator, [Turning Island guide](../scenes/turning-island/README.md) |
| [Sunset by the lake](sunset.mp4) | Stones skipping across living water, from sunset to the moon's path on the lake, from an ordinary cartridge | Emulator, [sunset and water guide](../baked/sunset-water/README.md) |
| [The creature of light](light-creature.mp4) | It hatches, lights the trees, loses a piece and grows it again, from an ordinary cartridge | Emulator, [Creature of Light guide](../scenes/light-creature/README.md) |
| [The sunset in the wind](sunset-wind.mp4) | A day and a night in 90 seconds, from an ordinary cartridge | Emulator, [sunset and wind guide](../scenes/sunset-wind/README.md) |
| [Lanterns by a pond](pond.mp4) | Three lanterns, their light on the water, and a skipped stone, from an ordinary cartridge. No sound | Emulator, [pond cartridge folder](../baked/pond/) |
| [Lakeside, the sunrise and the meteor](lakeside-night.mp4) | One night in 30 seconds with the live light. **Flashes quickly** for half a second when the meteor hits, at 22 seconds. The game itself is calmer now | Emulator with the light part |
| [Lakeside, the whole day](lakeside-day.mp4) | 90 seconds with the live light | Emulator with the light part |
| [Lakeside, the first one](lakeside.mp4) | The game that glowed on a real Chromatic, without and with the light | Emulator with the light part |
| [One cartridge, two pictures](one-cartridge-two-pictures.mp4) | The test garden, without and with the light | Emulator with the light part |
| [From the simulated chip](from-the-simulated-chip.mp4) | The same cartridge, every pixel from the simulated chip design | Chip simulation |
| [What the screen would get](what-the-screen-would-get.mp4) | The colors the console would send to its screen | Emulator and the console's color math |
| [uCity at night](ucity-at-night.mp4) | An existing game, not changed by one byte. **Flashes quickly.** This film is under CC BY-SA 4.0, see [the credits](../CREDITS.md) | Emulator with the light part |

`social-preview.png` is the picture that shows beside a link to this project: the live light at the lakeside, from the emulator.

## The short moving pictures

The `.webp` files are the ones in the guides, each with a still for people who have moving pictures switched off. [`clips.py`](clips.py) makes them: it plays the cartridges in the emulator, so every dot is the one the cartridge shows.
Animated WebP keeps all the colors. The GIFs that were here before had to do with 256, and a soft glow showed bands.

`editor.webp` shows the light editor at work in Chromium. [`editor.js`](editor.js) presses the buttons and films it. The game is the kit's campfire, which hears that there is no light part and so stays in its flat colors.

`on-a-real-chromatic.webp` puts the phone's film beside the same moment of the same game in the emulator.
