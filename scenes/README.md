# Scenes

Every scene is a finished cartridge file with its source beside it. Play most of them [in your browser](https://locke-explorations.github.io/lamplit/play.html), where each has its own address to share, such as [`play.html#turning-island`](https://locke-explorations.github.io/lamplit/play.html#turning-island). The last column says whether a real console has run it.

Writing a file to a rewritable cartridge replaces the game on it and may erase its save.

**Flashing light:** the meteor over the lake hits with a flash, and pressing A or Select quickly can make a picture flash more than three times a second. Don't do that if flashing light can harm you.

**Only want cartridges?** Get [`lamplit-cartridges.zip`](https://github.com/locke-explorations/lamplit/raw/0615712f5b3922f14a279b583afa42d9d551fc53/scenes/lamplit-cartridges.zip) (8 MB). [Its checksum](../kit/download/SHA256SUMS.txt) is here. The ZIP includes a guide to the buttons. Some examples below are separate. See [the packaging list](cartridges.py) or run `python3 cartridges.py` in this folder to rebuild it.

## For any Game Boy Color?

These scenes are designed to run without a lighting add-on. Several use colors calculated in advance. [The creature of light](light-creature/README.md) calculates its cells as it runs. We still need tests on a Game Boy Color made by Nintendo.

| Scene | What happens | Size | On a real console |
|---|---|---|---|
| [The lakeside walk](lakeside-walk/README.md) | Walk along a lake through sunset, a pink sky, a moonlit night with fireflies, and sunrise. The live light's lakeside, rebuilt for ordinary consoles | 4 MB | Not yet |
| [Be the firefly](firefly/README.md) | You fly the only light. Leaves, grass and lake light up as you pass, eight sleeping friends wake up, then the moon rises. Two pictures take turns, so it's smoothest with frame blending. Select makes it calm | 4 MB | Not yet |
| [The turning island](turning-island/README.md) | A small island turns, and a year passes in a day: autumn, snow, blossom, summer | 4 MB | Not yet |
| [Sunset by the lake](../baked/sunset-water/README.md) | A day and a night by a lake with living water. A skips a stone. The smaller one of the two, without the wind, not in `play.html` | 1 MB | Not yet |
| [Sunset, the plain version](../baked/sunset/README.md) | The same day without the waves. Easier to learn from, not in `play.html` | 1 MB | **An earlier build ran on one unmodified Chromatic** |
| [The creature of light](light-creature/README.md) | It hatches, swims, lights the trees and dives into the lake. The Game Boy works out every cell of it live. A bites it, and it heals | 4 MB | Not yet |
| [The sunset in the wind](sunset-wind/README.md) | The sunset with living water, and the leaves and the grass move in a real wind | 4 MB | Not yet |
| [Lanterns](../baked/README.md) | Walk past three lanterns and switch them. The maker's example, `baked/lanterns/lanterns.gbc` | 256 KB | Not yet |
| [Lanterns by a pond](../baked/README.md#water-with-real-waves) | Three lanterns shimmer in a round pond. A and B switch them, Down skips a stone. `baked/pond/pond.gbc` | 256 KB | Not yet |
| [Lamps by a lake](../baked/README.md#water-with-real-waves) | The same with a lake from side to side. `baked/lake/lake.gbc`, not in `play.html` | 256 KB | Not yet |

## With the live light

These scenes use the [light part](../emulator/README.md) in an emulator. [The Chromatic demo](../chromatic/README.md) has one game built in and requires an empty cartridge slot. On 29 December 2026 the kit's assembly garden glowed from a physical cartridge, on one Chromatic with [an experimental chip file that isn't public](../TESTED.md#has-it-run-from-a-real-cartridge).

| Scene | What happens | Size | On a real console |
|---|---|---|---|
| [Lakeside, the sunrise and the meteor](lakeside-night/README.md) | Fireflies under the moon, a sunrise that breaks through pink clouds, and a burning meteor that falls apart over the lake. 30 seconds, by itself, with music | 32 KB | **Ran on one Chromatic**, built into the chip file |
| [Lakeside, the whole day](lakeside-day/README.md) | Sunset, a pink sky with sun rays, moon and fireflies, and back to sunrise. It runs by itself, with music | 32 KB | Not yet |
| [Lakeside, the first one](lakeside/README.md) | The same walk, simpler | 32 KB | **Glowed on one Chromatic**, built into the chip file |
| [Test garden](test-garden/) | A garden at night with lamps you can place. For testing, in assembly | 32 KB | Not yet |
| [Two small gardens](../kit/README.md) | The kit's examples, one in C and one in assembly, to copy from, not in `play.html` | 32 KB | The assembly one **glowed on one Chromatic**, from a cartridge |

## License

GPL-3.0, except the maker's and the kit's examples: the lanterns, the pond, the lake and the two small gardens are MIT. The music Skyfire is MIT everywhere. The numbers of the wind, `sunset-wind/make/motion.npy`, are CC BY-SA 4.0. [CREDITS.md](../CREDITS.md) lists what comes from others.

## Put a scene of yours here

Made one? Open an issue with a link. A scene is welcome if its source is there, if it says who made the art and the music, and if it says plainly what it was tested on.
