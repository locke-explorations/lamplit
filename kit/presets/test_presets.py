#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Tests for kit/presets/: deterministic encoding, table invariants, and light.c ASan/UBSan checks."""
import pathlib
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import build_and_verify as bv  # noqa: E402


class PresetsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = bv.load_manifest()
        cls.presets = cls.manifest['presets']

    def test_expected_preset_count_and_distinctness(self):
        self.assertEqual(len(self.presets), 6)
        expected_files = {p['file'] for p in self.presets}
        actual_files = {p.name for p in HERE.glob('*.table')}
        self.assertEqual(actual_files, expected_files, 'unexpected or missing .table files in kit/presets/')

        blobs = [bv.encode_preset(p) for p in self.presets]
        self.assertEqual(len(set(blobs)), len(blobs), 'preset tables must be pairwise distinct')

    def test_deterministic_byte_for_byte_match(self):
        for p in self.presets:
            with self.subTest(preset=p['file']):
                encoded_once = bv.encode_preset(p)
                encoded_twice = bv.encode_preset(p)
                self.assertEqual(encoded_once, encoded_twice)
                disk = (HERE / p['file']).read_bytes()
                self.assertEqual(disk, encoded_once, f"{p['file']} differs from presets.json")

    def test_structural_invariants(self):
        for p in self.presets:
            with self.subTest(preset=p['file']):
                blob = (HERE / p['file']).read_bytes()
                self.assertIn(len(blob), (68, 132))
                ctrl = blob[-1]
                self.assertEqual(ctrl & ~0x03, 0)
                self.assertEqual(ctrl, 0x03 if len(blob) == 132 else 0x01)
                self.assertEqual(bv.validate_table_bytes(blob, p['file']), [])

                first_off = 64 if len(blob) == 132 else 0
                first = blob[first_off:first_off + 64]
                emit_count = sum(1 for m in first if m != bv.PLAIN and (m >> 4) > 0)
                occl_count = sum(1 for m in first if m != bv.PLAIN and (m & 0x0F) > 0)
                self.assertGreater(emit_count, 0)
                self.assertGreater(occl_count, 0)

                # Verify declared HUD slots are all $0F plain.
                for key, is_second, is_obj in (
                    ('first_bg', False, False),
                    ('first_obj', False, True),
                    ('second_bg', True, False),
                    ('second_obj', True, True),
                ):
                    for pal in p['hud_slots'].get(key, ()):
                        base = (0 if is_second else first_off) + (32 if is_obj else 0) + pal * 4
                        self.assertEqual(list(blob[base:base + 4]), [bv.PLAIN] * 4, f'{key} pal {pal}')

    def test_validator_negative_controls(self):
        sample_68 = bytearray((HERE / 'fireworks-night.table').read_bytes())
        sample_132 = bytearray((HERE / 'dungeon-torches.table').read_bytes())

        self.assertTrue(bv.validate_table_bytes(bytes(67), 'short'))
        self.assertTrue(bv.validate_table_bytes(bytes(133), 'long'))

        bad_upper = bytearray(sample_68)
        bad_upper[-1] = 0x05
        self.assertTrue(bv.validate_table_bytes(bytes(bad_upper), 'upper-bits'))

        bad_ctrl_68 = bytearray(sample_68)
        bad_ctrl_68[-1] = 0x03
        self.assertTrue(bv.validate_table_bytes(bytes(bad_ctrl_68), '68b-ctrl-03'))

        bad_ctrl_132 = bytearray(sample_132)
        bad_ctrl_132[-1] = 0x01
        self.assertTrue(bv.validate_table_bytes(bytes(bad_ctrl_132), '132b-ctrl-01'))

        bad_hud = bytearray(sample_68)
        bad_hud[28] = 0x00
        self.assertTrue(bv.validate_table_bytes(bytes(bad_hud), 'bad-hud'))

        no_emit = bytearray(sample_68)
        for i in range(64):
            if no_emit[i] != bv.PLAIN:
                no_emit[i] &= 0x0F
        self.assertTrue(bv.validate_table_bytes(bytes(no_emit), 'no-emit'))

        no_occl = bytearray(sample_68)
        for i in range(64):
            if no_occl[i] != bv.PLAIN:
                no_occl[i] &= 0xF0
        self.assertTrue(bv.validate_table_bytes(bytes(no_occl), 'no-occl'))

    def test_c_light_engine_render_and_negative_control(self):
        errors = bv.run_build_and_verify(verify_only=True, verbose=False)
        self.assertEqual(errors, [], f'C verifier failed: {errors}')

        # Negative control: stripping plain $0F from BG7 in a temp copy must fail non-zero.
        with tempfile.TemporaryDirectory(prefix='lamplit-preset-neg-') as td:
            tmpdir = pathlib.Path(td)
            verifier_bin = bv.compile_verifier(tmpdir)
            p = self.presets[0]  # dungeon-torches.table (132B)
            mutated = bytearray((HERE / p['file']).read_bytes())
            mutated[64 + 28 + 1] = 0x00  # clear BG7 color 1 plain $0F
            mut_path = tmpdir / 'mutated.table'
            mut_path.write_bytes(mutated)
            l_emit, l_floor, l_occl, l_hud, l_emit2 = bv.pick_probe_labels((HERE / p['file']).read_bytes())
            tc = p['test_colors']
            res = subprocess.run(
                [
                    str(verifier_bin), str(mut_path),
                    str(l_emit), str(l_floor), str(l_occl), str(l_hud),
                    str(bv.pack_rgb15(tc['emitter'])),
                    str(bv.pack_rgb15(tc['floor'])),
                    str(bv.pack_rgb15(tc['occluder'])),
                    str(bv.pack_rgb15(tc['hud'])),
                    str(l_emit2),
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res.returncode, 0, 'expected mutated plain-$0F table to fail C verifier')


if __name__ == '__main__':
    unittest.main()
