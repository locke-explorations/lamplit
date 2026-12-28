# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Unit tests for music/composer.py."""
import hashlib
import runpy
import sys
import unittest
from pathlib import Path

MUSIC_DIR = Path(__file__).resolve().parent
if str(MUSIC_DIR) not in sys.path:
    sys.path.insert(0, str(MUSIC_DIR))

from composer import HALF, NOTES, QUARTER, THIN, Song, midi, note_number, pitch, saw, to_steps  # noqa: E402

SKYFIRE_SHA256 = 'cf855d1971d93e181e7105bd5df714e12588886554d0a5832380368c273c44bf'
EXAMPLE_SHA256 = 'c88b19b094b5c616b41f94ed03838c2bad2c194e1a4963b9a8c7f133b482c3a1'


class TestBaselineSongs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = (MUSIC_DIR / 'engine.s').read_text(encoding='utf-8')

    def _compile_song(self, filename):
        song = runpy.run_path(str(MUSIC_DIR / 'songs' / filename))['song']
        return song, song.source(self.engine)

    def test_skyfire_byte_for_byte(self):
        song, src = self._compile_song('skyfire.py')
        self.assertEqual(song.day, 5376)
        self.assertEqual(len(src), 24633)
        self.assertEqual(hashlib.sha256(src.encode('utf-8')).hexdigest(), SKYFIRE_SHA256)

    def test_example_byte_for_byte(self):
        song, src = self._compile_song('example.py')
        self.assertEqual(song.day, 896)
        self.assertEqual(len(src), 14070)
        self.assertEqual(hashlib.sha256(src.encode('utf-8')).hexdigest(), EXAMPLE_SHA256)


class TestNotesAndWaves(unittest.TestCase):
    def test_midi_and_note_number(self):
        self.assertEqual(midi('C2'), 36)
        self.assertEqual(midi('A4'), 69)
        self.assertEqual(midi('F#5'), 78)
        self.assertEqual(midi('Bb3'), 58)
        self.assertEqual(midi('C-1'), 0)

        self.assertEqual(note_number('C2'), 1)
        self.assertEqual(note_number('D#9'), NOTES)
        self.assertEqual(note_number('C1', wave=True), 1)
        self.assertEqual(note_number('D#8', wave=True), NOTES)

        for bad in ('', 'H4', 'C', 'C10', 'C#', 42, None):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    midi(bad)

        for note, wave in (('B1', False), ('E9', False), ('B0', True), ('E8', True)):
            with self.subTest(note=note, wave=wave):
                with self.assertRaises(ValueError):
                    note_number(note, wave=wave)

    def test_pitch_bounds(self):
        pitches = [pitch(n) for n in range(1, NOTES + 1)]
        self.assertTrue(all(0 <= p <= 2047 for p in pitches))
        self.assertEqual(pitches, sorted(pitches))

    def test_to_steps_flat_and_silent(self):
        self.assertEqual(to_steps([0] * 32), [8] * 32)
        self.assertEqual(to_steps([5.0] * 32), [8] * 32)
        self.assertEqual(to_steps([0.1] * 32), [8] * 32)
        self.assertEqual(to_steps(saw(0)), [8] * 32)
        self.assertEqual(to_steps(0 for _ in range(32)), [8] * 32)

    def test_to_steps_length_validation(self):
        for n in (0, 1, 16, 31, 33, 64):
            with self.subTest(n=n):
                with self.assertRaises(ValueError):
                    to_steps([0] * n)

    def test_to_steps_non_flat_range(self):
        steps = to_steps(saw(4, 0.9))
        self.assertEqual(len(steps), 32)
        self.assertTrue(all(isinstance(s, int) and 0 <= s <= 15 for s in steps))
        self.assertEqual(min(steps), 0)
        self.assertEqual(max(steps), 15)


