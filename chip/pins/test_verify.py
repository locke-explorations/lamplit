#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Unit tests for chip/pins/verify.py (no Apicula database required)."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import verify

CLS_ATTRVALS = {
    '1': 2,
    'SIG': 3,
    'INV': 4,
    'LSRMUX': 7,
    'SSRAM': 11,
}


def fuses_for_init(val):
    """Inverted Gowin LUT fuse set representing 16-bit INIT value."""
    return {b for b in range(16) if not ((val >> b) & 1)}


def valid_ram16sdp4_fixture(name='ram0', x=10, y=20, inits=(0x1234, 0xabcd, 0xffff, 0x0000)):
    params = {f'INIT_{i}': f'{inits[i]:016b}' for i in range(4)}
    cells = {
        name: {
            'type': 'RAM16SDP4',
            'attributes': {'NEXTPNR_BEL': f'X{x}Y{y}/RAM16SDP4'},
            'parameters': params,
        }
    }
    tile_bels = {f'LUT{i}': fuses_for_init(inits[i]) for i in range(4)}
    tile_bels['LUT4'] = set(range(16))
    tile_bels['LUT5'] = set(range(16))
    bels = {(y, x): tile_bels}
    cls_map = {
        (y, x, 0): {'MODE': CLS_ATTRVALS['SSRAM']},
        (y, x, 1): {'MODE': CLS_ATTRVALS['SSRAM']},
        (y, x, 2): {
            'MODE': CLS_ATTRVALS['SSRAM'],
            'LSRONMUX': CLS_ATTRVALS['LSRMUX'],
            'LSR_MUX_LSR': CLS_ATTRVALS['INV'],
            'CLKMUX_CLK': CLS_ATTRVALS['SIG'],
        },
        (y, x, 3): {'MODE': CLS_ATTRVALS['SSRAM']},
    }
    return cells, bels, cls_map


