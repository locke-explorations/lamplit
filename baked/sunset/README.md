# The sunset

`sunset.gbc` is one day and one night by a lake, made for any Game Boy Color, in 1 MB. Leave it alone and 90 seconds make a day. Up and down move the hour, B speeds up time while you hold it.

It was run in SameBoy, Gambatte 0.5.0 and mGBA 0.10.2. An earlier build (SHA-256 1a3f3c06..., with another deer, and before a change of three instructions for web players) also ran on one unmodified ModRetro Chromatic, where flicker, exact colors and sound weren't checked. Writing it to a rewritable cartridge replaces the game on it, and may erase its save.

## How it's made

| Step | Command | What happens |
|---|---|---|
| 1 | `GBDK_HOME=/path/to/gbdk sh lakeside/build.sh` | Compiles the lakeside for the *live* light, standing still |
| 2 | `node capture.js` | Plays it in this repository's emulator and photographs 255 hours with the light on. About 20 seconds with 4 cores |
| 3 | `node bake-day.js` | Finds tiles and colors: 16 hours share one set of tiles. Half a minute with 4 cores |
| 4 | `GBDK_HOME=/path/to/gbdk sh build.sh` | Compiles `program/` and puts everything into `sunset.gbc` |

The results of steps 1 and 3 are here already (`lakeside/lake.gbc`, `baked/`), so step 4 is enough to change the program. You need [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0 and Node.js 22.

## Where the space goes

| Part | Size |
|---|---|
| 255 steps of light, 2,336 bytes each | 582 KB |
| 16 sets of tiles | 101 KB |
| Program, music, sprites | 12 KB |
| Empty | 329 KB |

A game that only needs a day passing behind a menu can take far fewer steps. 16 steps on one set of tiles are 42 KB.

## License

This scene is under the [GPL-3.0](../../LICENSE), and `program/music.s` under the MIT license. `lakeside/light.c` and `light.h` are MIT too.
