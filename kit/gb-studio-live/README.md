# Lamplit Live for GB Studio 4.3.3

Real-time hardware lighting plugin for **GB Studio 4.3.3** using the Lamplit format-1 extension (`$FF78` / `$FF79`).

This plugin is **completely separate** from the baked GB Studio starter kit ([`baked/player/gbstudio/`](../../baked/player/gbstudio/README.md)), which pre-computes lighting palettes for ordinary Game Boy Color consoles. **Lamplit Live** drives the live hardware light engine directly at runtime on consoles/emulators that implement [format 1](../../SPEC.md).

> **Verification status:** Verified by automated host checks (`test_plugin.js`) covering `plugin.json` validation, mock GB Studio event compilation, and `gcc -Wall -Wextra -Werror -fsanitize=address,undefined` C contract tests against [`emulator/core/light.c`](../../emulator/core/light.c). Live execution inside the **GB Studio 4.3.3 GUI** and on a **physical ModRetro Chromatic** has **not** yet been run from this PR.

## What is included

- `plugin.json` — Version-pinned GB Studio `4.3.3` engine plugin manifest (`id: "lamplit_live"`).
- `engine/engine.json` — Engine metadata pinned to `4.3.0-e1` (GB Studio 4.3.3).
- [`engine/include/lamplit_live.h`](engine/include/lamplit_live.h) and [`engine/src/lamplit_live.c`](engine/src/lamplit_live.c) — Format-1 hardware driver and GBVM native wrappers.
  - Checks **both** `$FF78 == $4C` and `$FF79 == $01` before any write (zero writes on stock GBC or unsupported future formats).
  - Stages `$C3` safely (`ctrl & 0x02` before streaming `$40..$C2`, then writing final `ctrl` to `$C3` last).
- `events/` — Four GB Studio 4.3.3 script events:
  1. **Lamplit Live: Set Ambient Light** (`eventLamplitLiveAmbient.js`) — Sets ambient RGB (`0..255`).
  2. **Lamplit Live: Set Palette Mark** (`eventLamplitLiveMark.js`) — Sets glow (`0..15`) and cover (`0..14`), or **Plain (`$0F`)**, for Background or Sprite in Set 1 or Set 2.
  3. **Lamplit Live: Control** (`eventLamplitLiveControl.js`) — Explicit `$C3` mode selector: One-Set (`$00` Off / `$01` On) vs Two-Set (`$02` Pause / `$03` On).
  4. **If Modded Light Hardware Present (Format 1)** (`eventLamplitLiveBranch.js`) — Conditional branch so a game can load daytime palettes on format-1 hardware and stock night palettes on an ordinary GBC.

## Install

1. Close your project in **GB Studio 4.3.3**.
2. Copy this folder (`kit/gb-studio-live`) into your project's `plugins/` folder as `plugins/lamplit_live`.
   (Do not replace your whole `plugins/` folder, and leave the baked `plugins/lamplit` folder untouched if you also use it.)
3. Reopen the project in GB Studio 4.3.3.
4. Click an empty area in the world view and tick **Enable Color Mode** on the right.

## Using the script events

In a scene's **On Init** script:

1. Add **If Modded Light Hardware Present (Format 1)**.
2. In the **True** branch:
   - Load your **daytime** palettes (the light hardware darkens them).
   - Use **Lamplit Live: Set Palette Mark** to mark emitters (`glow`), occluders (`cover`), and text/UI colors (**Plain `$0F`**).
   - Use **Lamplit Live: Set Ambient Light** to set the ambient color (e.g. moonlight `24, 36, 64`).
   - Use **Lamplit Live: Control** with **On — Two-Set (`$03`)** (or **On — One-Set (`$01`)** if you do not use attribute bit 4).
3. In the **Else** branch:
   - Load your ordinary night palettes. No writes are sent to `$FF78` or `$FF79`.

> **Important for Two-Set scenes:** Always pause with **Pause / Off — Two-Set (`$02`)** and resume with **On — Two-Set (`$03`)**. Writing `$00` clears bit 1 of `$C3`, which rebinds attribute-bit-4 tiles and sprites to Set 1.

## C API reference

Custom engine plugins or ejected C code can `#include "lamplit_live.h"`:

| Function | Behavior |
|---|---|
| `lamplit_live_found()` | Returns `1` only when `$FF78 == $4C` and `$FF79 == $01`; otherwise `0` (0 writes). |
| `lamplit_live_set_table(const uint8_t *table132)` | Stages `$C3 = ctrl & 0x02`, writes `$40..$C2`, then writes `ctrl` (`table132[131] & 0x03`) to `$C3`. |
| `lamplit_live_set_one(const uint8_t *table68)` | Stages `$C3 = 0x00`, writes `$80..$C2`, then writes `ctrl` (`table68[67] & 0x01`) to `$C3`. |
| `lamplit_live_set_mark(uint8_t addr, uint8_t mark)` | Writes one mark byte for `addr` in `$40..$BF`; rejects out-of-range addresses with 0 writes. |
| `lamplit_live_set_ambient(uint8_t r, uint8_t g, uint8_t b)` | Writes ambient RGB to `$C0..$C2`. |
| `lamplit_live_set_control(uint8_t ctrl)` | Writes `ctrl & 0x03` to `$C3` (`LAMPLIT_LIVE_CTRL_OFF_ONE` .. `LAMPLIT_LIVE_CTRL_ON_TWO`). |

All hardware protocol details are documented in [`kit/TABLE.md`](../TABLE.md) and [`SPEC.md`](../../SPEC.md).

## Running the automated tests

From the repository root:

```sh
node kit/gb-studio-live/test_plugin.js
```

Requires Node.js 18+ and `gcc` with ASan/UBSan support.

## License

MIT — see [`LICENSE`](LICENSE). You may use this plugin in commercial games.
