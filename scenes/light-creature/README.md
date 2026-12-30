# The creature of light

<picture><source media="(prefers-reduced-motion: reduce)" srcset="../../media/light-creature-still.webp"><img src="../../media/light-creature.webp" width="60%" alt="A round creature of light rises out of a lake at dusk, swims through the sky past trees that glow as it passes, loses a piece of its back and grows it again"></picture>

A creature made of light lives over the lake at dusk. It's made for any Game Boy Color, with no added part, and has only run in emulators and a simulation. It hatches from random sparks, swims through the sky, lights the leaves it passes, dives into the lake and comes up again. `light-creature.gbc`, 4 MB cartridge (MBC5).

**It is not an animation.** Nobody drew it. It is a [Lenia](https://arxiv.org/abs/1812.05433), a rule that makes light behave like something alive, and the Game Boy works the rule out live: 1,024 cells, about 15 times a second.

| Button | What it does |
|---|---|
| A | bite a piece out of its back. It grows back |
| Left, right, up, down | turn it around |
| B | a new one hatches |

It was run in two emulators and on a simulation of the Chromatic's chip, **not on a real console yet**. Writing it to a rewritable cartridge replaces the game on it, and may erase its save.

## The rule

The creature lives in a field of 32 x 32 cells. Each holds light from 0 to 63. In every step a cell looks at the light around it, weighted by a ring: light in the ring counts for it, light close by against it. Near one certain amount the cell grows, otherwise it fades. That's all. The shape, the way it swims, and that it heals, come out of that.

Lenia is made for big computers. The picture's colors already take more than half of the Game Boy's time. To fit into the rest, with no multiplying:

- the sum looks at one cell in four, and the ring is a square of 7 x 7 minus one of 3 x 3, so running sums and small tables do it
- the growth of every cell comes from one table, and a second one keeps it between 0 and 63 and finds its color
- where nothing is and nothing can grow, 8 cells at a time are skipped. That changes no result

Rules this coarse have few creatures. Ours was found by trying random rules and eggs on a PC, and then bred: `rule/breed.py` changes the numbers a little and keeps what lives longer, heals better and hatches more often.

**What we help with.** At the left and the right stand soft walls, where the cells fade a little. That it turns around there is its own doing, and it was bred for it. Up and down it wouldn't turn. So high above the leaves and deep in the lake, where nobody sees it, the program replaces it with its exact mirror image, and it swims back. The buttons for turning do the same in sight.

**It can die.** Of all eggs, 3 in 100 become a creature. The cartridge knows 12 good ones. Left alone, the first lives about 50 minutes. With a button pressed every 10 seconds, half of them live longer than 3 minutes. While it bends at a wall it is easily hurt, so there a bite or a turn waits, up to about 3 seconds. A creature that falls apart flares up, burns out in sparks, and the next one hatches.

## The light

The light that it throws on the trees, the ground and the lake was worked out on a PC for 825 places, with the same engine as the [live light](../../emulator/README.md), and is stored as colors only: 2,336 bytes a place. The Game Boy looks up the place nearest to the creature. The shape of its body doesn't change the light.

## Build

`GBDK_HOME=/path/to/gbdk sh build.sh` needs [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0 and python3 with numpy and numba. The numbers of the creature are in `species.json`. Change them and build again, and you have another creature, if it lives.

| Script | What it does |
|---|---|
| `rule/rule.py` | the rule on a PC, byte for byte the same as in the cartridge |
| `rule/find_eggs.py` | tries all 65,535 eggs and tells which live longest |
| `rule/breed.py` | breeds |
| `rule/machine_code.py`, `rule/asm.py` | write the Game Boy's machine code for the rule |
| `make/light.py`, then `node make/bake.js` | work the light out again. 7 minutes with 4 cores. They need `../sunset-wind/make/work/layers.bin`, see [there](../sunset-wind/README.md#build) |
| `check/` | compares the cartridge with the rule on the PC, step by step |

## Tested

| Comparison | Observed result |
|---|---|
| Against the rule on the PC | 9,000 steps (10 minutes) left alone, and 4 times 3,000 steps with random buttons: all 1,024 cells and the place were the same after every step (SameBoy's core) |
| SameBoy against Gambatte | 1,602 pictures left alone: all the same. After a button the two may be a refresh apart |
| Simulated Chromatic chip | 546 pictures from switching on, with a bite, two turns and a new egg, against Gambatte: 518 the same. The other 28 are right after a button, where the two are a refresh apart |
| Speed | 97 of 100 steps take 4 refreshes (15 steps a second), the others 5 to 7. While it burns out, a step takes up to 13 |

Do it yourself: `check/steps.c` is built with SameBoy's library, then `BOOT=/path/to/cgb_boot.bin python3 check.py 3000 "900:907:A,1500:1507:LEFT"`.

## Built on

- Bert Wang-Chak Chan, ["Lenia - Biology of Artificial Life"](https://arxiv.org/abs/1812.05433), Complex Systems 28(3), 2019. No code or creature of it was taken.
- Light: R. Freeman, A. Sannikov, A. Margel, ["Holographic Radiance Cascades for 2D Global Illumination"](https://arxiv.org/abs/2505.02041), 2025. Dots: M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", 1992.
- Conway's Game of Life has run on a Game Boy before, for example in [Game (Boy) of Life](https://studioguma.itch.io/game-boy-of-life). Lenia is its continuous cousin.
- Music: "Skyfire", from this project.

## License

GPL-3.0, and `program/music.s` under the MIT license.