class TestSongInit(unittest.TestCase):
    def test_valid_inits(self):
        self.assertEqual(Song('a', half=1, bars=1).day, 224)
        self.assertEqual(Song('b', half=64, bars=2).day, 28672)
        self.assertEqual(Song('c', half=1, bars=128).day, 28672)
        self.assertEqual(Song('d', half=127, bars=1).day, 28448)
        self.assertEqual(Song('e', half=1, bars=4, speed=(1, 2), echo=0, upper=0).speed, (1, 2))
        self.assertEqual(Song('f', half=1, bars=4, speed=[8, 6], echo=15, upper=512).speed, (8, 6))

    def test_invalid_half_and_bars(self):
        cases = [
            dict(half=0, bars=4),
            dict(half=-1, bars=4),
            dict(half=True, bars=4),
            dict(half=1.5, bars=4),
            dict(half=1, bars=0),
            dict(half=1, bars=-4),
            dict(half=1, bars=3),
            dict(half=1, bars=6),
            dict(half=1, bars=False),
            dict(half=1, bars=4.0),
            dict(half=33, bars=4),   # 264 > 256 bars
            dict(half=1, bars=256),  # 512 > 256 bars
            dict(half=128, bars=1),  # 2 * HALF == 256 overflows 8-bit cp in engine.s
        ]
        for kwargs in cases:
            with self.subTest(kwargs=kwargs):
                with self.assertRaises(ValueError):
                    Song('bad', **kwargs)

    def test_invalid_speed_echo_upper(self):
        bad_speeds = [
            (0, 7), (7, 0), (-1, 7), (7, -1), (7, 1), (1, 1),
            (256, 7), (7, 256), (7,), (7, 7, 7), '77', b'77',
            (7.0, 7), (True, 7), None, 7,
        ]
        for speed in bad_speeds:
            with self.subTest(speed=speed):
                with self.assertRaises(ValueError):
                    Song('bad', half=1, bars=4, speed=speed)

        for echo in (-1, 16, 256, True, 1.5):
            with self.subTest(echo=echo):
                with self.assertRaises(ValueError):
                    Song('bad', half=1, bars=4, echo=echo)

        for upper in (-1, True, 1.5):
            with self.subTest(upper=upper):
                with self.assertRaises(ValueError):
                    Song('bad', half=1, bars=4, upper=upper)


class TestMacroAndInstruments(unittest.TestCase):
    def test_macro_validation_and_dedup(self):
        s = Song('m', half=1, bars=1)
        idx1 = s.macro([(HALF, 0), (QUARTER, 12)], loop=0)
        idx2 = s.macro([(HALF, 0), (QUARTER, 12)], loop=0)
        self.assertEqual(idx1, 0)
        self.assertEqual(idx2, 0)

        with self.assertRaises(ValueError):
            s.macro([])
        for bad_loop in (-1, 2, 10, True, 0.5):
            with self.subTest(bad_loop=bad_loop):
                with self.assertRaises(ValueError):
                    s.macro([(HALF, 0), (QUARTER, 0)], loop=bad_loop)
        for bad_step in ((-1, 0), (4, 0), (True, 0), (0, -32), (0, 32), (0, False), (0,), 'ab'):
            with self.subTest(bad_step=bad_step):
                with self.assertRaises(ValueError):
                    s.macro([bad_step])

    def test_macro_size_limit_no_mutation_on_error(self):
        s = Song('m', half=1, bars=1)
        s.macro([(HALF, 0)] * 250)
        before = list(s.macros)
        with self.assertRaises(ValueError):
            s.macro([(QUARTER, 1)] * 10)
        self.assertEqual(s.macros, before)

    def test_instrument_validation(self):
        s = Song('i', half=1, bars=1, speed=(8, 6))
        with self.assertRaises(ValueError):
            s.pulse('g', 0xF1, [(HALF, 0)], gate=2)

        s = Song('i', half=1, bars=1)
        before_macros = list(s.macros)
        with self.assertRaises(ValueError):
            s.pulse('badpan', 0xF1, [(HALF, 0)], pan='CENTER')
        self.assertEqual(s.macros, before_macros)

        for bad_name in ('', 'a b', ' lead', 123):
            with self.subTest(bad_name=bad_name):
                with self.assertRaises(ValueError):
                    s.pulse(bad_name, 0xF1, [(HALF, 0)])

        with self.assertRaises(ValueError):
            s.pulse('v', 0xF1, [(HALF, 0)], vibrato=(0, 4))
        with self.assertRaises(ValueError):
            s.pulse('v', 0xF1, [(HALF, 0)], vibrato=(-1, 1))
        with self.assertRaises(ValueError):
            s.pulse('s', 0xF1, [(HALF, 0)], slide=16)
        with self.assertRaises(ValueError):
            s.pulse('s', 0xF1, [(HALF, 0)], slide=-1)
        with self.assertRaises(ValueError):
            s.pulse('e', 256, [(HALF, 0)])
        with self.assertRaises(ValueError):
            s.chord('c', 0xC3, [])
        with self.assertRaises(ValueError):
            s.chord('c', 0xC3, [0, 4, 7], widths=())

        for idx in range(31):
            s.pulse(f'p{idx}', 0xC3, [(HALF, 0)])
        with self.assertRaises(ValueError):
            s.pulse('p31', 0xC3, [(HALF, 0)])
        # Updating an existing instrument is still allowed at capacity
        s.pulse('p0', 0xD3, [(QUARTER, 0)])


