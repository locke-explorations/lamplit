#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Static verifier for emulator/sameboy-1.0.5-light.patch against SPEC.md §1–§6.

Checks:
- $FF78 (GB_IO_LTA) always reads LIGHT_PRESENT (0x4C) when enabled on CGB, else 0xFF
- $FF79 (GB_IO_LTD) always reads LIGHT_FORMAT (1) when enabled on CGB, else 0xFF
- Writes to $FF78/$FF79 gated by GB_is_light_enabled(gb) (gb && gb->light && GB_is_cgb(gb))
- $FF79 triggers GB_display_sync(gb) in sync_ppu_if_needed
- Unsigned 8-bit cursor increment ($FF -> $00 wrap) and $40..$C3 range guard
- External table override (GB_set_light_table) preserves game writes in gb->light_table
- Save-state field uint8_t light_table[132] in Core/gb.h
- Reset hook (GB_light_reset) clears light_clocks, light_free_running, and calls light_reset + GB_light_sync_table
- Save-state load hooks call GB_light_reset AND GB_light_colors_changed in both BESS and native paths
- LCD-off cadence (LCDC_PERIOD) and GB_FRAMESKIP_LCD_TURNED_ON skipping
- Unified diff hunk line counts match actual lines in every hunk
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
PATCH = ROOT / "emulator" / "sameboy-1.0.5-light.patch"
LIGHT_H = ROOT / "emulator" / "core" / "light.h"


def split_files(patch_text):
    files = {}
    parts = re.split(r"^diff --git ", patch_text, flags=re.M)[1:]
    for part in parts:
        m = re.match(r"a/(\S+) b/(\S+)\n", part)
        if not m:
            raise ValueError("malformed diff --git header")
        files[m.group(2)] = part
    return files


def check_hunk_counts(patch_text):
    errors = []
    current = "<start>"
    hunk_re = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")
    lines = patch_text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("diff --git "):
            current = line
            i += 1
            continue
        m = hunk_re.match(line)
        if not m:
            i += 1
            continue
        old_want = int(m.group(2)) if m.group(2) is not None else 1
        new_want = int(m.group(4)) if m.group(4) is not None else 1
        old_got = 0
        new_got = 0
        j = i + 1
        while j < len(lines):
            hl = lines[j]
            if hl.startswith("diff --git ") or hl.startswith("@@ "):
                break
            if hl.startswith("+"):
                new_got += 1
            elif hl.startswith("-"):
                old_got += 1
            elif hl.startswith(" "):
                old_got += 1
                new_got += 1
            elif hl.startswith("\\ "):
                pass
            else:
                errors.append(f"{current}: unexpected hunk line {j + 1}: {hl!r}")
                break
            j += 1
        if old_got != old_want or new_got != new_want:
            errors.append(
                f"{current} line {i + 1}: hunk header says -{old_want}/+{new_want}, "
                f"actual body has -{old_got}/+{new_got}"
            )
        i = j
    return errors


def require(errors, cond, msg):
    if not cond:
        errors.append(msg)


