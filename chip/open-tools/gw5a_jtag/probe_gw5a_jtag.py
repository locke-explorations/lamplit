#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""GW5A-25A GW_JTAG discovery and Apicula draft-patch toolkit.

Uses Python 3 standard library only for `diff-fs`, `emit-patch`, and JSON
`inspect-chipdb`. When `inspect-chipdb` is given an Apicula `.msgpack.xz` file,
it imports `apycula.chipdb.load_chipdb` on demand.

Subcommands:
  diff-fs         Compare baseline empty.fs and loopback.fs bitstreams.
  inspect-chipdb  Search a GW5A-25A chipdb (.msgpack.xz or .json) for JTAG.
  emit-patch      Generate a deterministic Apicula draft patch snippet.
"""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass, field
import json
from pathlib import Path
import re
import sys
from typing import Any

JTAG_KEYWORDS = (
    "GW_JTAG",
    "JTAG",
    "BSCAN",
    "TDO_ER1",
    "TDO_ER2",
    "ENABLE_ER1",
    "ENABLE_ER2",
    "RUN_TEST_IDLE",
    "SHIFT_DR_CAPTURE_DR",
    "PAUSE_DR",
    "UPDATE_DR",
    "TEST_LOGIC_RESET",
)

# Canonical Gowin GW_JTAG internal fabric ports (UG289 / GAO black-box).
JTAG_OUT_PORTS = (
    "tck_o",
    "tdi_o",
    "test_logic_reset_o",
    "run_test_idle_er1_o",
    "run_test_idle_er2_o",
    "shift_dr_capture_dr_o",
    "pause_dr_o",
    "update_dr_o",
    "enable_er1_o",
    "enable_er2_o",
)
JTAG_IN_PORTS = (
    "tdo_er1_i",
    "tdo_er2_i",
)
JTAG_PAD_PORTS = (
    "tck_pad_i",
    "tms_pad_i",
    "tdi_pad_i",
    "tdo_pad_o",
)

_FRAME_COUNT_RE = re.compile(r"^00111011([01]{24})$")  # opcode 0x3b + 24-bit arg
_SLOT_HDR_RE = re.compile(r"^01101010[01]{48}([01]{8})$")  # opcode 0x6a, 8 bytes
_SLOT_DAT_PREFIX = "011010111000000000000000"  # opcode 0x6b 0x80 0x00


@dataclass
class ParsedFs:
    """Parsed Gowin ASCII `.fs` bitstream."""

    path: str
    metadata: dict[str, str] = field(default_factory=dict)
    header: list[str] = field(default_factory=list)
    frames: list[str] = field(default_factory=list)
    slots: dict[int, str] = field(default_factory=dict)
    footer: list[str] = field(default_factory=list)
    declared_frames: int | None = None
    frame_width: int = 0
    device_id_hex: str | None = None


def _is_bit_line(text: str) -> bool:
    return bool(text) and set(text) <= {"0", "1"}


def _parse_slots(lines: list[str]) -> tuple[dict[int, str], list[str]]:
    """Extract 0x6a/0x6b extra slots from footer lines (as in bslib.py)."""
    slots: dict[int, str] = {}
    remaining: list[str] = []
    current_slot: int | None = None
    for line in lines:
        m = _SLOT_HDR_RE.match(line)
        if m:
            slot_id = int(m.group(1), 2)
            current_slot = None if slot_id == 0xFF else slot_id
            continue
        if current_slot is not None and line.startswith(_SLOT_DAT_PREFIX):
            slots[current_slot] = line
            current_slot = None
            continue
        remaining.append(line)
    return slots, remaining


def _find_dominant_frame_block(bit_lines: list[str]) -> tuple[int, int]:
    """Fallback frame-block finder for synthetic `.fs` files without 0x3b header.

    Returns (start_idx, end_idx) slice bounds of the longest contiguous run of
    equal-width lines, preferring the widest run on ties.
    """
    if not bit_lines:
        return 0, 0
    best_start = 0
    best_len = 0
    best_width = 0
    cur_start = 0
    cur_width = len(bit_lines[0])
    for idx in range(1, len(bit_lines) + 1):
        at_end = idx == len(bit_lines)
        width = -1 if at_end else len(bit_lines[idx])
        if at_end or width != cur_width:
            run_len = idx - cur_start
            if (run_len, cur_width) > (best_len, best_width):
                best_start = cur_start
                best_len = run_len
                best_width = cur_width
            if not at_end:
                cur_start = idx
                cur_width = width
    return best_start, best_start + best_len


def parse_fs(path: str | Path) -> ParsedFs:
    """Parse a Gowin ASCII `.fs` bitstream file.

    Handles `//` metadata comments, `0x3b` frame-count headers (as seen in
    GW5A-25A `.fs` files), `0x6a`/`0x6b` extra slots, and trailing CRC/footer
    lines. Raises `ValueError` on malformed non-comment lines.
    """
    fs_path = Path(path)
    raw_lines = fs_path.read_text(encoding="utf-8").splitlines()
    parsed = ParsedFs(path=str(fs_path))
    bit_lines: list[str] = []

    for lineno, raw in enumerate(raw_lines, start=1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("//"):
            comment = line[2:].strip()
            if ":" in comment:
                k, v = comment.split(":", 1)
                parsed.metadata[k.strip()] = v.strip()
            continue
        if not _is_bit_line(line):
            raise ValueError(f"{fs_path}:{lineno}: malformed bitstream line (expected 0/1 or // comment)")
        bit_lines.append(line)

    if not bit_lines:
        raise ValueError(f"{fs_path}: no bitstream data lines found")

    # Detect header opcode 0x3b (frame count) and 0x06 (device ID).
    frame_start: int | None = None
    for idx, line in enumerate(bit_lines[:32]):
        if parsed.device_id_hex is None and len(line) == 64 and line.startswith("00000110"):
            parsed.device_id_hex = f"0x{int(line, 2):016x}"
        m = _FRAME_COUNT_RE.match(line)
        if m:
            arg = int(m.group(1), 2)
            # Low 16 bits encode the frame count on Gowin bitstreams (e.g. 0x802b40 -> 11072).
            count = arg & 0xFFFF
            if count > 0 and idx + 1 + count <= len(bit_lines):
                widths = {len(bit_lines[j]) for j in range(idx + 1, idx + 1 + count)}
                if len(widths) == 1:
                    parsed.declared_frames = count
                    frame_start = idx + 1
                    break

    if frame_start is not None and parsed.declared_frames is not None:
        frame_end = frame_start + parsed.declared_frames
    else:
        frame_start, frame_end = _find_dominant_frame_block(bit_lines)

    parsed.header = bit_lines[:frame_start]
    parsed.frames = bit_lines[frame_start:frame_end]
    parsed.frame_width = len(parsed.frames[0]) if parsed.frames else 0
    parsed.slots, parsed.footer = _parse_slots(bit_lines[frame_end:])
    return parsed


def _bit_region(bit_idx: int, width: int) -> str:
    """Annotate bit position within a GW5A-25A 536-bit frame (or generic frame)."""
    if width == 536:
        if bit_idx < 8:
            return "prefix"
        if bit_idx >= 520:
            return "tail_crc_pad"
        return "payload"
    return "frame"


def diff_fs(base_fs: ParsedFs, jtag_fs: ParsedFs, include_trailer: bool = False) -> dict[str, Any]:
    """Compare two parsed `.fs` bitstreams frame-by-frame and slot-by-slot."""
    if len(base_fs.frames) != len(jtag_fs.frames):
        raise ValueError(
            f"Frame count mismatch: base has {len(base_fs.frames)}, jtag has {len(jtag_fs.frames)}"
        )
    if base_fs.frame_width != jtag_fs.frame_width:
        raise ValueError(
            f"Frame width mismatch: base has {base_fs.frame_width} bits, jtag has {jtag_fs.frame_width} bits"
        )

    flipped_bits: list[dict[str, Any]] = []
    frames_with_diffs: list[int] = []
    region_counts: Counter[str] = Counter()
    width = base_fs.frame_width

    for frame_idx, (b_line, j_line) in enumerate(zip(base_fs.frames, jtag_fs.frames)):
        if b_line == j_line:
            continue
        frame_flipped = False
        for bit_idx, (b_ch, j_ch) in enumerate(zip(b_line, j_line)):
            if b_ch == j_ch:
                continue
            region = _bit_region(bit_idx, width)
            if not include_trailer and region == "tail_crc_pad":
                continue
            frame_flipped = True
            region_counts[region] += 1
            flipped_bits.append(
                {
                    "frame_idx": frame_idx,
                    "bit_idx": bit_idx,
                    "base_bit": int(b_ch),
                    "jtag_bit": int(j_ch),
                    "region": region,
                }
            )
        if frame_flipped:
            frames_with_diffs.append(frame_idx)

    slot_diffs: list[dict[str, Any]] = []
    for slot_id in sorted(set(base_fs.slots) | set(jtag_fs.slots)):
        b_slot = base_fs.slots.get(slot_id, "")
        j_slot = jtag_fs.slots.get(slot_id, "")
        if b_slot == j_slot:
            continue
        changed_positions = [
            {"bit_idx": i, "base_bit": int(b_slot[i]), "jtag_bit": int(j_slot[i])}
            for i in range(min(len(b_slot), len(j_slot)))
            if b_slot[i] != j_slot[i]
        ]
        slot_diffs.append(
            {
                "slot_id": slot_id,
                "base_len": len(b_slot),
                "jtag_len": len(j_slot),
                "length_changed": len(b_slot) != len(j_slot),
                "flipped_bits": changed_positions,
            }
        )

    return {
        "schema_version": 1,
        "base_file": base_fs.path,
        "jtag_file": jtag_fs.path,
        "base_device_id": base_fs.device_id_hex,
        "jtag_device_id": jtag_fs.device_id_hex,
        "base_checksum": base_fs.metadata.get("CheckSum"),
        "jtag_checksum": jtag_fs.metadata.get("CheckSum"),
        "frame_count": len(base_fs.frames),
        "frame_width": width,
        "declared_frames": base_fs.declared_frames,
        "include_trailer": include_trailer,
        "flipped_bits": flipped_bits,
        "frames_with_diffs": frames_with_diffs,
        "slot_diffs": slot_diffs,
        "summary": {
            "total_flipped_bits": len(flipped_bits),
            "frames_changed": len(frames_with_diffs),
            "slots_changed": len(slot_diffs),
            "by_region": dict(sorted(region_counts.items())),
        },
    }


def _matches_jtag(text: str) -> bool:
    upper = text.upper()
    return any(kw in upper for kw in JTAG_KEYWORDS)


def _extract_chipdb_view(db: Any) -> dict[str, Any]:
    """Normalize either a loaded Apicula Chipdb object or a JSON dict."""
    if isinstance(db, dict):
        return db
    view: dict[str, Any] = {}
    for attr in ("chip_flags", "compat_dict", "tile_types", "shortval", "longval"):
        if hasattr(db, attr):
            view[attr] = getattr(db, attr)
    if hasattr(db, "tiles"):
        tiles = getattr(db, "tiles")
        if isinstance(tiles, dict):
            view["tiles"] = tiles
        elif isinstance(tiles, (list, tuple)):
            # Apicula stores tiles as a dict[int, Tile] or 2D grid.
            tile_dict: dict[str, Any] = {}
            for r, row in enumerate(tiles):
                if isinstance(row, (list, tuple)):
                    for c, tile in enumerate(row):
                        tile_dict[f"{r},{c}"] = tile
                else:
                    tile_dict[str(r)] = row
            view["tiles"] = tile_dict
    return view


def _tile_bels(tile: Any) -> dict[str, Any]:
    if isinstance(tile, dict):
        return tile.get("bels", {})
    return getattr(tile, "bels", {}) or {}


def _bel_portmap(bel: Any) -> dict[str, Any]:
    if isinstance(bel, dict):
        return bel.get("portmap", {})
    return getattr(bel, "portmap", {}) or {}


def _bel_flags(bel: Any) -> list[str]:
    flags = bel.get("flags", []) if isinstance(bel, dict) else getattr(bel, "flags", [])
    return [str(f) for f in (flags or [])]


def inspect_chipdb_obj(db: Any, source: str) -> dict[str, Any]:
    """Inspect a normalized chipdb view for GW_JTAG/BSCAN presence."""
    view = _extract_chipdb_view(db)
    chip_flags = sorted(str(f) for f in view.get("chip_flags", []) or [])
    matching_flags = [f for f in chip_flags if _matches_jtag(f)]

    compat = view.get("compat_dict", {}) or {}
    jtag_ins = compat.get("JtagIns") if isinstance(compat, dict) else None
    jtag_outs = compat.get("JtagOuts") if isinstance(compat, dict) else None

    tile_hits: list[dict[str, Any]] = []
    bel_hits: list[dict[str, Any]] = []
    wire_hits: set[str] = set()

    for tile_key, tile in (view.get("tiles", {}) or {}).items():
        bels = _tile_bels(tile)
        for bel_name, bel in bels.items():
            pmap = _bel_portmap(bel)
            flags = _bel_flags(bel)
            if (
                _matches_jtag(str(bel_name))
                or any(_matches_jtag(str(p)) for p in pmap)
                or any(_matches_jtag(str(w)) for w in pmap.values())
                or any(_matches_jtag(fl) for fl in flags)
            ):
                bel_hits.append(
                    {
                        "tile": str(tile_key),
                        "bel": str(bel_name),
                        "ports": sorted(str(k) for k in pmap),
                        "wires": sorted(str(v) for v in pmap.values()),
                        "flags": sorted(flags),
                    }
                )
            for p, w in pmap.items():
                if _matches_jtag(str(p)) or _matches_jtag(str(w)):
                    wire_hits.add(str(w))

    for table_name in ("shortval", "longval"):
        table = view.get(table_name, {}) or {}
        if not isinstance(table, dict):
            continue
        for ttyp, entries in table.items():
            if not isinstance(entries, dict):
                continue
            for key in entries:
                if _matches_jtag(str(key)):
                    tile_hits.append({"table": table_name, "ttyp": str(ttyp), "key": str(key)})

    present = []
    missing = []
    for label, found in (
        ("chip_flags (JTAG)", bool(matching_flags)),
        ("compat_dict.JtagIns", bool(jtag_ins)),
        ("compat_dict.JtagOuts", bool(jtag_outs)),
        ("GW_JTAG bel", any("GW_JTAG" in h["bel"].upper() or "JTAG" in h["bel"].upper() for h in bel_hits)),
        ("shortval/longval JTAG entries", bool(tile_hits)),
        ("JTAG wires", bool(wire_hits)),
    ):
        (present if found else missing).append(label)

    return {
        "schema_version": 1,
        "source": source,
        "chip_flags_total": len(chip_flags),
        "matching_chip_flags": matching_flags,
        "compat_jtag_ins": sorted(str(k) for k in jtag_ins) if isinstance(jtag_ins, (dict, list, tuple, set)) else jtag_ins,
        "compat_jtag_outs": sorted(str(k) for k in jtag_outs) if isinstance(jtag_outs, (dict, list, tuple, set)) else jtag_outs,
        "bel_hits": sorted(bel_hits, key=lambda h: (h["tile"], h["bel"])),
        "table_hits": sorted(tile_hits, key=lambda h: (h["table"], h["ttyp"], h["key"])),
        "wire_hits": sorted(wire_hits),
        "present": present,
        "missing": missing,
    }


def _load_chipdb_file(path: Path) -> Any:
    if path.suffix.lower() == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    try:
        from apycula import chipdb  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "Loading .msgpack/.msgpack.xz requires Apicula on PYTHONPATH. "
            "Install Apicula (or pass a JSON export of the chipdb)."
        ) from exc
    return chipdb.load_chipdb(str(path))


def parse_tile_arg(value: str) -> tuple[int, int]:
    """Validate and parse a `ROW,COL` tile coordinate."""
    parts = [p.strip() for p in value.split(",")]
    if len(parts) != 2 or not all(re.fullmatch(r"\d+", p) for p in parts):
        raise ValueError(f"Invalid --tile {value!r}: expected non-negative ROW,COL (e.g. 0,0)")
    row, col = int(parts[0]), int(parts[1])
    if row < 0 or col < 0:
        raise ValueError(f"Invalid --tile {value!r}: coordinates must be non-negative")
    return row, col


def _validate_diff_report(diff: Any) -> dict[str, Any]:
    if not isinstance(diff, dict):
        raise ValueError("diff JSON must be an object")
    flipped = diff.get("flipped_bits")
    if not isinstance(flipped, list):
        raise ValueError("diff JSON missing 'flipped_bits' list")
    for idx, item in enumerate(flipped):
        if not isinstance(item, dict):
            raise ValueError(f"flipped_bits[{idx}] must be an object")
        for key in ("frame_idx", "bit_idx", "base_bit", "jtag_bit"):
            val = item.get(key)
            if not isinstance(val, int) or isinstance(val, bool) or val < 0:
                raise ValueError(f"flipped_bits[{idx}].{key} must be a non-negative integer")
    slot_diffs = diff.get("slot_diffs", [])
    if not isinstance(slot_diffs, list):
        raise ValueError("diff JSON 'slot_diffs' must be a list")
    return diff


def emit_patch(diff: dict[str, Any], tile: tuple[int, int], bel_name: str = "GW_JTAG") -> str:
    """Emit a deterministic, review-ready draft Apicula patch snippet."""
    _validate_diff_report(diff)
    row, col = tile
    flipped = sorted(
        diff["flipped_bits"],
        key=lambda item: (item["frame_idx"], item["bit_idx"]),
    )
    by_frame: dict[int, list[dict[str, Any]]] = {}
    for item in flipped:
        by_frame.setdefault(item["frame_idx"], []).append(item)

    slot_diffs = sorted(diff.get("slot_diffs", []), key=lambda s: s.get("slot_id", -1))

    lines = [
        "# Draft Apicula GW5A-25A GW_JTAG patch snippet",
        "# Generated by chip/open-tools/gw5a_jtag/probe_gw5a_jtag.py emit-patch",
        "# REVIEW BEFORE APPLYING. Verify against Gowin EDA .fs with diff-fs",
        "# and chip/pins/all.sh before loading into volatile SRAM only.",
        "",
        f"# Target tile: row={row}, col={col}  bel={bel_name}",
        f"# Source diff: {diff.get('base_file', '?')} -> {diff.get('jtag_file', '?')}",
        f"# Total flipped frame bits: {len(flipped)} across {len(by_frame)} frame(s)",
        f"# Extra slot diffs: {len(slot_diffs)}",
        "",
        "## 1. apycula/chipdb.py (fse_create_jtag / GW5A-25A tile bel draft)",
        "```python",
        "# Add GW5A-25A branch inside fse_create_jtag(db) after inspecting",
        "# compat_dict['JtagIns'] / ['JtagOuts'] with `probe_gw5a_jtag.py inspect-chipdb`:",
        "if device == 'GW5A-25A':",
        f"    jtag_row, jtag_col = {row}, {col}",
        "    # Verify tile wire names from GW5A-25A.msgpack.xz before merging:",
        f"    # bel = Bel(flags=set(), portmap={{",
    ]
    for port in JTAG_OUT_PORTS + JTAG_IN_PORTS:
        lines.append(f"    #     {port.upper()!r}: <wire_name_for_{port}>,")
    lines.extend(
        [
            "    # })",
            f"    # db.tiles[jtag_row][jtag_col].bels[{bel_name!r}] = bel",
            "    # Canonical Gowin pad ports (left unconnected in user RTL):",
            f"    # {', '.join(JTAG_PAD_PORTS)}",
            "```",
            "",
            "## 2. apycula/gowin_pack.py (get_GW_JTAG_fuses draft)",
            "```python",
            "# Discovered (frame_idx, bit_idx, base -> jtag) transitions:",
            f"GW5A_25A_JTAG_TILE = ({row}, {col})",
            "GW5A_25A_JTAG_FUSES = [",
        ]
    )
    for frame_idx in sorted(by_frame):
        entries = by_frame[frame_idx]
        coord_str = ", ".join(
            f"({frame_idx}, {e['bit_idx']}, {e['jtag_bit']})" for e in entries
        )
        lines.append(f"    # frame {frame_idx}: {len(entries)} bit(s)")
        lines.append(f"    {coord_str},")
    lines.extend(
        [
            "]",
            "",
            "def get_GW_JTAG_fuses_gw5a_25a(bel, cell_parms):",
            "    # Map each (frame_idx, bit_idx) above to tile-local (row_off, col_off)",
            "    # once confirmed against GW5A-25A.msgpack.xz shortval/longval.",
            "    set_bits = [(f, b) for f, b, v in GW5A_25A_JTAG_FUSES if v == 1]",
            "    clr_bits = [(f, b) for f, b, v in GW5A_25A_JTAG_FUSES if v == 0]",
            "    return set_bits, clr_bits",
            "```",
        ]
    )

    if slot_diffs:
        lines.extend(["", "## 3. Extra slot diffs (0x6a / 0x6b records)"])
        for slot in slot_diffs:
            slot_id = slot.get("slot_id")
            n_bits = len(slot.get("flipped_bits", []))
            len_changed = slot.get("length_changed", False)
            lines.append(
                f"# slot {slot_id}: {n_bits} flipped bit(s), length_changed={len_changed}"
            )
    else:
        lines.extend(["", "## 3. Extra slot diffs", "# none"])

    lines.append("")
    return "\n".join(lines)


def _cmd_diff_fs(args: argparse.Namespace) -> int:
    base_fs = parse_fs(args.base)
    jtag_fs = parse_fs(args.jtag)
    report = diff_fs(base_fs, jtag_fs, include_trailer=args.include_trailer)

    print(
        f"Compared {report['frame_count']} frames x {report['frame_width']} bits "
        f"(include_trailer={report['include_trailer']})"
    )
    print(
        f"Flipped bits: {report['summary']['total_flipped_bits']} across "
        f"{report['summary']['frames_changed']} frame(s); "
        f"slots changed: {report['summary']['slots_changed']}"
    )
    for item in report["flipped_bits"][: args.max_print]:
        print(
            f"  frame={item['frame_idx']:5d} bit={item['bit_idx']:3d} "
            f"{item['base_bit']}->{item['jtag_bit']} [{item['region']}]"
        )
    extra = len(report["flipped_bits"]) - args.max_print
    if extra > 0:
        print(f"  ... ({extra} more flipped bit(s); pass --json to save all)")
    for slot in report["slot_diffs"]:
        print(
            f"  slot={slot['slot_id']} flipped={len(slot['flipped_bits'])} "
            f"length_changed={slot['length_changed']}"
        )

    if args.json:
        out_path = Path(args.json)
        out_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Wrote JSON report to {out_path}")
    return 0


def _cmd_inspect_chipdb(args: argparse.Namespace) -> int:
    db_path = Path(args.db)
    db = _load_chipdb_file(db_path)
    report = inspect_chipdb_obj(db, source=str(db_path))

    print(f"Chipdb: {report['source']} (chip_flags={report['chip_flags_total']})")
    print(f"Present: {', '.join(report['present']) or '(none)'}")
    print(f"Missing: {', '.join(report['missing']) or '(none)'}")
    if report["bel_hits"]:
        print(f"BEL hits ({len(report['bel_hits'])}):")
        for hit in report["bel_hits"][:32]:
            print(f"  tile={hit['tile']} bel={hit['bel']} ports={len(hit['ports'])}")
    if report["table_hits"]:
        print(f"Table hits ({len(report['table_hits'])}):")
        for hit in report["table_hits"][:32]:
            print(f"  {hit['table']}[{hit['ttyp']}]: {hit['key']}")

    if args.json:
        out_path = Path(args.json)
        out_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Wrote JSON report to {out_path}")
    return 0


def _cmd_emit_patch(args: argparse.Namespace) -> int:
    tile = parse_tile_arg(args.tile)
    diff_data = json.loads(Path(args.diff).read_text(encoding="utf-8"))
    snippet = emit_patch(diff_data, tile=tile, bel_name=args.bel)
    if args.out:
        out_path = Path(args.out)
        out_path.write_text(snippet, encoding="utf-8")
        print(f"Wrote draft patch snippet to {out_path}")
    else:
        sys.stdout.write(snippet)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="probe_gw5a_jtag.py",
        description="GW5A-25A GW_JTAG discovery and Apicula draft-patch toolkit (volatile SRAM workflow only).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_diff = sub.add_parser("diff-fs", help="Diff baseline empty.fs against loopback.fs")
    p_diff.add_argument("--base", required=True, help="Baseline empty Gowin .fs file")
    p_diff.add_argument("--jtag", required=True, help="GW_JTAG loopback Gowin .fs file")
    p_diff.add_argument("--json", help="Write full structured diff JSON to this path")
    p_diff.add_argument("--max-print", type=int, default=64, help="Max flipped bits to print")
    p_diff.add_argument(
        "--include-trailer",
        action="store_true",
        help="Include GW5A 536-bit frame tail CRC/padding bits [520:536]",
    )
    p_diff.set_defaults(func=_cmd_diff_fs)

    p_insp = sub.add_parser("inspect-chipdb", help="Inspect GW5A-25A chipdb for GW_JTAG entries")
    p_insp.add_argument("--db", required=True, help="Path to GW5A-25A.msgpack.xz or JSON export")
    p_insp.add_argument("--json", help="Write inspection report JSON to this path")
    p_insp.set_defaults(func=_cmd_inspect_chipdb)

    p_emit = sub.add_parser("emit-patch", help="Emit draft Apicula chipdb/gowin_pack patch snippet")
    p_emit.add_argument("--diff", required=True, help="JSON report produced by diff-fs")
    p_emit.add_argument("--tile", required=True, help="Discovered tile coordinate as ROW,COL")
    p_emit.add_argument("--bel", default="GW_JTAG", help="BEL name (default: GW_JTAG)")
    p_emit.add_argument("--out", help="Write snippet to file instead of stdout")
    p_emit.set_defaults(func=_cmd_emit_patch)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except (ValueError, RuntimeError, FileNotFoundError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
