# The light part in an emulator

[SameBoy](https://github.com/LIJI32/SameBoy) 1.0.5 by Lior Halphon, with the light part added.

- **`../play.html`** is the player. [Open it in your browser](https://locke-explorations.github.io/lamplit/play.html). The default scene and three others are built in. Keep [`../play/`](../play) beside it for the other eight.
  The player loads each extra scene the first time you select it or open a link to it. If you opened the player from disk (`file:`) and the local script fails to load, the player tries to get that scene from the project website.
  If a download takes more than 30 seconds, you can keep waiting, choose another scene or press **Retry**. Leave full screen to reach the button. A retry starts another request, so both downloads may use data. **Restart** keeps the scene on screen even if another one arrives later.
  **Open a game** reads your own `.gb` or `.gbc` file and optional `.table` in the browser without requesting a scene script.
- **`core/`**: [the light as a library](core/README.md), for web pages (`lightcore.js`) and for other emulators (`light.c`, plain C99).
- **`sameboy-1.0.5-light.patch`**: the change to SameBoy. Apply it to commit `ea667ad79aa28409f034b1fd6da7304e1844750d` with `git apply`.
  A front end turns the light on with `GB_set_light_enabled(gb, true)`, and can hand over a table with `GB_set_light_table`.
- `web/`, `build.sh`: what `lightcore.js` and the player are built from.
- `tests/`: the checks below. They use the chip's model, so they are under the GPL-3.0. Everything else in this folder is [MIT](LICENSE), except the uCity moment in `web/city.state`.

The only front end so far is the web player. SameBoy also runs as a Mac, Windows, Linux and RetroArch program, but nobody has built those with
the light yet.

## What was checked

These are software comparisons. [One Chromatic ran several built-in demos](../TESTED.md#has-it-run-on-a-real-chromatic). The purple dusk sky looked similar by eye. Nobody measured the colors.

| What | Result |
|---|---|
| The emulator's own run against the simulated chip's own run of the same cartridge, for two cartridges | 533 pictures, 0 drawn or lit differently |
| `light.c` against the chip's exact model, made-up pictures with both sets of marks | 300 pictures, 0 wrong |
| The emulator against that model with the chip's timing: the test garden and uCity | 2,340 pictures, 0 wrong |
| The web version against the native one, the test garden and uCity | 1,800 pictures, 0 different |
| `lightcore.js` rebuilt with the fix for saved states against the one before it, all 22 game files in this repository | 22,000 pictures, 0 different |

The first can be repeated from the chip's [recorded pictures](../chip/sim/runs/README.md), the others with `tests/test.sh` and `tests/web.js`.

**A known difference.** Some lakeside scenes change the lighting table during a frame. Across [4,162 lakeside comparisons](../chip/sim/runs/README.md), up to 253 of 23,040 pixels differed per picture, by at most 13 of 63 brightness steps. The first four lakeside rows account for 2,198 of those comparisons.

**Browser checks.** [The test record](../TESTED.md) lists earlier Linux checks in Chromium at desktop and phone sizes, WebKit and Firefox 162. The keyboard and reduced-motion changes were tried separately in Chromium on Linux. We still need results from physical phones, Safari and Windows. Gamepads, saved games and sound quality remain unverified here. The first six pictures after the screen comes on are covered only by the two cartridges also run on the simulated chip.

## The chip's timing

- The light starts at line 0, not at the start of vertical blank. A game that switches the light on during vertical blank gets the light of the
  picture just shown.
- Light from one picture is on show three and four pictures later.
- While the screen is off, the light goes on at the same pace. It falls in with the screen one full picture after it comes back on.

## License

[MIT](LICENSE), like SameBoy, except `tests/` (GPL-3.0), `web/city.state`, and the games and scenes in `play.html` and `play/`: see [`web/NOTICES.txt`](web/NOTICES.txt) and [CREDITS.md](../CREDITS.md).
