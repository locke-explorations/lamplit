# The light table

What the [kit](README.md) does underneath. You only need this if you want to hand over the table yourself.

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
| `$40` to `$7F` | The second set of marks, in the same order. For tiles and sprites with attribute bit 4 set, which a Game Boy Color ignores |

**A mark** is one byte. The high 4 bits say how much the color glows, the low 4 bits how much it blocks light. `$0F` means *plain*:
the color shows as it is, and neither gives, blocks nor receives light. Use it for menus and text.

A game that needs one set of marks writes 68 bytes from `$80`:

```asm
    ldh a, [$FF78]
    cp $4C              ; is the light part there?
    jr nz, .ordinary    ; no: keep your normal night colors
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

With the light on, load your **daytime** colors: the light does the darkening. [`scenes/test-garden/glow.asm`](../scenes/test-garden/glow.asm) is a full
example in assembly, [`scenes/lakeside/`](../scenes/lakeside/README.md) one in C.

## What it can't do

- Light belongs to palette colors. If a lamp and a white wall share one, both glow, unless you put the lamp's tiles or sprites in the
  second set of marks.
- Status bars and menus go dark too, unless their colors are marked plain. Those colors then stay plain wherever else they are used.
- Light is worked out on an 80×72 grid. It is three to four pictures behind the game, 50 to 67 ms.