class TestDrum(unittest.TestCase):
    def test_drum_sign_pan_and_hits_validation(self):
        s = Song('d', half=1, bars=1)
        s.drum('k', [(0xF1, 0x43, 1)], pan='LR')

        for bad_sign in ('', 'kk', '.', '-', ' ', 1, None):
            with self.subTest(bad_sign=bad_sign):
                with self.assertRaises(ValueError):
                    s.drum(bad_sign, [(0xF1, 0x43, 1)])

        # Duplicate sign
        before_data = list(s.drum_data)
        with self.assertRaises(ValueError):
            s.drum('k', [(0xA1, 0x20, 1)])
        self.assertEqual(s.drum_data, before_data)

        # Invalid pan raises ValueError (not KeyError)
        for bad_pan in ('C', 'RL', '', None):
            with self.subTest(bad_pan=bad_pan):
                with self.assertRaises(ValueError):
                    s.drum('s', [(0xF1, 0x31, 1)], pan=bad_pan)

        # Invalid hit entries
        for bad_hit in ((0xFF, 0x31, 1), (-1, 0x31, 1), (0xF1, 256, 1), (0xF1, 0x31, 0), (0xF1, 0x31, 256), (0xF1, 0x31), 'abc'):
            with self.subTest(bad_hit=bad_hit):
                with self.assertRaises(ValueError):
                    s.drum('x', [bad_hit])

    def test_drum_count_limit_125(self):
        s = Song('d', half=1, bars=1)
        chars = [chr(c) for c in range(33, 200) if chr(c) not in '.- ']
        for ch in chars[:125]:
            s.drum(ch, [])
        self.assertEqual(len(s.drums), 125)
        self.assertEqual(len(s.drum_data), 250)
        with self.assertRaises(ValueError):
            s.drum(chars[125], [])
        self.assertEqual(len(s.drums), 125)
        self.assertEqual(len(s.drum_data), 250)

    def test_drum_byte_limit_no_mutation_on_error(self):
        s = Song('d', half=1, bars=1)
        s.drum('a', [(0xF1, 0x10, 1)] * 84)  # 1 + 252 + 1 = 254 bytes
        before_drums = dict(s.drums)
        before_data = list(s.drum_data)
        with self.assertRaises(ValueError):
            s.drum('b', [(0xF1, 0x10, 1)])
        self.assertEqual(s.drums, before_drums)
        self.assertEqual(s.drum_data, before_data)


