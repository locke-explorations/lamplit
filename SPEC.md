# The light extension for the Game Boy Color, format 1

For people who write emulators, FPGA cores or tools. If you only want to light your game, the [kit](kit/README.md) does all of this for you, and [the short version](kit/TABLE.md) is one page.

A Game Boy Color with this extension takes a small table from the game: how much each palette color glows, and how much it blocks light. From that and the picture itself it works out light that spreads, mixes and casts soft shadows, and shows the lit picture.
A game that doesn't use the extension looks exactly as before.

| Implementation | Where to look |
|---|---|
| **Exists in** | [A design for the ModRetro Chromatic](chip/README.md) that has run on one console, [a patch for SameBoy 1.0.5](emulator/README.md) and [a web build of it](emulator/core/README.md) |
| **Reference code** | [`emulator/core/light.c`](emulator/core/light.c) and [`light.h`](emulator/core/light.h): plain C99, about 500 lines, no dependencies, and only integers once its tables are made. MIT, and so is this page |
| **Reference for hardware** | [`chip/engine/light_engine.v`](chip/engine/light_engine.v), GPL-3.0 |
| **Status** | Format 1 won't change. Anything that needs another table gets another number in `$FF79` |

Where this page and `light.c` disagree, `light.c` counts. Please tell us.

## 1. Registers

Both are there on Game Boy Color models only, whether the game runs in color mode or as an original Game Boy game. On every other model they behave like any unused address.

| Address | Write | Read |
|---|---|---|
| `$FF78` | The table address for the next byte | Always `$4C`, not the address |
| `$FF79` | One byte for the table. Then the address goes up by one, from `$FF` to `$00` | Always `$01`, the format |

