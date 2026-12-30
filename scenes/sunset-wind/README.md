# The sunset in the wind

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/sunset-wind-still.webp"><img src="../../media/sunset-wind.webp" width="60%" alt="Sunset by a lake. The leaves sway in the wind, the sky turns pink and the water glitters"></picture>

`sunset-wind.gbc` is the [sunset with living water](../../baked/sunset-water/README.md), and now the leaves and the grass move in the wind. A day and a night by a lake, made for any Game Boy Color and tested in emulators, with no added part. 4 MB cartridge (MBC5).

**A** skips a stone, **up** and **down** move the hour, hold **B** for time-lapse. **Select** switches the music off and on, **Start** is pause, and all four buttons together begin again. A [title](../title/README.md) shows these buttons first, and any button skips it. Left alone, a day takes 90 seconds.

It was run in two emulators and on a simulation of the Chromatic's chip, **not on a real console yet**. Writing it to a rewritable cartridge replaces the game on it, and may erase its save.

## Where the wind comes from

Nobody drew the motion. It was measured in a film of a real apple branch in the wind, the way the paper "Generative Image Dynamics" describes motion:

1. **The motion as a few slow swings.** From one still picture of the film, the way of every point to 149 later pictures is measured. A Fourier transform turns that into 16 frequencies for every point. The paper calls this a spectral volume, and shows that it holds nearly all of the motion of plants.
2. **Our trees get it.** The big branches in front, three trees, the bushes on the far shore and the grass each get a piece of the filmed branch, held at the trunk or at the feet. Added up again, the 16 frequencies give a motion that repeats without a seam.
3. **The light moves with the leaves.** The leaves are moved in the finished, lit pictures of all 16 hours that share a set of tiles.
4. **Back to Game Boy dots.** The colors of the 255 hours stay as they are. Only the dots of the moving tiles are chosen again, by direct binary search, so that they look right in all 16 hours.

**What is not in it:** the paper's main work is a neural network that guesses such a motion for any photo. It isn't used here, and nothing by Google runs in this cartridge.

## In the cartridge

48 pictures of the wind for each of the 16 sets of tiles, 240 tiles a picture: 2.8 MB. A quarter of a picture is copied between two refreshes, so there are up to 15 new pictures a second in a gust, and fewer in a calm. The water, the music and the sprites go on as before. When the day needs a new set of tiles, the wind waits for five refreshes.

## Build

`GBDK_HOME=/path/to/gbdk sh build.sh` needs [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0, Node.js and python3. It uses `../../baked/sunset-water/sunset.gbc`.

To work the wind out again (`make/`, python3 with numpy, numba and opencv, and a C compiler):

| Step | Command | What happens |
|---|---|---|
| 1 | `python3 measure.py film.mp4` | Measures a film. `motion.npy` is its result, so you can skip this. The film isn't included |
| 2 | `node layers.js` | Runs the lakeside with the live light through 255 hours. One minute, 41 MB |
| 3 | `python3 wind.py` | Moves the leaves and finds the dots. One minute |

Steps 2 and 3 were repeated from an empty folder and gave the same files, byte for byte.

## Tested

| Comparison | Observed result |
|---|---|
| Against the pictures from the PC | 112 pictures from a whole day in SameBoy, all parts but the lake: in the middle case 9 dots of 16,640 differ, 33 at most. Geese and falling leaves are in front there |
| SameBoy against Gambatte | 799 pictures of a whole day: 696 the same, 26 dots differ at most |
| Simulated Chromatic chip | 798 pictures from switching on, with B held through the sunset and a stone at night. 540 of them, up to the end of the time-lapse, were compared with Gambatte: 504 the same, 27 dots of 23,040 differ at most. After that the day runs a refresh apart, so we only looked at them |
| Speed | no refresh was missed in 5,700 |

## Known limits

- The wind has no direction you can set, and no buttons.
- 1 to 5 of 100 moved dots would need a color that isn't there at that place. They stay as they were.
- The mirrored trees in the lake don't move with the wind, only with the waves.

## Built on

- Z. Li, R. Tucker, N. Snavely, A. Holynski, ["Generative Image Dynamics"](https://arxiv.org/abs/2309.07906), CVPR 2024: the motion as a spectral volume. No code was taken.
- M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", Proc. SPIE 1666, 1992.
- The film [Fleur de pommier 18](https://commons.wikimedia.org/wiki/File:Fleur_de_pommier_18.ogv): Coyau / Wikimedia Commons / [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). We measured how the branch moves and changed that to fit our trees. No picture of the film is in here.
- The light: holographic radiance cascades. The moon's path: Cox and Munk, 1954. See the [sunset](../../baked/sunset-water/README.md).

## License

The program and the scripts are under the GPL-3.0, `music.s` and `splash.s` under the MIT license. `make/motion.npy` was measured in a film under CC BY-SA 3.0, so we share it under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), which may be used in works under the GPL-3.0. The finished cartridge is under the GPL-3.0.
