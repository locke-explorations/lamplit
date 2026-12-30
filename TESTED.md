# What was tested, and what wasn't

## Baked light and the turning island on any Game Boy Color?

**One of them has run on a real console, once so far.** On 24 December 2026 [the plain sunset](baked/sunset/README.md) ran from a rewritable cartridge on a ModRetro Chromatic
that wasn't changed in any way. It starts and shows the scene. Flicker, exact colors and sound weren't checked. It was an earlier build, SHA-256 `1a3f3c06…`, with
another deer and before a change of three instructions for web players, see below.

**Not on a console yet:** the lakeside walk, the firefly, the sunset with living water or wind, the turning island, the creature of light, the lanterns, the GB Studio plugin, and anything you make with the maker. None of it has run on a Game Boy Color made by
Nintendo. If you put one on a cartridge, please tell us what you see, good or bad.

| What we say | How it was checked |
|---|---|
| The lakeside walk shows the right picture | SameBoy against Gambatte, from the moment it's switched on: a whole day and three runs with buttons and pauses, 11,031 refreshes, 0 different dots. mGBA: at most 1 dot differs, apart from single refreshes in the title where it is one step ahead or behind. **Simulated** Chromatic chip, without the light part, on the version before the title and the pause were added: 1,802 pictures from the pink sky to the deep night, about 50 of them counted twice, all the same as in SameBoy. Over a whole day the new version shows exactly the same pictures as that one, once the light has come up |
| The lakeside walk, both sunsets with living water and the turning island don't hang | SameBoy: random buttons right from the start, four times 4,000 refreshes for each. Then all four buttons together, and it ran like just switched on, picture for picture |
| They run for an hour | Left alone for 215,100 refreshes in SameBoy, the same hour in Gambatte: no picture missed. The walk and the island: the same pictures in both. The sunsets: the same outside the lake, except for 7 and 130 pictures in which a leaf has another shade |
| Their title, pause and music switch work | SameBoy, Gambatte and mGBA show the same titles, apart from single refreshes in mGBA. The pause holds the picture and the sound and goes on with the next one. **Simulated** Chromatic chip, without the light part, from switching on through the title into the scene: the walk 698 pictures, and 638 more with a pause, the music turned off and a walk to the left: all the same as in SameBoy. The turning island 698, and in one of them 84 dots differ. The two sunsets 698 each, the same outside the lake, and in the lake at most 29 of 5,120 dots differ. The other simulated chip runs below were made before the title was added. Before and after it, a whole day of the still sunset and 40 seconds of the windy one show the same pictures outside the lake once the light has come up, apart from leaves that change color one refresh earlier or later |
| It says so on a console without color | PyBoy as an original Game Boy: the lakeside walk, both sunsets with living water and the turning island show THIS GAME CAN ONLY BE PLAYED ON GAME BOY COLOR. The other scenes, except the GB Studio example, show garbage or a blank screen there |
| The lakeside walk looks close to the live light | Both filmed in the emulator for a whole day, the same hour and place in each: a color differs by 8 of 255 on average. That says nothing about the dots and squares you can see in its sky |
| Be the firefly shows the pictures it was made from | SameBoy, 7,532 refreshes by itself and with random buttons: 0 wrong dots outside sprites and the moving lake. Gambatte, mGBA and binjgb: the same as SameBoy in every dot from the title to the end. **Simulated** Chromatic chip, without the light part: 1,272 refreshes with every button, every dot the same. Nobody has judged its flicker on a real screen ([all its tests](scenes/firefly/README.md#tested-never-on-a-real-console)) |
| The turning island shows the pictures it was made from | A whole year in the SameBoy core and in Gambatte, every refresh compared: 0 wrong dots. The dots under sprites and the rippling water in front are left out. That was before the title, the pause and the restart were added. The new version shows the same pictures for a whole year once the light has come up, and the same in SameBoy and Gambatte, apart from ripples one dot aside |
| The Chromatic's own chip would show the island the same way | **Simulated,** without the light part: 811 of 812 refreshes the same as in SameBoy, one with two lines a dot aside |
| The maker's cartridges show what the maker promised | The lantern scene, a scene made in the page and 24 pictures in a row, in SameBoy, Gambatte 0.5.0 and mGBA 0.10.2: no wrong picture |
| Lakes from the maker show the right picture | SameBoy, 7,100 pictures of lakes at several sizes and heights and of ponds of four shapes, and Gambatte: every dot right, except a few beside a sprite in the water. A pond and the lake example on the simulated Chromatic chip, 83 pictures each: the same outside the water, in it at most 28 dots differ near a sprite. In mGBA about 5% of the lake's dots differ |
| The sunset looks the same in other emulators | SameBoy and Gambatte, a whole day and two runs with buttons, 8,701 pictures: the same outside the lake, and so is mGBA. In mGBA about 5% of the lake's dots differ, at the edges of the waves |
| Lanterns by a pond shows the right picture | Gambatte: 825 pictures, 804 the same as in SameBoy, at most 39 dots differ while the stone flies. **Simulated** Chromatic chip, without the light part: 105 pictures, at most 10 dots differ outside the lake. Of 73 pictures with the light at the same step, 69 are the same with the lake too. In the other 32 the lamps fade up to 4 refreshes earlier or later |
| The Chromatic's own chip would show the sunset with living water the same way | **Simulated,** without the light part: 463 pictures from sunset into the moonlit night, the same as in SameBoy outside the lake. In the lake at most 97 of 5,120 dots differ, near leaves or the stone |
| The creature of light follows its rule | SameBoy's core against the rule on a PC, 21,000 steps: all 1,024 cells the same after every step. Gambatte, left alone, 1,602 pictures: all the same. **Simulated** Chromatic chip against Gambatte, 546 pictures: 518 the same, the others a refresh apart after a button |
| The sunset in the wind shows the right picture | SameBoy and Gambatte, a whole day and two runs with buttons, more than 8,600 pictures: the same outside the lake. mGBA: at most 20 dots differ there, on leaves. **Simulated** Chromatic chip against Gambatte, 540 pictures: 504 the same, at most 27 dots differ |
| The GB Studio plugin shows the right picture | GB Studio 4.3.3 for Linux, with games built from the plugin. SameBoy, Gambatte, mGBA and binjgb, random buttons for 24,000 refreshes in each: every glowing picture is right in lines 0 to 87, except the one in which a scene ends. The lower part was checked by eye. Another Claude, which hadn't worked on the plugin, also made a game with it from a blank project, following only its page. Not on the simulated chip, not with GB Studio on Windows or a Mac |
| You get the files we got | The lakeside walk, the island, the creature, the sunset in the wind, the lantern scene, the small game and the GB Studio example were built again on a second computer: the same, byte for byte |
| Browser checks for the player, maker and light editor | Earlier Linux tests used Chromium at desktop and phone sizes, WebKit and Firefox 162. Separate keyboard and reduced-motion trials used Chromium on Linux. Physical phones, Safari and Windows remain untested. |
| A C game can use a baked scene | The GBDK example in Gambatte and mGBA, 670 pictures each: every dot right |

**One change after these tests.** [binjgb](https://github.com/binji/binjgb), the emulator inside GB Studio's Play window and on many web pages, showed all of these scenes except the lakeside walk scrambled. Three more
instructions put that right: they write a register again with the value it already has. We compared the cartridges before and after the change, with buttons pressed, and 0 dots differ:

- 11 cartridges for 2,000 refreshes each, in SameBoy, Gambatte and mGBA.
- Eight of them on the **simulated** Chromatic chip, 546 pictures from about their first second: lanterns, pond, lake, all three sunsets, island, creature.

So the counts above, made before the change, still stand for the cartridges here. In binjgb the lanterns match SameBoy in every dot. In scenes with moving water, and in the creature's, up to about 1,000 of 23,040 dots differ, mostly at the edges of the waves. GB Studio's own player page makes all colors paler,
because it copies an old screen.

Emulators that don't change colors in the middle of a picture, Goomba Color among them, can't show these scenes.

## The live light

### Has it run on a real Chromatic?

**Yes, on one console so far.** Three times with a game built into the chip, and twice with [a game on a cartridge](#has-it-run-from-a-real-cartridge). On 24 December 2026, [`light-demo-4.fs`](chip/README.md#how-the-file-was-built) was loaded into a
ModRetro Chromatic's temporary memory with no cartridge in. The game, the screen and the buttons worked, and the light glowed: moonlight across the
sky, a tree trunk blocking it, fireflies lighting the path. That comes from the owner and from stills of a video they took.

- **The colors matched by eye, not by measurement.** The owner saw a purple dusk sky on the console, as in the emulator. Phone videos of it look bluer.
- **Not known yet:** how it runs for hours, whether it flickers, and whether every console takes it.
- `light-demo-11.fs` was loaded the same day with [the script](chromatic/try-the-light.sh). It had a 90-second night by the lake inside and nothing else changed. Its owner watched the night on the console, with the sun, the moon and the meteor. Nobody looked for flicker, compared the sound or measured anything.
- [`light-demo-12.fs`](chromatic/README.md), the file in the download, was loaded later that day, with openFPGALoader directly and not with the script. It differs from the other two only in the game inside, a night of 30 seconds. Its owner watched it on the console and [filmed it](media/on-a-real-chromatic.mp4). Nobody measured anything.
- `light-demo-4.fs` was the third file tried. The first two ran the game but nothing glowed. [What was wrong](chip/README.md#two-faults-only-the-console-could-show).

[One film](media/on-a-real-chromatic.mp4) shows the light on the real console. Every other picture and film of it here comes from an emulator or a simulation.

### Has it run from a real cartridge?

**Yes, two games, once each, on the same console.** On the evening of 29 December 2026 the kit's example garden ran from a rewritable ModRetro cartridge with the live light on. Later that night a full homebrew game did too.
The chip file was the same experimental one both times, loaded into the console's temporary memory. It takes its game from the cartridge slot.

**The kit's garden**

- **What was seen:** in a photo, the pool of light around the lamp and the shadows are in the same places as in the simulated picture. In a video of 18 seconds, the lamp's light and shadows go out and come back,
  the gardener's lantern and the firefly give their own small lights, and night and day change. Nobody measured anything. The photo and video aren't published here.
- **The first try didn't glow.** The console dropped off USB for a second and went back to its normal chip, so the garden ran without the light. We haven't proven why. The second try worked.
- **Afterwards** the console was back to normal, and the same cartridge still played without the light. The owner felt no warmth.
- **The game** was `garden.gbc` as it was in [Lamplit 1.0](https://github.com/locke-explorations/lamplit/tree/v1.0/kit/example/rgbds). It is 32 KB, with no save and no bank switching.

**A full homebrew game**

- **The game** is 4 MB, with bank switching, double speed and a 32 KB save. It isn't public, so we don't name it or show it here.
- **What was seen:** the light glowed in a scene that uses it. The game also tints its own colors, so we compared seven stills from the owner's video with the emulator's pictures of the same moments, with the light on and off.
  Five of them follow the lit pictures: the sky is brightest around the light and fades to the sides. In the clearest one, the middle of the sky is 1.34 times as bright as the average. The emulator has 1.43 with the light and 1.05 without. The other two show little either way. A phone camera adds some glow of its own, so these numbers are rough.
- **Without the cable:** the owner pulled out USB while the game ran, and reported that the glow stayed, on batteries. That isn't in the video.
- **Afterwards** the console was back to normal, and the game played without the light.
- **In simulation first:** two scenes ran through a simulated slot built like [the one here](chip/sim/slot/README.md): 3,668 lit pictures, 0 wrong pixels. Two saves came out the same as in the emulator. Nobody else can repeat these runs, because the game isn't public.

**Both times**

- **The chip file** was built with `--with-light-cart`. The changes it was made from are in [`chip/patch`](chip/patch), but nobody has built the file again from there. It isn't published, so please [don't load one you built](chip/README.md#please-dont).
- **No engineer has reviewed** this build.
- **Not known yet:** saving on the console with this chip file, sound, longer play, other cartridges, another console, and whether someone else can repeat it.

| What we say | How it was checked | On a real Chromatic |
|---|---|---|
| Light spreads, mixes and is blocked | **Simulated and in an emulator** | **Yes, seen on one console** with the built-in game |
| The chip part draws what the reference model says | **Simulated.** [The recorded runs](chip/sim/runs/README.md) include 4,693 checks across five games, one an earlier 90-second night. Four overlapping runs of the 30-second demo add 3,782 checks, covering startup, accelerated play and segments at normal speed. Zero pixel mismatches in 8,475 checks. Repeated moments count more than once. | The owner saw the glow. No pixel comparison on hardware. |
| The emulator shows what the chip would show | **Both sides simulated.** The same 533 pictures of two games from the emulator and from the simulated chip, 0 pixels different. In the live lakeside scenes, which change their light in the middle of a picture, up to 253 of 23,040 pixels differ a little | The dusk sky looked the same by eye. Not measured |
| Time to produce a light picture | **Simulated.** The slowest observed picture took 29.83 ms against a 33.49 ms budget. Memory delays were estimates. | Not measured |
| The whole console design fits with the light added | **Laid out with free tools, without USB.** 76% of the lookup tables and all 56 memory blocks | **Yes,** this is the file that ran |
| It runs fast enough in the chip | **Calculated by the layout tool.** Every timing limit met. The tightest is the Game Boy's own clock, 17.7 MHz where 16.8 is needed | It ran. Not tested for long |
| A cartridge game can use it | **Simulated and in an emulator.** The kit's garden, read through [a simulated cartridge slot](chip/sim/slot/README.md), matched the reference in every lit picture that was compared | **Yes, seen on one console** with the same small garden and with a full homebrew game, once each, and [an experimental chip file](#has-it-run-from-a-real-cartridge) |
| [The script for Macs](chromatic/README.md) checks the file and requests a temporary load | A stand-in for the loader in [28 trials](chromatic/test/trials.sh). The version of 24 December also ran, on Linux, with the real loader (six versions) against a make-believe console, 248 broken loads. It sent only commands for the memory that forgets, and never said DONE by mistake. The version of 25 December did the same with one version of the loader | An earlier script loaded `light-demo-11.fs` from a Mac onto one Chromatic. The owner loaded `light-demo-12.fs` directly with openFPGALoader. The current script has no recorded console trial. |
| The editor's "Light it for me", moving lights and the five kit scenes | **Emulator,** on Linux in Chromium. The scenes were built with GBDK 4.5.0 and RGBDS 1.0.4 and compared with the editor. The guess is only a guess: check what it marked | Not tested |
| The command line starts, builds, follows and packs a game | **On Linux only,** with real builds in both toolkits. Not on a Mac or Windows, also not `build.bat` | Not tested |
| An evening can pass while a game runs | **Emulator.** The kit's garden in both toolkits against the editor's preview. The first line of each band in a sky differs by up to 17 of 255 | Not tested |
| The scenes don't flash more than three times a second by themselves | **Our own estimate** of the limit in WCAG 2.3.1, on emulator pictures up to five times the console's size. Not a certified test. Quick presses of A or Select can go past it | Not measured |
| An unchanged game can get a night | **Emulator.** [uCity](https://codeberg.org/SkyLyrac/ucity), not altered, with a table given from outside | Not tested |
