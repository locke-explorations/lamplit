# The light part in an emulator

[SameBoy](https://github.com/LIJI32/SameBoy) 1.0.5 by Lior Halphon, with the light part added.

- **`../play.html`**: the player. [Open it in your browser](https://locke-explorations.github.io/lamplit/play.html). It starts with a small scene, and four are inside it. The other eight are in [`../play/`](../play), and the page gets one
  when you pick it. Together they work offline. Without that folder the page gets them from this project's own site. It loads nothing else from the web. Or open your own `.gbc`, with a `.table` for a game that brings none. Your files stay in your browser.
- **`core/`**: [the light as a library](core/README.md), for web pages (`lightcore.js`) and for other emulators (`light.c`, plain C99).
- **`sameboy-1.0.5-light.patch`**: the change to SameBoy. Apply it to commit `ea667ad79aa28409f034b1fd6da7304e1844750d` with `git apply`.
  A front end turns the light on with `GB_set_light_enabled(gb, true)`, and can hand over a table with `GB_set_light_table`.
- `web/`, `build.sh`: what `lightcore.js` and the player are built from.
- `tests/`: the checks below. They use the chip's model, so they are under the GPL-3.0. Everything else in this folder is [MIT](LICENSE), except the uCity moment in `web/city.state`.

The only front end so far is the web player. SameBoy also runs as a Mac, Windows, Linux and RetroArch program, but nobody has built those with
the light yet.

## What was checked

All of this is simulation. On a real Chromatic the light has run once. By eye the dusk sky had the same
purple as here, but nobody has measured the colors.

| What | Result |
|---|---|
| The emulator's own run against the simulated chip's own run of the same cartridge, for two cartridges | 533 pictures, 0 drawn or lit differently |
| `light.c` against the chip's exact model, made-up pictures with both sets of marks | 300 pictures, 0 wrong |
| The emulator against that model with the chip's timing: the test garden and uCity | 2,340 pictures, 0 wrong |
| The web version against the native one, the test garden and uCity | 1,800 pictures, 0 different |

The first can be repeated from the chip's [recorded pictures](../chip/sim/runs/README.md), the others with `tests/test.sh` and `tests/web.js`.

**A known difference:** when a game changes the light from everywhere in the middle of a picture, as the lakeside walks do 44 times, up to 253 of 23,040 pixels differ a little from the chip.
[Measured on 2,198 pictures](../chip/sim/runs/README.md).

**Not checked:** Safari, Firefox, phones, gamepads, saved games and how the sound sounds. The first six
pictures after the screen comes on are only covered by the two cartridges that also ran on the simulated chip.

## The chip's timing

- The light starts at line 0, not at the start of vertical blank. A game that switches the light on during vertical blank gets the light of the
  picture just shown.
- Light from one picture is on show three and four pictures later.
- While the screen is off, the light goes on at the same pace. It falls in with the screen one full picture after it comes back on.

## License

[MIT](LICENSE), like SameBoy, except `tests/` (GPL-3.0), `web/city.state`, and the games and scenes in `play.html` and `play/`: see [`web/NOTICES.txt`](web/NOTICES.txt) and [CREDITS.md](../CREDITS.md).
