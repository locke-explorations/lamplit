# The light table

What the [kit](README.md) does underneath. You only need this if you want to hand over the table yourself.
[SPEC.md](../SPEC.md) has every detail, for people who write emulators or chip designs.

Two registers, both unused on an ordinary Game Boy Color, where they read `$FF`:

| Address | Write | Read |
|---|---|---|
| `$FF78` | Which table address comes next. It goes up by one after every write to `$FF79` | `$4C` when the light part is there |
| `$FF79` | The byte | `$01`, the number of this table format |

| Table address | What it holds |
|---|---|
| `$80` to `$9F` | One mark for each background color (palette × 4 + color) |
| `$A0` to `$BF` | One mark for each sprite color |
| `$C0`, `$C1`, `$C2` | Red, green and blue of the light that is everywhere, such as moonlight. 255 is full daylight |
| `$C3` | Bit 0: light on. Bit 1: use the second set of marks |
| `$40` to `$7F` | The second set of marks, in the same order. For tiles and sprites with attribute bit 4 set |

**A mark** is one byte. The high 4 bits say how much the color glows, the low 4 bits how much it blocks light. `$0F` means *plain*:
the color shows as it is, and neither gives, blocks nor receives light. Use it for menus and text.

A game that needs one set of marks writes 68 bytes from `$80`:

```asm
    ldh a, [$FF78]
    cp $4C              ; is the light part there?
    jr nz, .ordinary    ; no: keep your normal night colors and write nothing
    ldh a, [$FF79]
    cp $01              ; format 1?
    jr nz, .ordinary    ; no: leave it alone and write nothing
    ld a, $C3
    ldh [$FF78], a
    xor a               ; clear bits 0 and 1 before staging a one-set table
    ldh [$FF79], a
    ld a, $80           ; the first set of marks, then ambient light, then the switch
    ldh [$FF78], a
    ld hl, LightTable
    ld b, 68
.next
    ld a, [hl+]
    ldh [$FF79], a
    dec b
    jr nz, .next
.ordinary
```

**Three rules**

- **Check both registers and write nothing otherwise.** Confirm `$FF78 == $4C`, and only then read `$FF79 == $01` (format 1). On an ordinary Game Boy Color (`$FF`) or a future format (`$02` and up), make zero writes to `$FF78` or `$FF79`.
- **Write everything before you switch the light on:** all 64 marks from `$80` to `$BF`, the three ambient values, and `$C3` last. The console may not clear the marks and ambient values at a reset,
  so whatever you leave out may still hold what the last game wrote. The loop above has the right order. If you use the second set, write `$40` to `$7F` before that too. While staging a 132-byte table, `light_set` and `LightSet` first write `target_ctrl & $02` to `$C3` (turning bit 0 off while keeping bit 1 of the target table so two-set transitions don't drop bit 1); `light_set_one` and `LightSetOne` first write `$00` to `$C3`.
- **No waiting between two writes,** in double speed either. The chip needs at most 5 of its clocks for a mark, and two writes are at least 32 apart.
- **Attribute bit 4 is free only in a Game Boy Color game.** There the console ignores it, for tiles and sprites. An original Game Boy, and a Game Boy Color that runs an original Game Boy game,
  use it to choose between a sprite's two palettes (OBP0 and OBP1). So take care with it in a cartridge that runs on both.

With the light on, load your **daytime** colors: the light does the darkening. [`scenes/test-garden/glow.asm`](../scenes/test-garden/glow.asm) is a full
example in assembly, [`scenes/lakeside/`](../scenes/lakeside/README.md) one in C.

## Using a binary table in RGBDS

The editor's `my_light.inc` already works with `LightSet`. To save a binary table, choose
**Other files → Save a .table file**. **Save night colors** produces a separate fallback palette.
Both [table sizes](../SPEC.md) end at `$C3`.

| File | Starts at | Second set of marks |
|---|---|---|
| 132 bytes | `$40` | First 64 bytes of the file |
| 68 bytes | `$80` | Implicitly all zero |

The kit's `LightSet` and `light_set` always read **132 bytes**. Pointing either at a 68-byte file
would put its marks in the wrong set and read 64 bytes past the end.

With RGBDS 1.0.1, copy [light_table.inc](rgbds/light_table.inc) alongside `light.inc`. In the
[kit example](README.md), keep `INCLUDE "light.inc"` and replace `INCLUDE "my_light.inc"` with this block.

```asm
INCLUDE "light_table.inc"
PUSHS
SECTION "My light table", ROM0
my_light::
    LightTableFile "my_light.table"
POPS
```

Keep `ld hl, my_light` and `call LightSet`. In the Makefile, replace the `my_light.inc` dependency with
`light_table.inc my_light.table`. Run RGBDS from the folder containing the table or add its directory
with `-I`. Use simple names without spaces or `#` for Make dependencies. Reserve `-MG` for dependency discovery.

The macro checks the size at assembly time, adds 64 zero bytes
**before** a short file and leaves every supplied byte unchanged. Both forms use 132 bytes in ROM.
The table carries no tile or sprite attributes. Keep any `LIGHT_SECOND` edits in the game.

If you write 68 bytes directly as in the loop above, keep bit 1 of `$C3` clear or initialize the
second set first. The kit provides `light_set_one` / `LightSetOne` for 68-byte tables (clearing bits 0
and 1 before staging `$80` to `$C3`) and `light_control` / `LightControl` for switching `$C3` without
changing which set is active:

| Constant | Value | Meaning |
|---|---|---|
| `LIGHT_OFF_ONE` | `$00` | Light off, first set only |
| `LIGHT_ON_ONE` | `$01` | Light on, first set only |
| `LIGHT_OFF_TWO` | `$02` | Light off, keep second set enabled (pause a two-set scene) |
| `LIGHT_ON_TWO` (`LIGHT_ON`) | `$03` | Light on, second set enabled |

For compatibility with v1.0, `LightOff` / `light_off()` write `$00` and `LightOn` / `light_on()`
write `$03`. To pause and resume a two-set scene without clearing bit 1, use
`light_control(LIGHT_OFF_TWO)` / `ld a, LIGHT_OFF_TWO; call LightControl` and resume with `LIGHT_ON_TWO`.
For a one-set scene, resume with `LIGHT_ON_ONE` instead of `LightOn` / `light_on()`, or marked tiles
and sprites will start using the second set.

Run `python3 kit/rgbds/test_table.py` from the top folder with RGBDS on your path, and
`python3 kit/test_lifecycle.py` to run the developer lifecycle checks.

## What it can't do

- Light belongs to palette colors. If a lamp and a white wall share one, both glow, unless you put the lamp's tiles or sprites in the
  second set of marks.
- Status bars and menus go dark too, unless their colors are marked plain. Those colors then stay plain wherever else they are used.
- Light is worked out on an 80×72 grid. It is three to four pictures behind the game, 50 to 67 ms.
