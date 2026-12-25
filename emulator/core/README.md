# The light as a library

- `lightcore.js`: a Game Boy Color with the light part, for web pages and tools.
- `light.h`, `light.c`: the light alone in plain C99, for any other emulator or tool.

Both follow [the specification](../../SPEC.md). [`kit/TABLE.md`](../../kit/TABLE.md) is its short version.

## lightcore.js

One classic script, about 310 KB, with the compiled emulator inside as text. No other files, works from `file://`.
In Node: `require('./lightcore.js')`. Needs WebAssembly SIMD: Chrome 91, Firefox 89, Safari 16.4 or later.

```html
<canvas id="c" width="160" height="144"></canvas>
<script src="lightcore.js"></script>
<script>
createLightCore().then(core => {
  const gb = core({light: true})          // light: false is an ordinary Game Boy Color
  gb.load(romBytes)                       // Uint8Array of the .gbc file
  gb.setKeys(core.A | core.RIGHT)         // RIGHT LEFT UP DOWN A B SELECT START, 0 = nothing held
  gb.frame()                              // runs to the end of the next picture (59.7 a second)
  c.getContext('2d').putImageData(new ImageData(gb.lit(), 160, 144), 0, 0)
})
</script>
```

| Call | Gives |
|---|---|
| `load(bytes)`, `reset()`, `free()` | `load(bytes, seed)` with the same number starts two consoles from the same leftovers in memory |
| `setKeys(mask)`, `frame()` | `frame()` returns 0 for a picture, 1 or 2 while the screen is off, 3 when the screen keeps the picture it had |
| `lit()` | what the console shows, RGBA, 160x144 |
| `screen()` | the same without a copy. Good until the next call |
| `plain()` | the same picture without the light, RGBA |
| `pixels()`, `labels()` | 15-bit colors, and the palette color each pixel came from: background palette * 4 + color, plus 32 for a sprite, plus 64 if attribute bit 4 is set |
| `palettes()` | the 64 colors in palette memory, 15 bits each: background, then sprites |
| `getTable()` | the table in use, 132 bytes, addresses 40 to C3 |
| `setTable(bytes)` | replaces the game's own table. 132 or 68 bytes |
| `setTable(null)` | gives the table back to the game. What it wrote meanwhile was kept |
| `relight()` | the picture on show again with the present table and the light settled, RGBA. The game does not move on |
| `core.render(colors, labels, table)` | the light alone, without a console: 160x144 15-bit colors, 160x144 labels and a table in, RGBA with the light settled out |
| `memory(name)` | copies of `vram` (both banks), `io`, `oam`, `backgroundPalettes`, `spritePalettes`, `rom` |
| `vram(bank, address)`, `io(address)` | one byte, such as `vram(1, 0x9800)`, `io(0xff40)` |
| `isLit()` | false while the light is switched off |
| `sound()` | samples since the last call: left, right, left, ... at 48000 a second |
| `saveState()`, `loadState(bytes)`, `battery()`, `setBattery(bytes)` | |

## light.c

`light.h` explains the calls a host needs. `light_next()` belongs at line 0, not at the start of vertical blank: that is where the chip
starts its light.
