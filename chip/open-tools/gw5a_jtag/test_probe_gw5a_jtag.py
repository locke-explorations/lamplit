#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Unit tests and safety checks for chip/open-tools/gw5a_jtag/."""

from __future__ import annotations

import json
from pathlib import Path
import re
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import probe_gw5a_jtag as probe  # noqa: E402


def _make_gw5a_header(frame_count: int) -> list[str]:
    """Build a minimal synthetic Gowin header with opcode 0x06 and 0x3b."""
    dev_id = f"{(0x06 << 56) | 0x0001281B:064b}"
    fc_line = f"{(0x3B << 24) | (0x80 << 16) | frame_count:032b}"
    return [
        "//CheckSum: 0x0001",
        "//UserCode: 0x00000001",
        "1" * 160,
        "1010010111000011",
        dev_id,
        fc_line,
    ]


def _make_slot(slot_id: int, payload: str) -> list[str]:
    hdr = f"{(0x6A << 56) | slot_id:064b}"
    dat = "011010111000000000000000" + payload
    return [hdr, dat]


class TestProbeGw5aJtag(unittest.TestCase):
    def _write(self, directory: Path, name: str, lines: list[str]) -> Path:
        path = directory / name
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return path

    def test_identical_bitstreams_zero_diffs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            frames = ["0" * 16, "1010" * 4, "0" * 16]
            footer = ["1" * 64, "00001010" + "0" * 56]
            lines = _make_gw5a_header(len(frames)) + frames + footer
            base_p = self._write(d, "base.fs", lines)
            jtag_p = self._write(d, "jtag.fs", lines)
            report = probe.diff_fs(probe.parse_fs(base_p), probe.parse_fs(jtag_p))
            self.assertEqual(report["summary"]["total_flipped_bits"], 0)
            self.assertEqual(report["summary"]["frames_changed"], 0)
            self.assertEqual(report["summary"]["slots_changed"], 0)
            self.assertEqual(report["base_device_id"], "0x060000000001281b")

    def test_diff_fs_multibit_and_comments_and_crc_footer(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            base_frames = ["0" * 16, "0" * 16, "0" * 16, "0" * 16]
            jtag_frames = list(base_frames)
            jtag_frames[1] = "0010000000000100"  # bits 2 and 13: 0->1
            jtag_frames[3] = "0" * 15 + "1"        # bit 15: 0->1

            base_lines = (
                _make_gw5a_header(4)
                + base_frames
                + _make_slot(0xFF, "")[:1]
                + _make_slot(1, "00000000")
                + ["// trailing comment", "00001010" + "0" * 56]
            )
            jtag_lines = (
                _make_gw5a_header(4)
                + jtag_frames
                + _make_slot(0xFF, "")[:1]
                + _make_slot(1, "00010000")
                + ["00001010" + "1" * 56]  # footer CRC/usercode change ignored in frame diff
            )
            base_p = self._write(d, "empty.fs", base_lines)
            jtag_p = self._write(d, "loopback.fs", jtag_lines)

            report = probe.diff_fs(probe.parse_fs(base_p), probe.parse_fs(jtag_p))
            self.assertEqual(report["frame_count"], 4)
            self.assertEqual(report["frame_width"], 16)
            self.assertEqual(report["summary"]["total_flipped_bits"], 3)
            self.assertEqual(report["frames_with_diffs"], [1, 3])
            coords = [(b["frame_idx"], b["bit_idx"], b["jtag_bit"]) for b in report["flipped_bits"]]
            self.assertEqual(coords, [(1, 2, 1), (1, 13, 1), (3, 15, 1)])
            self.assertEqual(report["summary"]["slots_changed"], 1)
            self.assertEqual(report["slot_diffs"][0]["slot_id"], 1)
            self.assertEqual(report["slot_diffs"][0]["flipped_bits"][0]["bit_idx"], 27)

    def test_diff_fs_skips_gw5a_tail_crc_by_default(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            base_frame = "11100000" + "0" * 512 + "0" * 16
            jtag_frame = "11100000" + "0" * 10 + "1" + "0" * 501 + "1" * 16
            base_p = self._write(d, "b.fs", _make_gw5a_header(1) + [base_frame])
            jtag_p = self._write(d, "j.fs", _make_gw5a_header(1) + [jtag_frame])

            default_rep = probe.diff_fs(probe.parse_fs(base_p), probe.parse_fs(jtag_p))
            self.assertEqual(default_rep["summary"]["total_flipped_bits"], 1)
            self.assertEqual(default_rep["flipped_bits"][0]["bit_idx"], 18)
            self.assertEqual(default_rep["flipped_bits"][0]["region"], "payload")

            full_rep = probe.diff_fs(
                probe.parse_fs(base_p), probe.parse_fs(jtag_p), include_trailer=True
            )
            self.assertEqual(full_rep["summary"]["total_flipped_bits"], 17)

    def test_malformed_fs_raises_value_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            bad_p = self._write(d, "bad.fs", ["// ok", "010101", "0102X1"])
            with self.assertRaisesRegex(ValueError, "malformed bitstream line"):
                probe.parse_fs(bad_p)

            empty_p = self._write(d, "empty.fs", ["// only comments"])
            with self.assertRaisesRegex(ValueError, "no bitstream data"):
                probe.parse_fs(empty_p)

    def test_emit_patch_deterministic_and_validates_tile(self) -> None:
        diff = {
            "base_file": "empty.fs",
            "jtag_file": "loopback.fs",
            "flipped_bits": [
                {"frame_idx": 12, "bit_idx": 44, "base_bit": 0, "jtag_bit": 1},
                {"frame_idx": 3, "bit_idx": 9, "base_bit": 1, "jtag_bit": 0},
            ],
            "slot_diffs": [],
        }
        out1 = probe.emit_patch(diff, tile=(14, 22))
        out2 = probe.emit_patch(diff, tile=(14, 22))
        self.assertEqual(out1, out2)
        self.assertIn("GW5A_25A_JTAG_TILE = (14, 22)", out1)
        self.assertIn("(3, 9, 0)", out1)
        self.assertIn("(12, 44, 1)", out1)
        self.assertIn("fse_create_jtag", out1)
        self.assertIn("get_GW_JTAG_fuses_gw5a_25a", out1)
        # Ensure frame ordering is sorted deterministically.
        self.assertLess(out1.index("(3, 9, 0)"), out1.index("(12, 44, 1)"))

        for bad_tile in ("-1,0", "12", "1,2,3", "a,b", ""):
            with self.assertRaises(ValueError):
                probe.parse_tile_arg(bad_tile)

        with self.assertRaises(ValueError):
            probe.emit_patch({"flipped_bits": "not-a-list"}, tile=(0, 0))

    def test_inspect_chipdb_json(self) -> None:
        sample_db = {
            "chip_flags": ["HAS_5A_IDES", "HAS_GW5A_DSP"],
            "compat_dict": {},
            "tiles": {
                "0,0": {"bels": {"LUT0": {"portmap": {"I0": "W0"}, "flags": []}}},
                "10,20": {"bels": {"GW_JTAG": {"portmap": {"TDO_ER1_I": "J_TDO1"}, "flags": []}}},
            },
            "shortval": {"42": {"JTAG_EN": [1, 2]}},
            "longval": {},
        }
        rep = probe.inspect_chipdb_obj(sample_db, "synthetic.json")
        self.assertIn("GW_JTAG bel", rep["present"])
        self.assertIn("shortval/longval JTAG entries", rep["present"])
        self.assertIn("compat_dict.JtagIns", rep["missing"])
        self.assertEqual(rep["bel_hits"][0]["tile"], "10,20")

    def test_cli_roundtrip_diff_and_emit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            base_p = self._write(d, "base.fs", _make_gw5a_header(2) + ["0" * 16, "0" * 16])
            jtag_p = self._write(d, "jtag.fs", _make_gw5a_header(2) + ["0" * 16, "1" + "0" * 15])
            diff_json = d / "diff.json"
            patch_txt = d / "patch.txt"

            rc = probe.main(
                ["diff-fs", "--base", str(base_p), "--jtag", str(jtag_p), "--json", str(diff_json)]
            )
            self.assertEqual(rc, 0)
            data = json.loads(diff_json.read_text(encoding="utf-8"))
            self.assertEqual(data["summary"]["total_flipped_bits"], 1)

            rc = probe.main(
                ["emit-patch", "--diff", str(diff_json), "--tile", "5,6", "--out", str(patch_txt)]
            )
            self.assertEqual(rc, 0)
            self.assertIn("(1, 0, 1)", patch_txt.read_text(encoding="utf-8"))

    def test_safety_no_flash_flags_or_opcodes(self) -> None:
        # Build forbidden tokens dynamically so this test file itself stays clean.
        forbidden_substrings = [
            "--write" + "-flash",
            "write" + "_flash",
            "0x" + "1b",
            "0x" + "3a",
        ]
        short_flag_re = re.compile(r"(?:^|[\s`'\"(=])-" + "f" + r"(?=$|[\s`'\",);:])")

        for path in sorted(HERE.iterdir()):
            if not path.is_file():
                continue
            text = path.read_text(encoding="utf-8")
            lower = text.lower()
            for token in forbidden_substrings:
                self.assertNotIn(token, lower, f"Forbidden token {token!r} found in {path.name}")
            match = short_flag_re.search(text)
            self.assertIsNone(match, f"Forbidden flash short flag found in {path.name}: {match}")


if __name__ == "__main__":
    unittest.main()
