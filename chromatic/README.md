# Try the light on your Chromatic

Real light on your own console, in about five minutes. Nothing is installed on the console, and the light is gone when the power is.

**Know this first:**

- **It runs its own small demo for now.** Playing your cartridges comes next.
- **Games don't glow by themselves.** Each game has to say where its lights are.
- **The light has run on one Chromatic so far,** ours, on 24 December 2026, the last time with exactly this file. Yours could be the second.
- **An AI made it,** and no chip engineer has checked it.
- **It's unofficial.** ModRetro didn't make it and doesn't support it. You try it at your own risk.
- **You need a Mac,** a USB cable that carries data, and one free tool, installed once: with [Homebrew](https://brew.sh), open Terminal and type `brew install openfpgaloader`.

**To undo it at any time:** switch the console off, **unplug the USB cable**, wait a few seconds, switch it on.

## Five steps

**[Download lamplit-chromatic.zip](https://github.com/locke-explorations/lamplit/raw/0ca1b4f039373a43590ad24199df372d9fb854d1/chromatic/lamplit-chromatic.zip)** (0.7 MB) and open it.

**1. Switch off, then remove the cartridge.** With one in, its game and its save may be lost.

<img src="steps/1.png" width="480" alt="The console, switched off, with the cartridge being pulled out">

**2. Switch the console on and plug it into your Mac.** Close ModRetro's updater if it is open.

<img src="steps/2.png" width="480" alt="The console, switched on, with a cable to a Mac">

**3. Open Terminal.** Type `sh` and a space, drag `try-the-light.sh` into the window, press Return. If your Mac asks whether Terminal may open the folder, say OK.

<img src="steps/3.png" width="480" alt="A Terminal window. The file try-the-light.sh is dragged into it after the letters sh">

**4. Type `empty`** when it asks about the slot. After the load the screen stays black for about five seconds, then the lake appears. Touch nothing and a whole night passes in 30 seconds. **Select switches the light off and on.**

<img src="steps/4.png" width="480" alt="Terminal asks whether the slot is empty. Then a lake at sunrise is on the console's screen">

**5. Back to normal: switch off, unplug the cable,** wait a few seconds, switch on. With the cable in, the demo can stay. Put a cartridge in only after you have seen the console's normal start-up screen, and switch it off first.

<img src="steps/5.png" width="480" alt="The console, switched off, with the cable pulled out">

The download link always gives the exact .zip that was checked, also when this project changes. To make sure, type `shasum -a 256` and a space, drag the .zip into the window and press Return. It has to say `aab8031d3a4a9470e3ce007dd554e4762b4c0bbc4903210d9f1bc01efa947caa`.

It worked, or it didn't? Please [tell us](https://github.com/locke-explorations/lamplit/issues), with a photo if you can.

**What you see** is one small game built into the chip: [one night by a lake](../scenes/lakeside-night/README.md), with the moon, fireflies, a pink sunrise and a burning meteor that breaks apart over the water. Left and right walk, up and down turn the hour, A stops, B runs the time fast. The console's own menu is off.

## What the script does

[`try-the-light.sh`](try-the-light.sh) is short, so you can read it first. It checks that the chip file is the one that was checked, asks about the slot, looks for the console, loads the file into memory that
forgets without power, and prints the way back. It stops at the first thing that isn't right. It has no command that writes the console's permanent memory. It can't see whether a cartridge is in, and it can't tell a Chromatic from another board with the same chip, so that part is up to you.

It is tried with a stand-in for the loader in [28 trials](test/trials.sh), most of them with some kind of trouble. On 24 December 2026 a second Claude, whose job was to break it, ran it with the real loader against a make-believe console on Linux: 248 broken loads, and it never said DONE by mistake. The same day it loaded the demo before this one into one Chromatic, ours, from a Mac, and the demo ran.

On 25 December 2026 it changed: it asks a stuck loader to stop before it ends it by force, it says so when a computer has no checksum tool, and the name of a temporary folder can't look like an error any more. That version has been through the trials, but not yet to a console. The second Claude ran it against the make-believe console again: 248 broken loads, and it never said DONE by mistake. The commands it gives the loader are the same.

## By hand, or without a Mac

- **Linux:** the script runs there too, but nobody has tried it with a console. You may need a USB rule for device `33aa:0120`.
- **Windows:** nobody has tried. The script doesn't run there.
- **Any of them, in one minute:** [this test page](https://locke-explorations.github.io/lamplit/chromatic/usb-test.html) for Chrome and Edge only reads the name of the console's chip. Your result, good or bad, tells us if the demo can one day be loaded from a web page.
- You need [openFPGALoader](https://github.com/trabucayre/openFPGALoader), a version that knows the `gwu2x` cable. We used 1.2.0.

1. Switch off, then remove the cartridge. Switch the console on and plug it in.
2. `shasum -a 256 light-demo-12.fs` has to say `c5159aaf19092a0bad14cc00394d38c6aca33c78ac5631c90317d3b4ecef968e`. If it doesn't, don't load the file.
3. `openFPGALoader --cable gwu2x --detect` should name a `GW5A-25`. If it doesn't, stop: check the switch and the cable.
4. `openFPGALoader --cable gwu2x --write-sram light-demo-12.fs`

**Never use `--write-flash`, and never use a tool that says "flash" or "install" with this file.** Those write the console's permanent memory. The demo has no USB of
its own, so you couldn't count on ModRetro's updater afterwards.

## If it doesn't work

- **The game runs but nothing glows:** hold Start and take a photo of the [squares](../chip/README.md#the-squares-on-the-screen). They show how far the light got.
- **Garbled screen, or black for more than ten seconds:** go back to normal, step 5. Please don't keep trying.
- **The demo is still there after step 5:** the cable was still in. Do the step again.
- **"I can't find the console":** some USB cables only charge. Try another one, and check that the console is on.
- **You wrote it to permanent memory by mistake:** ModRetro publishes [its own chip file and the command to write it back](https://github.com/ModRetro/oss-chromatic-console-fpga). A
  separate chip handles that connection, so it should work whatever is installed. Nobody here has had to try it.

## What was checked, and what we don't know

Claude, an AI, checked the finished file twice, the second time in a review kept apart from the work that built it. It is the [first file that glowed](../chip/README.md#how-the-file-was-built) with another game inside: only the start contents of the game's memory differ, no setting and no wire. No engineer has reviewed it, and nothing was measured on
the console's pins.

**In the finished file, or in a simulation of the finished chip.** That simulation was made with the first file. It covers only the start, up to 0.15 seconds, before the game inside begins. The running game was
simulated from the source: one whole loop, in fast motion and at its own pace, 3,782 pictures, 0 with a wrong pixel. Then it was watched on the console.

- It can drive 82 pins. In ModRetro's own published source (v18.14) each of them goes the same way, an output there too or two-way in both. None of them belongs to the flash memory. This compares directions, not drive strength.
- The demo logic keeps cartridge power and shifter enable off after reset, whatever the game inside does: in the finished layout both lines are fixed at 0. That doesn't make the slot dead: we don't know how an older board powers it, and some pins are held low, not floating. So the cartridge has to be out.
- The charger gets the same register values as in ModRetro's v18.14. That isn't the same charging behavior: on a revised board this demo always asks for the lower nominal setting and doesn't read the temperature sensor. How it charges wasn't measured.
- In four simulated starts of the first file, of 60, 100, 150 and 150 thousandths of a second, the chip and the extra memory didn't drive the same wires at the same time. That is all those runs show. They say nothing about the running game or another file.
- Every lookup table, flip-flop, multiplier and memory block in the file is what the layout asks for, and so are the 185,652 wires that have a switch in the file. The other 16,264 have none there, so the file can't confirm them. About half of these are the fixed link from a lookup table to the flip-flop beside it.

**Concluded from documents and source code, not tested:**

- Loading this way touches only memory that forgets without power.
- The speed limits are the layout tool's own estimate, the tightest with 5% to spare.

**Not known:**

- Which of the two board versions ModRetro has published it ran on. The design is made for both, and both were simulated.
- How it behaves over hours, heat, battery life, and other consoles. Going back to normal was done once, after an earlier test file loaded the same way.
- Whether the colors are exact. By eye the dusk sky was purple, as in the emulator.

## In this folder

| File | What |
|---|---|
| `lamplit-chromatic.zip` | The small download: the script, the chip file, the steps as text, the licenses. `download.py` packs it |
| `try-the-light.sh` | The script |
| `test/` | The trials of the script, about 45 seconds, and `wording.py`, which checks that the switch-off steps are in the text of the guide, the script and the download. Neither needs a console |
| `light-demo-12.fs` | The file for the console's chip. [How it was built](../chip/README.md#how-the-file-was-built) |
| `SHA256SUMS` | Its checksum |
| `NOTICES.md` | Licenses of the parts inside |