class TestVerify(unittest.TestCase):
    def test_xd_fixed_link_requires_matching_index(self):
        self.assertTrue(verify.is_fixed_xd_link('XD0', 'F0'))
        self.assertTrue(verify.is_fixed_xd_link('XD7', 'F7'))
        self.assertFalse(verify.is_fixed_xd_link('XD0', 'F1'))
        self.assertFalse(verify.is_fixed_xd_link('XD1', 'F0'))
        self.assertFalse(verify.is_fixed_xd_link('XD0', 'F00'))
        self.assertFalse(verify.is_fixed_xd_link('XD0', 'F0A'))
        self.assertFalse(verify.is_fixed_xd_link('XD', 'F'))

        want = {
            (1, 2, 'XD0', 'F0'),
            (1, 2, 'XD0', 'F1'),
            (1, 2, 'XD3', 'F2'),
            (1, 2, 'XD3', 'F3'),
            (1, 2, 'N1', 'F0'),
        }
        miss = verify.filter_missing_wires(want, set(), set())
        self.assertEqual(miss, {
            (1, 2, 'XD0', 'F1'),
            (1, 2, 'XD3', 'F2'),
            (1, 2, 'N1', 'F0'),
        })

    def test_dff_checks_and_dffe_requires_ce(self):
        cells = {
            'ff_ok': {'type': 'DFF', 'attributes': {'NEXTPNR_BEL': 'X1Y2/DFF0'}},
            'ff_re_ok': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X1Y2/DFF2'}},
            'ff_re_no_ce': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X1Y2/DFF4'}},
            'ff_re_ce_and_1': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X1Y2/DFF6'}},
            'ff_re_none': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X2Y2/DFF0'}},
            'ff_re_direct': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X2Y2/DFF2'}},
            'ff_re_wrong_base': {'type': 'DFFRE', 'attributes': {'NEXTPNR_BEL': 'X2Y2/DFF4'}},
            'ff_bad_kind': {'type': 'DFFR', 'attributes': {'NEXTPNR_BEL': 'X2Y2/DFF6'}},
        }
        bels = {
            (2, 1): {
                'DFF0': {'DFF'},
                'DFF2': {'DFFR'},
                'DFF4': {'DFFR'},
                'DFF6': {'DFFR'},
            },
            (2, 2): {
                'DFF0': {'DFFR'},
                'DFF2': {'DFFRE'},
                'DFF4': {'DFFS'},
                'DFF6': {'DFFS'},
            },
        }
        cls_map = {
            (2, 1, 0): {'CEMUX_1': CLS_ATTRVALS['1']},
            (2, 1, 1): {'CEMUX_CE': CLS_ATTRVALS['SIG']},
            (2, 1, 2): {'CEMUX_1': CLS_ATTRVALS['1']},
            (2, 1, 3): {'CEMUX_CE': CLS_ATTRVALS['SIG'], 'CEMUX_1': CLS_ATTRVALS['1']},
            (2, 2, 0): None,
            (2, 2, 2): {'CEMUX_CE': CLS_ATTRVALS['SIG']},
        }
        n, bad, ex = verify.check_dffs(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual(n, 8)
        self.assertEqual(bad, 5)
        self.assertEqual(ex[('DFFRE', 'missing CE')], 3)
        self.assertEqual(ex[('DFFRE', "['DFFS']")], 1)
        self.assertEqual(ex[('DFFR', "['DFFS']")], 1)

    def test_lut_checks_and_ssram_child_skip(self):
        cells = {
            'l_ok': {'type': 'LUT2', 'attributes': {'NEXTPNR_BEL': 'X3Y4/LUT0'}, 'parameters': {'INIT': '1000'}},
            'l_ffff': {'type': 'LUT4', 'attributes': {'NEXTPNR_BEL': 'X3Y4/LUT1'}, 'parameters': {'INIT': '1' * 16}},
            'l_bad': {'type': 'LUT4', 'attributes': {'NEXTPNR_BEL': 'X3Y4/LUT2'}, 'parameters': {'INIT': '1010101010101010'}},
            'ram0': {'type': 'RAM16SDP4', 'attributes': {'NEXTPNR_BEL': 'X5Y6/RAM16SDP4'}, 'parameters': {}},
            'ram0_LUT0': {'type': 'LUT4', 'attributes': {'NEXTPNR_BEL': 'X5Y6/LUT0'}, 'parameters': {'INIT': '0' * 16}},
        }
        bels = {
            (4, 3): {
                'LUT0': fuses_for_init(0x8888),
                'LUT1': set(),
                'LUT2': fuses_for_init(0x5555),
            },
            (6, 5): {
                'LUT0': fuses_for_init(0x1234),
            },
        }
        skip = verify.ssram_child_luts(cells)
        self.assertIn((6, 5, 'ram0_LUT0'), skip)
        n, bad, samples = verify.check_luts(cells, bels, skip_ssram_luts=skip)
        self.assertEqual(n, 3)
        self.assertEqual(bad, 1)
        self.assertEqual(samples[0][0], 'l_bad')

    def test_ram16sdp4_pass_and_mismatches(self):
        cells, bels, cls_map = valid_ram16sdp4_fixture()
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad, samples), (1, 0, []))

        # Default missing INIT_3 to 0x0000
        del cells['ram0']['parameters']['INIT_3']
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad), (1, 0))

        # Corrupt INIT_2 data LUT
        bels[(20, 10)]['LUT2'] = fuses_for_init(0xfeef)
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad), (1, 1))
        self.assertTrue(any('LUT2' in e for e in samples[0][2]))

        # Non-zero LUT4 (must stay all 16 fuses set on GW5A)
        cells, bels, cls_map = valid_ram16sdp4_fixture()
        bels[(20, 10)]['LUT4'] = set(range(15))
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad), (1, 1))
        self.assertTrue(any('LUT4' in e for e in samples[0][2]))

        # Missing SSRAM mode on CLS1
        cells, bels, cls_map = valid_ram16sdp4_fixture()
        cls_map[(20, 10, 1)] = {'MODE': 9}
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad), (1, 1))
        self.assertIn('CLS1.MODE!=SSRAM', samples[0][2])

        # Wrong CLS2 LSR_MUX_LSR / CLKMUX_CLK
        cells, bels, cls_map = valid_ram16sdp4_fixture()
        cls_map[(20, 10, 2)]['LSR_MUX_LSR'] = CLS_ATTRVALS['SIG']
        cls_map[(20, 10, 2)]['CLKMUX_CLK'] = CLS_ATTRVALS['INV']
        n, bad, samples = verify.check_ram16sdp4(cells, bels, lambda y, x, s: cls_map.get((y, x, s)), CLS_ATTRVALS)
        self.assertEqual((n, bad), (1, 1))
        self.assertIn('CLS2.LSR_MUX_LSR!=INV', samples[0][2])
        self.assertIn('CLS2.CLKMUX_CLK!=SIG', samples[0][2])


if __name__ == '__main__':
    unittest.main()