class TestTuneBeatLow(unittest.TestCase):
    def setUp(self):
        self.song = Song('t', half=1, bars=1)
        self.song.filter_waves()
        self.song.wave('bass', 0, 0, 0, [(1, 0)])
        self.song.pulse('lead', 0xC4, [(HALF, 0)])
        self.song.drum('k', [(0xF1, 0x43, 1)])

    def test_tune_unknown_instrument(self):
        with self.assertRaisesRegex(ValueError, 'unknown instrument'):
            self.song.tune('@missing C5.16')
        with self.assertRaisesRegex(ValueError, 'unknown instrument'):
            self.song.tune('@ C5.16')

    def test_tune_step_range_validation(self):
        for bad in (
            '@lead C5.0 D5.16',
            '@lead C5.-2 D5.18',
            '@lead C5.17 D5.-1',
            '@lead C5.18 D5.-2',
            '@lead C5.20',
            '@lead C5. D5.15',
            '@lead C5.abc D5.15',
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    self.song.tune(bad)

    def test_tune_empty_and_malformed_notes(self):
        for bad in (
            '@lead .4 C5.12',
            '@lead ~ C5.16',
            '@lead ~.4 C5.12',
            '@lead -=.16',
            '@lead =*.16',
            '@lead -=*.16',
            '@lead ~-.4 C5.12',
            '@lead ~=.4 C5.12',
            '@lead ~*.4 C5.12',
            '@lead C5.8',
            '',
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    self.song.tune(bad)

    def test_tune_valid_encoding(self):
        idx = self.song.tune('@lead C5.3 -.1 =.4 ~D5.2 *.6')
        pat = self.song.patterns[idx]
        lead_op = 0x90 + list(self.song.instruments).index('lead')
        self.assertEqual(pat, (
            lead_op,
            0x7F + 3, note_number('C5'),
            0x7F + 1, 0,
            0x7F + 4, 0x7F,
            0xC0, 0x7F + 2, note_number('D5'),
            0x7F + 6, 0x7E,
        ))
        # Bare notes default to 1 step
        idx_bare = self.song.tune('@lead ' + ' '.join(['C5'] * 16))
        self.assertEqual(self.song.patterns[idx_bare], (lead_op, 0x80) + (note_number('C5'),) * 16)

    def test_beat_and_low_validation(self):
        with self.assertRaises(ValueError):
            self.song.beat('k.k.k.')
        with self.assertRaisesRegex(ValueError, 'unknown drum'):
            self.song.beat('k.x.k.x.k.x.k.x.')
        pat_idx = self.song.beat('.... k... -... k...')
        self.assertEqual(self.song.patterns[pat_idx], (0x83, 0x7F, 1, 0, 1))
        pat_idx2 = self.song.beat('k... -... .... k...')
        self.assertEqual(self.song.patterns[pat_idx2], (0x83, 1, 0x87, 0, 0x83, 1))

        with self.assertRaises(ValueError):
            self.song.low('K.b.', dict(b='E2'))
        with self.assertRaisesRegex(ValueError, 'unknown note sign'):
            self.song.low('K.x.K.x.K.x.K.x.', dict(b='E2'))
        low_idx = self.song.low('K.b.K.b.K.b.K.b.', dict(b='E2'))
        self.assertIsInstance(low_idx, int)


class TestPartAndSource(unittest.TestCase):
    def setUp(self):
        self.engine = (MUSIC_DIR / 'engine.s').read_text(encoding='utf-8')
        self.song = Song('mini', half=2, bars=2)
        self.song.filter_waves()
        self.song.wave('bass', 0, 0, 0, [(1, 0)])
        self.song.pulse('lead', 0xC4, [(THIN, 0)])
        self.song.drum('k', [(0xF1, 0x43, 1)])
        self.bar = self.song.tune('@lead C5.16')
        self.low_bar = self.song.low('K.b.K.b.K.b.K.b.', dict(b='E2'))
        self.beat_bar = self.song.beat('k...k...k...k...')

    def test_part_index_and_shift_validation(self):
        v = [self.bar, self.bar]
        for bad_num in (-1, -4, 4, 5, True, 0.5):
            with self.subTest(bad_num=bad_num):
                with self.assertRaises(ValueError):
                    self.song.part(bad_num, v, v, v, v)
        self.assertEqual(self.song.parts, [None] * 4)

        for bad_shift in (-129, 128, True, 1.5):
            with self.subTest(bad_shift=bad_shift):
                with self.assertRaises(ValueError):
                    self.song.part(0, v, v, v, v, shift=bad_shift)

        with self.assertRaises(ValueError):
            self.song.part(0, [self.bar], v, v, v)

    def test_source_validation_and_generation(self):
        with self.assertRaises(ValueError):
            self.song.source(self.engine)

        for p in range(4):
            self.song.part(p, [self.bar] * 2, [self.bar] * 2, [self.low_bar] * 2, [self.beat_bar] * 2, shift=p - 1)

        src = self.song.source(self.engine)
        self.assertIn('SPEED_EVEN = 7\nSPEED_ODD = 7\nHALF = 2\nBARS = 2\nBARLOG = 1\nECHO_ROWS = 3\nPAGE\t= 0xCC', src)

        self.song.loud = [7] * 7
        with self.assertRaises(ValueError):
            self.song.source(self.engine)

        for bad_loud in (-1, 8, True):
            with self.subTest(bad_loud=bad_loud):
                self.song.loud = [7] * 7 + [bad_loud]
                with self.assertRaises(ValueError):
                    self.song.source(self.engine)

        self.song.loud = [7] * 8
        with self.assertRaises(ValueError):
            self.song.source('not an engine file')

        self.song.waves.append([0] * 31)
        with self.assertRaises(ValueError):
            self.song.source(self.engine)


if __name__ == '__main__':
    unittest.main()
