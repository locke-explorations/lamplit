# Live-Light Table Presets

Six ready-to-use, MIT-licensed `.table` templates for Lamplit 2.0 (format 1), verified against [`emulator/core/light.c`](../../emulator/core/light.c) under ASan and UBSan. See [`SPEC.md`](../../SPEC.md) and [`kit/TABLE.md`](../TABLE.md) for the full byte layout.

## Preset overview

| Preset | File | Size | `$C3` | Ambient RGB | Emitters (glow) | Occluders (cover) | Plain `$0F` HUD | Load API |
|---|---|---:|---:|---|---|---|---|---|
| **Dungeon Torches** | [`dungeon-torches.table`](dungeon-torches.table) | 132 B | `$03` | `12, 10, 18` | BG2 sconce (`8, 12`), BG5 lava (`7, 11`), OBJ1 torches (`8, 11, 13`), OBJ2 spells (`7, 10, 14`), OBJ5 lantern (`6, 9, 12`); 2nd-set BG0 runes (`7, 11`), OBJ0 hero torch (`9, 12`) | BG1 stone walls (`9, 11, 12`), BG4 wood (`5, 8, 10`), BG6 rubble (`2, 4, 7`) | BG7, OBJ7 (both sets); 2nd-set BG3 option | `LightSet` / `light_set` |
| **Moonlit Garden** | [`moonlit-garden.table`](moonlit-garden.table) | 132 B | `$03` | `14, 22, 48` | BG3 pond (`1, 3`), BG5 lanterns (`9, 12`), OBJ1 fireflies (`6, 9, 12`), OBJ2 carried lantern (`8, 11, 13`), OBJ4 wisps (`5, 8, 11`); 2nd-set BG0 moss (`5, 8`), BG4 blooms (`6, 9`) | BG1 foliage soft cover (`3, 4, 6`), BG2 trunk hard cover (`6, 10, 12`), BG4 petals (`2, 3, 5`), BG6 fence (`3, 5, 8`) | BG7, OBJ7 (both sets); 2nd-set BG3 option | `LightSet` / `light_set` |
| **Fireworks Night** | [`fireworks-night.table`](fireworks-night.table) | 68 B | `$01` | `4, 6, 16` | BG3 water (`2, 4, 6`), BG4 lanterns (`7, 10`), BG5 bursts (`6, 9, 12`), BG6 flash (`8, 12, 15`), OBJ0–OBJ2 shells (`6..15`), OBJ3/OBJ6 sparks (`6..12`) | BG1 rooftops silhouette (`6, 8, 10`), BG2 hills (`4, 7, 10`), OBJ4 props (`6, 8, 10`), OBJ5 crowd (`5, 10`) | BG7, OBJ7 (caption bar) | `LightSetOne` / `light_set_one` |
| **Cyber Neon City** | [`cyber-neon-city.table`](cyber-neon-city.table) | 132 B | `$03` | `14, 12, 34` | BG5 streetlamps (`8, 12`), OBJ1 headlights (`9, 13`), OBJ2 drones (`8, 12`), OBJ3 rain (`4, 7, 10`); 2nd-set BG1 windows (glow `9` with cover `0`, glow `12` with cover `1`), BG2 neon billboards (glow `10` with cover `0`, glow `14` with cover `1`), BG3 alley neon (`8, 13`) | BG1 walls (`8, 11, 12`), BG2 frames (`6, 10, 13`), BG3 brick (`7, 10, 12`), BG6 pillars (`8, 10, 12`), OBJ5 barricades (`8, 10, 12`) | BG7, OBJ7 (both sets); 2nd-set BG4 option | `LightSet` / `light_set` |
| **Sunset Shore** | [`sunset-shore.table`](sunset-shore.table) | 68 B | `$01` | `128, 72, 42` | BG1 low sun (`5, 9, 14`), BG2 wave glints (`4, 8`), BG3 wet sand (`2, 5`), BG6 beacon (`10`), OBJ1 spray (`4, 7, 10`), OBJ3 buoy (`8, 11`), OBJ5 campfire (`7, 10, 13`) | BG4 soft cliffs (`4, 6, 8`), BG5 palms (`2, 4, 6`), OBJ4 rocks (`4, 6, 9`) | BG7, OBJ7 | `LightSetOne` / `light_set_one` |
| **Candlelit Interior** | [`candlelit-interior.table`](candlelit-interior.table) | 132 B | `$03` | `16, 10, 12` | BG3 hearth (`9, 13`), BG4 glass glint (`2, 4`), BG5 sconces (`8, 11`), OBJ1 candles (`7, 10, 12`), OBJ2 taper (`8, 11, 13`), OBJ3 sparks (`5, 8, 11`), OBJ5 orb (`6, 9, 12`); 2nd-set BG4 moon window (`6, 9`) | BG1 walls (`6, 10, 12`), BG2 furniture (`4, 6, 9`), BG6 pillars (`5, 8, 11`), OBJ4 barrels (`4, 7, 10`) | BG7, OBJ7 (both sets); 2nd-set BG6 dialogue popup | `LightSet` / `light_set` |

