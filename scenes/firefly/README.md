# Be the firefly

You are a firefly, and you are the only light. Fly through the branches and the leaves glow, rays fall between them, the grass lights up under you, and the lake shows all of it upside down. Eight friends are asleep in the picture. Touch them. When all are awake, they light up the shore and the moon rises over the stag.

Made for any Game Boy Color, with no light chip and no console update. 4 MB cartridge (MBC5), no save memory.

![Six moments: the firefly in the grass, in a tree, over the path, at the right tree, above the stag, and the moon at the end](media/firefly.png)

*Filmed in the emulator, both pictures mixed as with frame blending. [One minute with sound](media/firefly.mp4).*

| Button | What it does |
|---|---|
| Cross | Fly |
| B | Faster |
| A | It flies by itself, or stops doing so. Left alone for five seconds it does so anyway |
| Select | Flicker off, on: takes the second picture away and brings it back, see [below](#does-it-flicker) |
| Start | Pause, go on |
| All four together: A, B, Select, Start | From the start |

A [title](../title/README.md) with these buttons comes first, for four seconds. Any button skips it. An original gray Game Boy shows a message that it needs a Game Boy Color.

Writing a file to a rewritable cartridge replaces the game on it and may erase its save.

## How it works

1. **The light was there before you.** A lamp can be in 525 places, 25 across and 21 down, six dots apart. `light/light.py` worked out the light for every one of them on a PC: soft shadows, rays, glowing air, and the lake as a mirror. The end, when the friends light up and the moon rises, is 56 more pictures.
2. **A place is a set of colors.** Neighboring places share their tiles, 20 to 25 places to a block. Inside a block, moving the light means reading other colors, and nothing is copied. On the way into the next block the new tiles come in within twelve refreshes, a fifth of a second.
3. **Two pictures take turns**, 60 times a second, and the eye sees their average. The second one is made to fit what the first one leaves over, and its squares sit half a square further left.
4. **An interrupt on every second line** replaces 16 of the 32 background colors, on both pictures. The firefly, its friends, the leaf and the stars are sprites.

It isn't live light: the lamp can only do what was worked out beforehand, and nothing else in the scene can move and throw a shadow.

## Does it flicker?

On a screen that mixes the pictures, no. The ModRetro Chromatic has a setting for that, Frame Blending, and most emulators have one too. Slow old screens mix them by themselves to a degree. We have not seen it on a console yet.

On a fast screen without mixing, fine dots should shimmer, 30 times a second, most of all in the calm sky. How much, measured over all 581 pictures as relative luminance, 0 to 1:

| While the light stands still | Measured change |
|---|---|
| Dots that change by 0.1 or more | at most 2.8% of a picture, scattered |
| Largest change of an area of 8 x 8 dots | 0.14 |
| of 16 x 16 dots | 0.03 |
| of 32 x 32 dots | 0.01 |

While you fly, the light around the firefly moves in steps of six dots, and new tiles come in now and then, so small areas change more. The web's rules against flashing count 0.1 or more over a large area. The title says it too: Select takes the second picture away, and with it the shimmer. The picture is grainier then. Left with one picture, right with both mixed:

![Moonlit trees and their reflections. One frame on the left shows more grain in the sky than the blended pair on the right.](media/one-and-two.png)

## What it costs

| Resource | Use |
|---|---|
| Cartridge | 4,672 bytes for a place of the light, two pictures of 2,336. 12.3 KB of tiles for a block of places. The title takes 32 KB, the light coming up after it 33 KB. 3.3 of the 4 MB are used |
| Video memory | all of it but 24 sprite tiles |
| Processor | the color interrupt takes about two thirds of the time. The rest was enough for flying, the friends, water, sound and sprites |
| Sprites | six on a line, no more. Seven would make the colors come too late |

With one picture instead of two it takes half of the cartridge and shows more of its grain.

## Build

`GBDK=/path/to/gbdk sh build.sh` puts the cartridge together from the pictures in `baked/` (GBDK 4.5.0, Node 22 and python3). The result is `firefly.gbc` to the last byte. `GBDK=/path/to/gbdk sh all.sh` starts from the light, about eight minutes with four cores.

## Tested, never on a real console

| Comparison | Observed result |
|---|---|
| Against the pictures as they were worked out, in the SameBoy core | 3,460 refreshes by itself, and 4,072 with random buttons, 2,492 of them from the first second on, those three times with other numbers in memory at the start: 0 wrong dots. Left out: the dots under sprites, those at the sides of the moving lake, and the seven darker steps after the title |
| SameBoy against Gambatte 0.5.0, mGBA 0.10.2 and binjgb | 5,130 refreshes by itself, from the title to the end and round again: every dot the same, sprites and lake too |
| The same with buttons and a pause, Gambatte and mGBA | 1,897 refreshes: every dot the same. A press can land one refresh later there, so three of twelve were sent one earlier or later |
| Restart | Four times 4,000 refreshes with random buttons, then all four together: for the next 4,200 refreshes it runs like just switched on, picture for picture |
| Pause | The picture holds, the sound is silent, and it goes on where it was |
| **Simulated** Chromatic chip, without the light part, against SameBoy | Two runs from the title on, with every button, the flicker switched off and a pause: 1,272 refreshes, every dot the same |
| Gray Game Boy | The message shows in Gambatte and mGBA |
| Time | The work of a refresh ends on line 140 of 144 at the latest, in 10,000 refreshes. None was missed |
| Build | The light and all the pictures made again in an empty folder: every byte the same |

**It has not run on a real console yet**, and nobody has judged the flicker on a real screen. `check/` holds the scripts: `screens.js`, `other.py` and `same.py`, `bin.c`, `again.js`, `late.js` and `flicker.py`.

## Where it comes from

- The scenery is the live light's [lakeside](../lakeside-day/README.md). Program, light and music were made for this project with Claude.
- **Two pictures that take turns** are an old idea: the Commodore 64's [MCI and IFLI](https://www.studiostyle.sk/dmagic/gallery/gfxmodes.htm) pictures do it, MCI with one of the two shifted by a dot, and games for the first Game Boy flickered between shades. Replacing colors while the picture is drawn is the technique known as hi-color, see [EARLIER-WORK.md](../../EARLIER-WORK.md).
- **Light to carry on a Game Boy**: [gb-torch-effect](https://github.com/bbbbbr/gb-torch-effect) and [gb-flashlight](https://codeberg.org/ISSOtm/gb-flashlight) do it with a disc of light, and [gbshader](https://github.com/nukep/gbshader) by Danny Spencer lights a turning 3D object live.
- Placing dots by direct search: M. Analoui and J. P. Allebach, "Model-based halftoning using direct binary search", 1992.
- License: GPL-3.0-only, `two-pictures.js` MIT.