def main():
    errors = []
    light_h = LIGHT_H.read_text(encoding="utf-8")
    patch_text = PATCH.read_text(encoding="utf-8")

    # Confirm constants in emulator/core/light.h
    require(errors, re.search(r"\bLIGHT_PRESENT\s*=\s*0x4C\b", light_h), "light.h: LIGHT_PRESENT != 0x4C")
    require(errors, re.search(r"\bLIGHT_FORMAT\s*=\s*1\b", light_h), "light.h: LIGHT_FORMAT != 1")
    require(errors, re.search(r"\bLIGHT_FIRST\s*=\s*0x40\b", light_h), "light.h: LIGHT_FIRST != 0x40")
    require(errors, re.search(r"\bLIGHT_CONTROL\s*=\s*0xC3\b", light_h), "light.h: LIGHT_CONTROL != 0xC3")
    require(errors, re.search(r"\bLIGHT_TABLE_SIZE\s*=\s*132\b", light_h), "light.h: LIGHT_TABLE_SIZE != 132")

    # Validate unified diff hunk counts
    errors.extend(check_hunk_counts(patch_text))

    files = split_files(patch_text)
    for required_file in ("Core/memory.c", "Core/light_unit.c", "Core/gb.h", "Core/gb.c", "Core/save_state.c", "Core/display.c"):
        require(errors, required_file in files, f"missing patched file {required_file}")
    if errors:
        for e in errors:
            print("WRONG:", e)
        return 1

    memory_c = files["Core/memory.c"]
    light_unit_c = files["Core/light_unit.c"]
    gb_h = files["Core/gb.h"]
    gb_c = files["Core/gb.c"]
    save_state_c = files["Core/save_state.c"]
    display_c = files["Core/display.c"]

    # $FF78 == 0x4C, $FF79 == 0x01, disabled/non-CGB == 0xFF
    require(errors, "+            case GB_IO_LTA:\n+                return GB_is_light_enabled(gb)? LIGHT_PRESENT : 0xFF;" in memory_c,
            "Core/memory.c: $FF78 read must return LIGHT_PRESENT when enabled else 0xFF")
    require(errors, "+            case GB_IO_LTD:\n+                return GB_is_light_enabled(gb)? LIGHT_FORMAT : 0xFF;" in memory_c,
            "Core/memory.c: $FF79 read must return LIGHT_FORMAT when enabled else 0xFF")
    require(errors, "+            case GB_IO_LTA:\n+            case GB_IO_LTD:\n+                if (GB_is_light_enabled(gb)) {\n+                    GB_light_write_register(gb, addr & 0xFF, value);\n+                }" in memory_c,
            "Core/memory.c: $FF78/$FF79 writes must be gated by GB_is_light_enabled(gb)")
    require(errors, "+        case GB_IO_LTD:\n             GB_display_sync(gb);" in memory_c,
            "Core/memory.c: GB_IO_LTD must call GB_display_sync(gb)")

    # CGB-only gating & external table override preservation
    require(errors, "+    return gb && gb->light && GB_is_cgb(gb);" in light_unit_c,
            "Core/light_unit.c: GB_is_light_enabled must check gb && gb->light && GB_is_cgb(gb)")
    require(errors, "+    uint8_t address = gb->io_registers[GB_IO_LTA]++;" in light_unit_c,
            "Core/light_unit.c: cursor must post-increment as uint8_t ($FF -> $00 wrap)")
    require(errors, "+    if (address < LIGHT_FIRST || address > LIGHT_CONTROL) return;" in light_unit_c,
            "Core/light_unit.c: writes outside $40..$C3 must leave table untouched")
    require(errors, "+    gb->light_table[address - LIGHT_FIRST] = value;\n+    if (!gb->light_table_overridden) {\n+        light_write(gb->light, address, value);\n+    }" in light_unit_c,
            "Core/light_unit.c: game writes must be preserved in gb->light_table while overridden")
    require(errors, "+    gb->light_table_overridden = table != NULL;\n+    GB_light_sync_table(gb);" in light_unit_c,
            "Core/light_unit.c: GB_set_light_table must re-sync game table when cleared")

    # Save-state fields & register enum values
    require(errors, "+    GB_IO_LTA        = 0x78," in gb_h and "+    GB_IO_LTD        = 0x79," in gb_h,
            "Core/gb.h: missing GB_IO_LTA=0x78 / GB_IO_LTD=0x79")
    require(errors, "+        uint8_t light_table[132];" in gb_h,
            "Core/gb.h: missing serialized uint8_t light_table[132]")

    # Reset hook
    require(errors, "+    GB_light_reset(gb);" in gb_c,
            "Core/gb.c: missing GB_light_reset(gb) in reset path")
    require(errors,
            "+internal void GB_light_reset(GB_gameboy_t *gb)\n+{\n"
            "+    gb->light_clocks = 0;\n"
            "+    gb->light_free_running = false;\n"
            "+    if (gb->light) {\n"
            "+        light_reset(gb->light);\n"
            "+        GB_light_sync_table(gb);\n"
            "+    }\n+}" in light_unit_c,
            "Core/light_unit.c: GB_light_reset must clear clocks/free-running, reset light, and sync table")

    # Save-state load hooks (BOTH BESS and native load_state_internal)
    ss_reset_count = save_state_c.count("+    GB_light_reset(gb);")
    ss_colors_count = save_state_c.count("+    GB_light_colors_changed(gb);")
    require(errors, ss_reset_count == 2, f"Core/save_state.c: expected 2 GB_light_reset(gb) hooks, found {ss_reset_count}")
    require(errors, ss_colors_count == 2, f"Core/save_state.c: expected 2 GB_light_colors_changed(gb) hooks, found {ss_colors_count}")

    # LCD-off cadence and first-frame skip
    require(errors, "gb->light_clocks >= LCDC_PERIOD" in light_unit_c,
            "Core/light_unit.c: GB_light_run must advance at LCDC_PERIOD cadence")
    require(errors, "GB_FRAMESKIP_LCD_TURNED_ON" in display_c,
            "Core/display.c: must handle GB_FRAMESKIP_LCD_TURNED_ON")

    if errors:
        for e in errors:
            print("WRONG:", e)
        print(f"check_sameboy_patch: {len(errors)} wrong")
        return 1
    print("check_sameboy_patch: all SPEC.md patch checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
