# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Unit and integration tests for music/build.py."""
import contextlib
import io
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

MUSIC_DIR = Path(__file__).resolve().parent
if str(MUSIC_DIR) not in sys.path:
    sys.path.insert(0, str(MUSIC_DIR))

import build  # noqa: E402


MINIMAL_SONG_TEMPLATE = """\
# SPDX-License-Identifier: MIT
from composer import HALF, Song

song = Song({name!r}, half=1, bars=1)
song.filter_waves()
song.wave('bass', 0, 0, 0, [(1, 0)])
song.pulse('lead', 0xC4, [(HALF, 0)])
song.drum('k', [(0xF1, 0x43, 1)])
bar = song.tune('@lead C5.16')
low = song.low('K.b.K.b.K.b.K.b.', dict(b='E2'))
beat = song.beat('k...k...k...k...')
song.part(0, [bar], [bar], [low], [beat])
song.part(1, [bar], [bar], [low], [beat])
"""


def _make_executable(path, script_body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(script_body, encoding='utf-8', newline='\n')
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


class TestValidateSongName(unittest.TestCase):
    def test_valid_names(self):
        for name in ('skyfire', 'example', 'a', '0', 'my-song_01', 'track.v2', 'Song123'):
            with self.subTest(name=name):
                self.assertEqual(build.validate_song_name(name), name)

    def test_rejects_unsafe_names(self):
        bad_names = [
            '',
            None,
            123,
            b'skyfire',
            '.',
            '..',
            '.hidden',
            '../escape',
            '..\\escape',
            'a/b',
            'a\\b',
            '/abs',
            '\\abs',
            'foo/',
            'foo\\',
            'foo..bar',
            'trailing.',
            'foo\x00bar',
            'foo\nbar',
            'foo\tbar',
            'foo bar',
            'C:',
            'C:foo',
            'C:\\foo',
            'foo:bar',
            '-o',
            '--help',
            '-skyfire',
            'CON',
            'con',
            'PRN',
            'AUX',
            'NUL',
            'COM1',
            'com9',
            'LPT1',
            'lpt9',
            'CON.txt',
            'nul.gbc',
            'foo*bar',
            'foo?bar',
            'café',
            'a' * (build.MAX_SONG_NAME_LEN + 1),
        ]
        for bad in bad_names:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    build.validate_song_name(bad)


class TestDisplayPath(unittest.TestCase):
    def test_relative_path_normal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            child = root / 'sub' / 'music.s'
            self.assertEqual(build.display_path(child, start=root), os.path.join('sub', 'music.s'))

    def test_relpath_value_error_falls_back_to_full_path(self):
        target = Path('/some/other/mount/music.s')
        with mock.patch('build.os.path.relpath', side_effect=ValueError('different mounts')):
            self.assertEqual(build.display_path(target), str(target))


class TestFindLcc(unittest.TestCase):
    def test_prefers_gbdk_home_bin_over_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            gbdk_lcc = root / 'gbdk' / 'bin' / 'lcc'
            path_lcc = root / 'pathbin' / 'lcc'
            _make_executable(gbdk_lcc, '#!/bin/sh\nexit 0\n')
            _make_executable(path_lcc, '#!/bin/sh\nexit 0\n')
            with mock.patch.dict(os.environ, {'GBDK_HOME': str(root / 'gbdk'), 'PATH': str(root / 'pathbin')}, clear=False):
                self.assertEqual(Path(build.find_lcc()).resolve(), gbdk_lcc.resolve())

    def test_falls_back_to_path_when_gbdk_home_unset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path_lcc = root / 'pathbin' / 'lcc'
            _make_executable(path_lcc, '#!/bin/sh\nexit 0\n')
            env = {'PATH': str(root / 'pathbin')}
            with mock.patch.dict(os.environ, env, clear=False):
                os.environ.pop('GBDK_HOME', None)
                self.assertEqual(Path(build.find_lcc()).resolve(), path_lcc.resolve())

    def test_falls_back_to_path_when_gbdk_home_missing_or_bad(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path_lcc = root / 'pathbin' / 'lcc'
            _make_executable(path_lcc, '#!/bin/sh\nexit 0\n')

            empty_home = root / 'empty_gbdk'
            empty_home.mkdir()
            file_bin_home = root / 'file_bin_gbdk'
            file_bin_home.mkdir()
            (file_bin_home / 'bin').write_text('not a directory', encoding='utf-8')

            for bad_home in (str(root / 'missing'), str(empty_home), str(file_bin_home), '   '):
                with self.subTest(bad_home=bad_home):
                    with mock.patch.dict(os.environ, {'GBDK_HOME': bad_home, 'PATH': str(root / 'pathbin')}, clear=False):
                        self.assertEqual(Path(build.find_lcc()).resolve(), path_lcc.resolve())

    def test_returns_none_when_neither_gbdk_home_nor_path_has_lcc(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            empty_path = root / 'empty_path'
            empty_path.mkdir()
            with mock.patch.dict(os.environ, {'GBDK_HOME': str(root / 'missing'), 'PATH': str(empty_path)}, clear=False):
                self.assertIsNone(build.find_lcc())


class TestBuildMain(unittest.TestCase):
    def _run_main(self, argv, build_dir, env_overrides=None):
        stdout, stderr = io.StringIO(), io.StringIO()
        env = dict(os.environ)
        if env_overrides:
            for k, v in env_overrides.items():
                if v is None:
                    env.pop(k, None)
                else:
                    env[k] = v
        with mock.patch.dict(os.environ, env, clear=True):
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                rc = build.main(argv, build_dir=build_dir)
        return rc, stdout.getvalue(), stderr.getvalue()

    def test_builds_skyfire_without_lcc_and_clear_messages(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            empty_path = root / 'empty_path'
            empty_path.mkdir()
            out_root = root / 'out'

            # Unset GBDK_HOME
            rc, out, err = self._run_main(
                [str(MUSIC_DIR / 'songs' / 'skyfire.py')],
                build_dir=out_root,
                env_overrides={'GBDK_HOME': None, 'PATH': str(empty_path)},
            )
            self.assertEqual(rc, 0)
            self.assertEqual(err, '')
            self.assertIn('skyfire: 48 bars', out)
            self.assertIn('no test cartridge: lcc not found on PATH', out)
            music_s = out_root / 'skyfire' / 'music.s'
            self.assertTrue(music_s.is_file())
            self.assertNotIn(b'\r', music_s.read_bytes())

            # Bad GBDK_HOME reports the checked path clearly
            bad_home = root / 'no-such-gbdk'
            rc2, out2, err2 = self._run_main(
                [str(MUSIC_DIR / 'songs' / 'skyfire.py')],
                build_dir=out_root,
                env_overrides={'GBDK_HOME': str(bad_home), 'PATH': str(empty_path)},
            )
            self.assertEqual(rc2, 0)
            self.assertEqual(err2, '')
            self.assertIn(str(bad_home / 'bin'), out2)
            self.assertIn('no test cartridge', out2)

    def test_builds_cartridge_with_fake_lcc_and_gbdk_fallback_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_root = root / 'out'
            path_bin = root / 'pathbin'
            args_log = root / 'lcc_args.txt'
            _make_executable(
                path_bin / 'lcc',
                '#!/bin/sh\n'
                f'printf "%s\\n" "$@" > "{args_log}"\n'
                'out=""\n'
                'while [ "$#" -gt 0 ]; do\n'
                '  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi\n'
                'done\n'
                'printf "FAKEGBC" > "$out"\n',
            )
            rc, out, err = self._run_main(
                [str(MUSIC_DIR / 'songs' / 'example.py')],
                build_dir=out_root,
                env_overrides={'GBDK_HOME': str(root / 'bad_gbdk'), 'PATH': f'{path_bin}:/usr/bin:/bin'},
            )
            self.assertEqual(rc, 0)
            self.assertIn('warning: GBDK_HOME', err)
            self.assertIn('falling back to', err)
            self.assertIn('example.gbc', out)
            gbc = out_root / 'example' / 'example.gbc'
            self.assertEqual(gbc.read_bytes(), b'FAKEGBC')
            self.assertTrue((out_root / 'example' / 'player.c').is_file())
            logged = args_log.read_text(encoding='utf-8').splitlines()
            self.assertEqual(logged, ['-Wm-yC', '-Wm-yt0', '-DHALF_DAY=448', '-o', 'example.gbc', 'player.c', 'music.s'])

    def test_failed_lcc_returns_nonzero_and_removes_stale_gbc(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_root = root / 'out'
            gbdk = root / 'gbdk'
            _make_executable(gbdk / 'bin' / 'lcc', '#!/bin/sh\nexit 3\n')
            stale = out_root / 'example' / 'example.gbc'
            stale.parent.mkdir(parents=True, exist_ok=True)
            stale.write_bytes(b'STALE')

            rc, out, err = self._run_main(
                [str(MUSIC_DIR / 'songs' / 'example.py')],
                build_dir=out_root,
                env_overrides={'GBDK_HOME': str(gbdk), 'PATH': '/usr/bin:/bin'},
            )
            self.assertEqual(rc, 3)
            self.assertIn('lcc failed with exit code 3', err)
            self.assertNotIn('example.gbc', out)
            self.assertFalse(stale.exists())

    def test_rejects_path_traversal_and_symlink_escape(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_root = root / 'out'
            out_root.mkdir()

            for bad_name in ('../pwn', 'a/b', 'C:evil', 'CON', '', 'bad\x00name'):
                song_py = root / 'bad_song.py'
                song_py.write_text(MINIMAL_SONG_TEMPLATE.format(name=bad_name), encoding='utf-8')
                rc, out, err = self._run_main(
                    [str(song_py)],
                    build_dir=out_root,
                    env_overrides={'GBDK_HOME': None, 'PATH': str(root)},
                )
                self.assertEqual(rc, 1, msg=f'expected failure for {bad_name!r}')
                self.assertIn('error:', err)
                self.assertEqual(out, '')
                self.assertFalse((root / 'pwn').exists())
                self.assertEqual(list(out_root.iterdir()), [])

            # Symlink pointing outside build_root
            outside = root / 'outside'
            outside.mkdir()
            (out_root / 'linked').symlink_to(outside)
            song_py = root / 'sym_song.py'
            song_py.write_text(MINIMAL_SONG_TEMPLATE.format(name='linked'), encoding='utf-8')
            rc, out, err = self._run_main(
                [str(song_py)],
                build_dir=out_root,
                env_overrides={'GBDK_HOME': None, 'PATH': str(root)},
            )
            self.assertEqual(rc, 1)
            self.assertIn('escapes build directory', err)
            self.assertEqual(list(outside.iterdir()), [])

    def test_error_exit_codes_and_no_partial_output_on_invalid_song(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_root = root / 'out'

            # Too many arguments
            rc, _, err = self._run_main(['a.py', 'b.py'], build_dir=out_root)
            self.assertEqual(rc, 2)
            self.assertIn('usage:', err)

            # Missing song file
            rc, _, err = self._run_main([str(root / 'missing.py')], build_dir=out_root)
            self.assertEqual(rc, 1)
            self.assertIn('song file not found', err)

            # File without `song`
            no_song = root / 'nosong.py'
            no_song.write_text('x = 1\n', encoding='utf-8')
            rc, _, err = self._run_main([str(no_song)], build_dir=out_root)
            self.assertEqual(rc, 1)
            self.assertIn("did not define 'song'", err)

            # Song that fails song.source() does not create output directory
            incomplete = root / 'incomplete.py'
            incomplete.write_text('from composer import Song\nsong = Song("broken", half=1, bars=1)\n', encoding='utf-8')
            rc, _, err = self._run_main([str(incomplete)], build_dir=out_root)
            self.assertEqual(rc, 1)
            self.assertIn('part 0 is missing', err)
            self.assertFalse((out_root / 'broken').exists())

    def test_utf8_io_under_c_locale(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_root = root / 'out'
            # Embed a non-ASCII UTF-8 comment via a song wrapper that checks UTF-8 read/write under LC_ALL=C.
            driver = (
                'import sys; from pathlib import Path\n'
                f'sys.path.insert(0, {str(MUSIC_DIR)!r})\n'
                'import build\n'
                'orig_read = Path.read_text\n'
                'def patched_read(self, *args, **kwargs):\n'
                '    if self.name == "engine.s":\n'
                '        assert kwargs.get("encoding") == "utf-8", f"missing utf-8 encoding: {kwargs}"\n'
                '        return ";; UTF-8 check: \\u266a\\u266b\\n" + orig_read(self, *args, **kwargs)\n'
                '    return orig_read(self, *args, **kwargs)\n'
                'Path.read_text = patched_read\n'
                f'rc = build.main([{str(MUSIC_DIR / "songs" / "example.py")!r}], build_dir={str(out_root)!r})\n'
                'raise SystemExit(rc)\n'
            )
            env = {k: v for k, v in os.environ.items() if not k.startswith('LC_') and k not in ('LANG', 'GBDK_HOME')}
            env.update({'LC_ALL': 'C', 'LANG': 'C', 'PYTHONUTF8': '0', 'PATH': str(root)})
            proc = subprocess.run([sys.executable, '-c', driver], env=env, capture_output=True, text=True, check=False)
            self.assertEqual(proc.returncode, 0, msg=f'stdout={proc.stdout!r}\nstderr={proc.stderr!r}')
            written = (out_root / 'example' / 'music.s').read_bytes()
            self.assertTrue(written.startswith(';; UTF-8 check: ♪♫\n'.encode('utf-8')))
            self.assertNotIn(b'\r', written)


if __name__ == '__main__':
    unittest.main()
