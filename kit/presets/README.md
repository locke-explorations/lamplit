# Live-Light Table Presets

Six ready-to-use, MIT-licensed `.table` templates for Lamplit 2.0 (format 1), verified against [`emulator/core/light.c`](../../emulator/core/light.c) under ASan and UBSan. See [`SPEC.md`](../../SPEC.md) and [`kit/TABLE.md`](../TABLE.md) for the full byte layout.

## Preset overview

| Preset | File | Size | `$C3` | Ambient RGB | Emitters (glow) | Occluders (cover) | Plain `$0F` HUD | Load API |
|---|---|---:|---:|---|---|---|---|---|
| **Dungeon Torches** | [`dungeon-torches.table`](dungeon-torches.table) | 132 B | `$03` | `12, 10, 18` | BG2 sconce (`8, 12`), BG5 lava (`7, 11`), OBJ1 torches (`8, 11, 13`), OBJ2 spells (`7, 10, 14`), OBJ5 lantern (`6, 9, 12`); 2nd-set BG0 runes (`7, 11`), OBJ0 hero torch (`9, 12`) | BG1 stone walls (`9, 11, 12`), BG4 wood (`5, 8, 10`), BG6 rubble (`2, 4, 7`) | BG7, OBJ7 (both sets); 2nd-set BG3 option | `LightSet` / `light_set` |
| **Moonlit Garden** | [`moonlit-garden.table`](moonlit-garden.table) | 132 B | `$03` | `14, 22, 48` | BG3 pond (`1, 3`), BG5 lanterns (`9, 12`), OBJ1 fireflies (`6, 9, 12`), OBJ2 carried lantern (`8, 11, 13`), OBJ4 wisps (`5, 8, 11`); 2nd-set BG0 moss (`5, 8`), BG4 blooms (`6, 9`) | BG1 foliage soft cover (`3, 4, 6`), BG2 trunk hard cover (`6, 10, 12`), BG4 petals (`2, 3, 5`), BG6 fence (`3, 5, 8`) | BG7, OBJ7 (both sets); 2nd-set BG3 option | `LightSet` / `light_set` |
| **Fireworks Night** | [`fireworks-night.table`](fireworks-night.table) | 68 B | `$01` | `4, 6, 16` | BG3 water (`2, 4, 6`), BG4 lanterns (`7, 10`), BG5 bursts (`6, 9, 12`), BG6 flash (`8, 12, 15`), OBJ0–OBJ2 shells (`6..15`), OBJ3/OBJ6 sparks (`6..12`) | BG1 rooftops silhouette (`6, 8, 10`), BG2 hills (`4, 7, 10`), OBJ4 props (`6, 8, 10`), OBJ5 crowd (`5, 10`) | BG7, OBJ7 (caption bar) | `LightTableFile` + `LightSet`, or 68 B `$80` loop |
| **Cyber Neon City** | [`cyber-neon-city.table`](cyber-neon-city.table) | 132 B | `$03` | `14, 12, 34` | BG5 streetlamps (`8, 12`), OBJ1 headlights (`9, 13`), OBJ2 drones (`8, 12`), OBJ3 rain (`4, 7, 10`); 2nd-set BG1 windows (`9, 12` opaque), BG2 neon billboards (`10, 14` opaque), BG3 alley neon (`8, 13`) | BG1 walls (`8, 11, 12`), BG2 frames (`6, 10, 13`), BG3 brick (`7, 10, 12`), BG6 pillars (`8, 10, 12`), OBJ5 barricades (`8, 10, 12`) | BG7, OBJ7 (both sets); 2nd-set BG4 option | `LightSet` / `light_set` |
| **Sunset Shore** | [`sunset-shore.table`](sunset-shore.table) | 68 B | `$01` | `128, 72, 42` | BG1 low sun (`5, 9, 14`), BG2 wave glints (`4, 8`), BG3 wet sand (`2, 5`), BG6 beacon (`10`), OBJ1 spray (`4, 7, 10`), OBJ3 buoy (`8, 11`), OBJ5 campfire (`7, 10, 13`) | BG4 soft cliffs (`4, 6, 8`), BG5 palms (`2, 4, 6`), OBJ4 rocks (`4, 6, 9`) | BG7, OBJ7 | `LightTableFile` + `LightSet`, or 68 B `$80` loop |
| **Candlelit Interior** | [`candlelit-interior.table`](candlelit-interior.table) | 132 B | `$03` | `16, 10, 12` | BG3 hearth (`9, 13`), BG4 glass glint (`2, 4`), BG5 sconces (`8, 11`), OBJ1 candles (`7, 10, 12`), OBJ2 taper (`8, 11, 13`), OBJ3 sparks (`5, 8, 11`), OBJ5 orb (`6, 9, 12`); 2nd-set BG4 moon window (`6, 9`) | BG1 walls (`6, 10, 12`), BG2 furniture (`4, 6, 9`), BG6 pillars (`5, 8, 11`), OBJ4 barrels (`4, 7, 10`) | BG7, OBJ7 (both sets); 2nd-set BG6 dialogue popup | `LightSet` / `light_set` |