## Loading a preset in your game

The kit's `LightSet` and `light_set` take 132 bytes. `LightSetOne` and `light_set_one` take 68. Pick the pair that fits the preset's size.

### 132-byte presets (two-set, `$C3 = $03`)

**RGBDS** (copy [`light_table.inc`](../rgbds/light_table.inc) alongside `light.inc`):

```asm
INCLUDE "light.inc"
INCLUDE "light_table.inc"
SECTION "Preset light", ROM0
DungeonLight::
    LightTableFile "dungeon-torches.table"

; In your init code:
    ld   hl, DungeonLight
    call LightSet
```

**GBDK** (C): turn the file into a header first, then use that.

```sh
node kit/lamplit.js table kit/presets/dungeon-torches.table --to gbdk --name dungeon_light -o dungeon_light.h
```

```c
#include "light.h"
#include "dungeon_light.h" // in one .c file only

void init_lighting(void) {
    light_set(&dungeon_light);
}
```

### 68-byte presets (one-set, `$C3 = $01`)

Do **not** give the 68 bytes to `LightSet` or `light_set`. Both read 132 bytes, so the marks would land in the second set.

**RGBDS:** include the file as it is.

```asm
SECTION "Preset light", ROM0
FireworksLight::
    INCBIN "fireworks-night.table"

; In your init code:
    ld   hl, FireworksLight
    call LightSetOne
```

`LightTableFile "fireworks-night.table"` puts 64 zeros in front, and then `LightSet` works too.

**GBDK** (C): the header from `lamplit.js` always has 132 bytes, so `light_set` takes it, as above. To save the 64 zeros, put the 68 bytes in an array of your own:

```c
#include "light.h"

const uint8_t fireworks_light[68] = {
    /* the 68 bytes of fireworks-night.table */
};

void init_lighting(void) {
    light_set_one(fireworks_light);
}
```

To switch the light off and on again with a one-set table, use `light_control(LIGHT_OFF_ONE)` and `light_control(LIGHT_ON_ONE)`, or `LightControl` with the same values. `light_on()` and `LightOn` write `$03`, which also turns on the second set.

## Using the second set (`LIGHT_SECOND`)

For the four 132-byte presets, tiles and sprites with attribute bit 4 (`$10`, `LIGHT_SECOND`) read from `$40..$7F` instead of `$80..$BF`. In `cyber-neon-city.table`, for example, BG1–BG3 keep their first-set marks dark and blocking so concrete walls cast shadows, while tiles sharing the exact same RGB palettes with `LIGHT_SECOND` set become glowing windows and neon signs.

## Regenerating and verifying

All six `.table` files are generated deterministically from [`presets.json`](presets.json) by [`build_and_verify.py`](build_and_verify.py), which compiles [`verify_presets.c`](verify_presets.c) against [`emulator/core/light.c`](../../emulator/core/light.c) with `-O2 -std=c99 -Wall -Wextra -Werror -fsanitize=address,undefined`. The developer kit has the finished tables only, so run these in the repository:

```sh
python3 kit/presets/build_and_verify.py              # regenerate and verify all 6 presets
python3 kit/presets/build_and_verify.py --verify-only # check existing .table files match presets.json
python3 kit/presets/test_presets.py                   # full test suite + negative controls
```

## License

Everything in `kit/presets/` is licensed under the MIT License. See [`kit/LICENSE`](../LICENSE).