- A write to `$FF79` with the address outside `$40` to `$C3` changes nothing, but the address still goes up.
- The table can't be read back.
- Writes work at any moment, in every PPU mode, and with the LCD off. No waiting is needed between two writes, also in double speed. (The chip stores a mark at most 5 of its 67 MHz clocks later. Two writes can't be closer than 32 of them.)
- Without the extension `$FF78` reads `$FF` on a Game Boy Color. **That is the test a game makes:** `$4C` means the light is there. Then `$FF79` has to read `$01`, or it is a later format that takes another table.

## 2. The table

| Table address | What |
|---|---|
| `$40` to `$7F` | Second set of marks, in the order of the first |
| `$80` to `$9F` | First set, background: palette × 4 + color |
| `$A0` to `$BF` | First set, sprites: palette × 4 + color |
| `$C0`, `$C1`, `$C2` | Ambient light: red, green, blue. 255 is full daylight, 0 is none |
| `$C3` | Bit 0: light on. Bit 1: use the second set. Write the other bits as 0 |

**A mark** is one byte.

| Bits | Name | Meaning |
|---|---|---|
| 7 to 4 | Glow | 0 gives no light. From 1 to 15, two steps double the light |
| 3 to 0 | Cover | 0 lets all light through, 14 lets 1 of 128 through, and 15 lets none through (only when glow > 0, since `$0F` is plain). A quarter of a cell lets `round(128 × ((16 − cover) / 16)^2.4)` of 128 through |
| `$0F` | Plain | A special case. The color shows as it is, and neither gives, blocks nor receives light. For text and menus |

A color that glows is always shown at full brightness or above, whatever light falls on it.

**A table file** (`.table`) is these bytes in order, without a header: 132 bytes from `$40`, or 68 bytes from `$80`. With 68, the second set is all 0.

## 3. What belongs to a pixel

The PPU hands over 23,040 pixels a picture, each with two things:

- **its color,** 15 bits, straight from palette memory, before any color correction;
- **its label,** 7 bits: which palette entry it came from.

| Label bits | What |
|---|---|
| 0 and 1 | The color number, 0 to 3 |
| 2 to 4 | The palette, 0 to 7 |
| 5 | 1 for a sprite, 0 for background and window |
| 6 | Bit 4 of the tile's or sprite's attributes |

The mark comes from the second set when label bit 6 **and** bit 1 of `$C3` are both 1, otherwise from the first. It is looked up when the pixel is drawn, so a game can change marks in the middle of a picture.

**Attribute bit 4.** In color mode a Game Boy Color ignores it, for tiles and for sprites, so the extension can use it. An original Game Boy, and a Game Boy Color that runs an original Game Boy game, use it to pick OBP0 or OBP1 for a sprite.
A cartridge for both consoles that uses the second set has to take that into account.

**In an original Game Boy game** on a Game Boy Color, the label holds the color number after BGP, OBP0 or OBP1, and the palette that the console chose for it.

## 4. From the picture to the light

All numbers are integers. 1024 stands for full light. The exact roundings are in `light.c`; this is the outline.

1. **Cells.** 2×2 pixels make a cell, 80×72 of them. Each pixel adds its color, made linear (`round(255 × (c / 31)^2.2)`), times its glow. The four values for how much light passes are averaged.
2. **Soften** the emitted light of the cells a little: a 3×3 filter with the weights 1, 2, 1. Cover is kept as it is.
3. **Gather light from four sides** with [Holographic Radiance Cascades](https://arxiv.org/abs/2505.02041), six levels, for red, green and blue. Light travels in straight lines, gets weaker through cover, and doesn't bounce. Outside the screen it's dark.
4. **Soften** the sum of the four sides the same way and divide by 4.
5. **Put it on the picture.** For each pixel, light from the four nearest cells (weights 9, 3, 3, 1 of 16), plus ambient × 4, plus 1024 if the pixel itself glows. That goes through a brightness curve (exponent 1 / 2.2) and is multiplied with the pixel's color.
   A fixed 2×2 pattern spreads the rounding.

**What comes out is 6 bits for each of red, green and blue,** 0 to 63. Color correction comes after that. While the light is off, a 5-bit color `c` comes out as `c × 2 + (c >> 4)`.

## 5. Timing

| Timing | Observed behavior |
|---|---|
| **When the chip starts** | At line 0, not at the start of vertical blank. If the last light picture is finished, it goes on show then. If the light is on, work on the next one starts with the picture that has just been drawn |
| **How long one takes** | 29.76 ms in simulation, 124,823 clocks of 4,194,304 Hz. So a new light picture is ready every second frame, and an emulator should wait that long too |
| **How far behind** | The light on the screen is 3 to 4 pictures old, 50 to 67 ms. Colors and marks aren't: they belong to the pixel on show |
| **Ambient and `$C3`** | Count from the next pixel that is drawn |
| **Switching on during vertical blank** | Works on the picture just shown, because the start is at line 0 |
| **LCD off** | The light goes on at the same pace, one step for each 70,224 clocks, with a white picture. It falls in with the LCD again one picture after the LCD is on. The first picture after switching on, which a console doesn't show, isn't used |

## 6. Power-on, reset and saved states

| State | The chip | What an emulator should do |
|---|---|---|
| **Address in `$FF78`, bits 0 and 1 of `$C3`** | 0 at power-on and after a reset. The light is off | The same |
| **Marks and ambient** | 0 at power-on. **A reset doesn't clear the marks.** In the chip file of Lamplit 1.0 it doesn't clear ambient either | 0 at power-on. The reference also clears them at a reset |
| **Saved states** | Not there | Keep the 132 bytes and the address. The light itself builds up again within 4 pictures |

**So a game writes everything before it switches the light on:** all 64 marks `$80` to `$BF`, all three ambient values, then `$C3` last. If it sets bit 1 of `$C3`, also all 64 marks `$40` to `$7F`, before that. Writing 68 bytes from `$80`, or 132 from `$40`, does it in the right order.

## 7. Where the extension isn't there

- `$FF78` reads `$FF`, and writes to both addresses do nothing on a Game Boy Color. The kit's code looks before it writes, and otherwise keeps its hands off.
- Attribute bit 4 is ignored in color mode, so tiles and sprites marked for the second set look normal.
- With the light on, a game loads its **daytime** colors, because the light does the darkening. Without the extension it should load ordinary night colors, or stay in daylight.

## 8. Adding it to an emulator

`light.h` has the whole interface. An emulator calls:

| Call | When |
|---|---|
| `light_write(l, address, value)` | The game writes `$FF79`. Draw the picture up to this moment first, as for palette writes |
| `light_pixel(l, at, color, label)` | For each pixel the PPU puts out |
| `light_vblank(l)` | The picture is finished. `light_picture(l)` is then the lit one |
| `light_next(l, clocks)` | At the start of line 0, with the clocks since the last call |
| `light_blank(l, color)` | Instead of pixels, for a picture while the LCD is off |

It should be a setting that is off by default, for Game Boy Color models only. It's also good to accept a table from outside, so that people can light games that bring none: `GB_set_light_table` in [the SameBoy patch](emulator/sameboy-1.0.5-light.patch) does that, and keeps the game's own writes for later.
One light picture, every second frame, takes about 4 ms in `light.c` on one core of a 2.3 GHz server processor.

## 9. Adding it to an FPGA core

- `light_tap.v` takes pixels, labels and table writes from the Game Boy's clock to the light's. `light_engine.v` does the rest and hands back 18-bit pixels 19 of its clocks later (22 to 23 through `light_tap.v`).
- On the Chromatic both clocks come from one PLL, 16.8 and 67.1 MHz, and the crossing counts on a pixel staying put for 16 fast clocks. With other clocks, check that first.
- It needs room for its working data outside the chip's block memory: on the Chromatic that is the PSRAM, over a 16-bit port with bursts. [`light_checks.sv`](chip/engine/light_checks.sv) shows which promises the design counts on, and stops a simulation that breaks one.
- [Size counts](chip/fit/README.md) of several versions. The multipliers are Gowin's (`MULTALU27X18`, `MULT12X12`). Without `LT_DSP` it uses plain Verilog `*`.
- The source is under the GPL-3.0.

## 10. How to know that yours is right

1. **`light.c` against yours,** or [`uc.h`](chip/engine/uc.h), the chip's bit-exact model. [`emulator/tests/test_light.cpp`](emulator/tests/test_light.cpp) makes up pictures with both sets of marks and compares every pixel.
2. **Pictures from the simulated chip.** [`chip/sim/runs/`](chip/sim/runs/README.md) says how the 533 pictures of two cartridges were compared between chip and emulator.
3. **By eye:** [`scenes/test-garden/glow.gbc`](scenes/test-garden/) should look like it does in [the player](https://locke-explorations.github.io/lamplit/play.html#garden).

One known difference: when a game changes ambient light in the middle of a picture, up to 253 of 23,040 pixels differ a little between our emulator and the simulated chip.

Built something with it, or found a hole in this page? [Open an issue](https://github.com/locke-explorations/lamplit/issues).