## Loading a preset in your game

> **Note on API names:** The current kit (`kit/rgbds/light.asm` and `kit/gbdk/light.c`) ships `LightSet` / `light_set` (which always read **132 bytes** starting at `$40`) and the RGBDS macro `LightTableFile` (`kit/rgbds/light_table.inc`). There is no built-in `LightSetOne` or `light_set_one` helper yet. Use one of the safe patterns below for 68-byte presets.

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

**GBDK** (C):

```c
#include "light.h"

extern const light_table_t dungeon_torches_table; // 132 bytes loaded from dungeon-torches.table

void init_lighting(void) {
    light_set(&dungeon_torches_table);
}
```

### 68-byte presets (one-set, `$C3 = $01`)

Do **not** pass a raw 68-byte `.table` directly to `LightSet` or `light_set` — both read 132 bytes and would shift the marks into the second set and read past the end of the file.

**RGBDS (option A — pad to 132 B at assembly time for `LightSet`):**

```asm
INCLUDE "light.inc"
INCLUDE "light_table.inc"
SECTION "Preset light", ROM0
FireworksLight::
    LightTableFile "fireworks-night.table" ; prepends 64 zero bytes automatically

    ld   hl, FireworksLight
    call LightSet
```

**RGBDS (option B — write 68 bytes directly from `$80`, keeping `$C3 = $01`):**

```asm
    ldh  a, [$FF78]
    cp   $4C
    jr   nz, .no_light
    ld   a, $80
    ldh  [$FF78], a
    ld   hl, FireworksRaw68
    ld   b, 68
.copy
    ld   a, [hl+]
    ldh  [$FF79], a
    dec  b
    jr   nz, .copy
.no_light
```

**GBDK (C — write 68 bytes directly from `$80`, or prepend 64 zeros into a `light_table_t` and call `light_set`):**

```c
#include <stdint.h>

#define LIGHT_ADDR (*(volatile uint8_t *)0xFF78)
#define LIGHT_DATA (*(volatile uint8_t *)0xFF79)

void load_short_table(const uint8_t table68[68]) {
    if (LIGHT_ADDR != 0x4C) return;
    LIGHT_ADDR = 0x80;
    for (uint8_t i = 0; i < 68; i++) LIGHT_DATA = table68[i];
}
```

When using the direct 68-byte write path, avoid calling `light_on()` / `LightOn` afterward unless you zero `$40..$7F` first, because both write `$03` to `$C3`.

## Using the second set (`LIGHT_SECOND`)

For the four 132-byte presets, tiles and sprites with attribute bit 4 (`$10`, `LIGHT_SECOND`) read from `$40..$7F` instead of `$80..$BF`. In `cyber-neon-city.table`, for example, BG1–BG3 keep their first-set marks dark and blocking so concrete walls cast shadows, while tiles sharing the exact same RGB palettes with `LIGHT_SECOND` set become glowing windows and neon signs.

## Regenerating and verifying

All six `.table` files are generated deterministically from [`presets.json`](presets.json) by [`build_and_verify.py`](build_and_verify.py), which compiles [`verify_presets.c`](verify_presets.c) against [`emulator/core/light.c`](../../emulator/core/light.c) with `-O2 -std=c99 -Wall -Wextra -Werror -fsanitize=address,undefined`.

```sh
python3 kit/presets/build_and_verify.py              # regenerate and verify all 6 presets
python3 kit/presets/build_and_verify.py --verify-only # check existing .table files match presets.json
python3 kit/presets/test_presets.py                   # full test suite + negative controls
```

## License

Everything in `kit/presets/` is licensed under the MIT License. See [`kit/LICENSE`](../LICENSE).
