# What may come next

Plans, not promises. Nothing on this page is built, and nothing here has a date. Each plan names its first small test and what would end it.
Want to take one on, or tell us why it can't work? The issues are linked.

## 1. Your own games with live light, over the USB cable

**Today** the Chromatic file runs one game that is built in.
**The goal:** pick any `.gbc` file, such as one you lit with [the editor](kit/README.md), and play it on the console with nothing in the slot.

Most of this exists. [ChromatiX](https://github.com/enjoy-digital/chromatix), which our chip design is built on, has a *virtual cartridge*: the computer puts a game of up to 3.5 MB into the console's
memory chip, and the Game Boy reads it from there. We read its source next to ours. Four things are in the way:

| In the way | What we found | Way around |
|---|---|---|
| **Its USB needs a permanent install** | ChromatiX says its USB only starts when the design is in the console's permanent memory. We promise never to write there | Send the game through the cable's other half, the programming port that already loads the chip file. The chip has a block for that (`GW_JTAG`), and LiteX can use it |
| **The free tools don't know that block here** | Apicula knows where `GW_JTAG` sits in three other Gowin chips, not in this one | Find it, as was done for the others |
| **Block memory is full** | All 56 blocks are in use. The virtual cartridge's cache needs about three | A smaller cache in lookup tables, if enough are free beside the adders, or three blocks saved elsewhere |
| **Both want the same place** | The light and the virtual cartridge both start at `$400000` in the memory chip | Build the light with `BASE` set to `$200000`. In simulation it then stays between `$200000` and `$380000`, so the two no longer overlap. The files we publish keep `$400000` |

**Steps**

1. **Done, in simulation:** the light and a virtual cartridge share the memory chip, with the cartridge always going first ([`vcart_budget.sh`](chip/engine/vcart_budget.sh)). The light has 33.49 ms for each picture.

   | The cartridge keeps the memory busy | The light needs |
   |---|---|
   | Not at all | 29.71 ms |
   | 1 to 5% of the time | 29.9 to 30.6 ms |
   | 7 to 13% | 31.0 to 32.1 ms |
   | 18% | 33.33 ms, only just in time |
   | 21% | 34.25 ms, too late |

   No dot was wrong in any run that was in time. The traffic is made up at a steady rate. **What a real game asks for has not been measured yet,** and that decides whether this fits.
2. Find `GW_JTAG` in this chip and send one byte through it, in the simulated chip file first.
3. A loader that sends the game, with the same safeguards as [the script](chromatic/README.md#what-the-script-does).
4. The full safety check that every chip file here gets, then one console, with nothing in the slot.

## 2. A loader without Terminal, for Mac, Windows and Linux

Issues [#4](https://github.com/locke-explorations/lamplit/issues/4) and [#3](https://github.com/locke-explorations/lamplit/issues/3).

**Our pick: a web page.** Chrome and Edge can talk to a USB device once you allow it (WebUSB). The loader we use, openFPGALoader, already exists as a build for web pages,
[`@yowasp/openfpgaloader`](https://www.npmjs.com/package/@yowasp/openfpgaloader), and the Chromatic's cable type `gwu2x` works in it with a pretend console.
But it is the whole program, 8 MB with the part that writes permanent memory, and our page must not have that part. So the page gets its own small code, and the package is what we compare it with.

| Requirement | Web page | One program per system |
|---|---|---|
| **To install** | Nothing | A download, and a warning about an unknown developer unless it is signed |
| **Works on** | Chrome and Edge on a computer. Not Safari, Firefox or an iPhone | Any computer |
| **Windows** | Needs a driver that lets a program talk to the device (WinUSB). Not known whether the Chromatic asks for it by itself | The same question |
| **To keep up** | One page | Three builds, two of them signed |

**Steps**

1. The **[browser test](https://locke-explorations.github.io/lamplit/chromatic/usb-test.html)** checks the chip ID without loading the demo.
   The [automated checks](chromatic/test/usb_page.js) use a simulated Chromatic. They compare the six messages in a complete check with what openFPGALoader sends for `--detect`.
   We still need results from a real console on macOS, Windows and Linux.
   **This ends the plan** if Windows needs a driver by hand and a Mac doesn't work either.
2. The temporary load, with everything the script does: check the file's SHA-256, ask about the slot first, stop at the first surprise, show the way back.
   The page must not contain a way to write permanent memory, not even a hidden one.
3. The script's trials with broken loads, repeated for the page.

The script for Macs stays, for people who want to read what they run.

## 3. The next chip file

Collected for the next time a chip file is built. The file in the download stays as it is: it is the one that was checked, and it is known to run.

- Done in the source, not built: the three ambient values start at 0 after a reset, like the light's switch. In the file in the download they keep what they had. No game here notices, because all of them write the values first.
- Done in the source, not built: the link to the Game Boy core takes over a pixel only when it is new, instead of all the time, and holds back a pixel by one memory clock if clock jitter would place two pixels less than 16 clocks apart.
- Done in the source, not built: reset takes precedence over a simultaneous mark write, mark writes wait past `ph[0]` to avoid a same-address read/write collision on Gowin block RAM (`acr`), the first frames before a finished light picture is swapped in read zero instead of uninitialized PSRAM, and `MULTALU27X18` sets `.C_SEL(1'b1)` explicitly (with `LT_NO_DSP` able to disable the Gowin DSP path).
- Done in the source, not built: the memory test ends at the first wrong word instead of reading everything. What makes a failed test start again and again in the file in the download is still not found: in simulation the older source ended after one pass too.
- Done in the source, not built: a write to a cartridge no longer gets a second, unwanted write when HBlank DMA starts at the same moment. [How it was simulated](chip/sim/slot/README.md). The file in the download has no cartridge and isn't affected.
- Tried on one console: a build that takes its game from the cartridge slot (`--with-light-cart`). [It glowed](TESTED.md#has-it-run-from-a-real-cartridge) with a small game and with a full one, once each. Next come saving, longer play, an engineer's review and a second console. There is no such file here to load.
- Every new file gets the full safety check before it goes near a console, and its own checksum.

## 4. The light in more emulators and other consoles

[SPEC.md](SPEC.md) describes the light for people who work on SameBoy, Mesen, BGB, MiSTer, the Analogue Pocket or anything else, and [`light.c`](emulator/core/light.c) is ready to use under the MIT license.
None of these projects has agreed to anything. [Tell us](https://github.com/locke-explorations/lamplit/issues) if you work on one.

- **Emulators:** about 500 lines of C and five calls. Our patch for SameBoy shows where they go.
- **Other FPGA consoles:** the light fits a Gowin GW5A-25 next to a whole Game Boy. On another chip the multipliers and the memory link need work.

## Not planned

- **Light for games that don't say where their lamps are.** The chip can't guess it. [The editor](kit/README.md) makes a table for a game you own, and that is as close as it gets.
- **A permanent install.** A mistake there could keep a console from starting.
