#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Unit tests for repository checks and HTML/core/state build generators: python3 tools/test_checks.py."""
import base64
import contextlib
import gzip
import hashlib
import io
import json
import lzma
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import warnings
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))

import check_player
import check_recordings
import check_repo


def _b64_gz(payload):
    return base64.b64encode(gzip.compress(payload, 9, mtime=0)).decode('ascii')


def _make_play_page(games):
    raw = json.dumps(games, ensure_ascii=False, allow_nan=False).replace('</', '<\\/')
    return f'<!doctype html><script>const GAMES = {raw}</script>\n'


def _make_companion(scene, payload, header=None):
    if header is None:
        header = f'/* {scene}, from the Lamplit project, GPL-3.0-only. Source and credits: https://github.com/locke-explorations/lamplit */'
    raw = json.dumps(payload, allow_nan=False)
    return f"{header}\nscene('{scene}', {raw})\n", f'{len(raw) / 1e6:.1f}'


class CheckPlayerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()

    def _write_valid_player(self):
        rom_inline = _b64_gz(b'inline-rom')
        rom_ext = _b64_gz(b'external-rom')
        rom_ucity = _b64_gz(b'ucity-rom')
        table_bytes = b'T' * 68
        state_bytes = b'S' * 16
        (self.root / 'emulator/web').mkdir(parents=True)
        (self.root / 'emulator/web/ucity-night.table').write_bytes(table_bytes)
        (self.root / 'emulator/web/city.state').write_bytes(state_bytes)

        ext_script, ext_mb = _make_companion('pond', {'rom': rom_ext})
        ucity_payload = {
            'rom': rom_ucity,
            'table': base64.b64encode(table_bytes).decode('ascii'),
            'state': base64.b64encode(state_bytes).decode('ascii'),
        }
        ucity_script, ucity_mb = _make_companion('ucity', ucity_payload)

        play_dir = self.root / 'play'
        play_dir.mkdir()
        (play_dir / 'pond.js').write_text(ext_script, encoding='utf-8', newline='\n')
        (play_dir / 'ucity.js').write_text(ucity_script, encoding='utf-8', newline='\n')

        games = [
            {'id': 'garden', 'name': 'Garden', 'rom': rom_inline},
            {'id': 'pond', 'name': 'Pond', 'mb': ext_mb},
            {'id': 'ucity', 'name': 'µCity', 'mb': ucity_mb},
        ]
        (self.root / 'play.html').write_text(_make_play_page(games), encoding='utf-8', newline='\n')
        return games, play_dir

    def test_valid_player_passes(self):
        self._write_valid_player()
        self.assertEqual(check_player.check(self.root), 3)

    def test_scenes_validation(self):
        rom = _b64_gz(b'x')
        with self.assertRaisesRegex(ValueError, 'one GAMES declaration'):
            check_player.scenes('<html></html>')
        double = _make_play_page([{'id': 'a', 'rom': rom}]) * 2
        with self.assertRaisesRegex(ValueError, 'one GAMES declaration'):
            check_player.scenes(double)
        with self.assertRaisesRegex(ValueError, 'nonempty list'):
            check_player.scenes(_make_play_page([]))
        with self.assertRaisesRegex(ValueError, 'differs from the format'):
            check_player.scenes('<script>const GAMES = [{"id":"a"}]</script>')
        for bad_id in ('', 'bad..id', 'trailing.', 'café', 'a/b'):
            with self.subTest(bad_id=bad_id):
                with self.assertRaisesRegex(ValueError, 'valid ID'):
                    check_player.scenes(_make_play_page([{'id': bad_id, 'rom': rom}]))
        # Case-insensitive duplicate scene IDs are rejected.
        with self.assertRaisesRegex(ValueError, 'repeated scene ID'):
            check_player.scenes(_make_play_page([{'id': 'Pond', 'rom': rom}, {'id': 'pond', 'rom': rom}]))

    def test_companion_and_filesystem_checks(self):
        games, play_dir = self._write_valid_player()

        # Malformed credits (including injected */) and wrong scene registration.
        bad_script, _ = _make_companion('pond', {'rom': _b64_gz(b'x')}, header='/* x */ y. Source and credits: https://github.com/locke-explorations/lamplit */')
        with self.assertRaisesRegex(ValueError, 'credits'):
            check_player.companion('pond', bad_script)
        wrong_id_script, _ = _make_companion('other', {'rom': _b64_gz(b'x')})
        with self.assertRaisesRegex(ValueError, 'registration'):
            check_player.companion('pond', wrong_id_script)

        # Inline scene must not declare mb.
        bad_games = [dict(games[0], mb='0.1'), games[1], games[2]]
        (self.root / 'play.html').write_text(_make_play_page(bad_games), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'inline scene'):
            check_player.check(self.root)
        (self.root / 'play.html').write_text(_make_play_page(games), encoding='utf-8')

        # Wrong MB size in play.html.
        bad_mb = [games[0], dict(games[1], mb='9.9'), games[2]]
        (self.root / 'play.html').write_text(_make_play_page(bad_mb), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'expected .* MB'):
            check_player.check(self.root)
        (self.root / 'play.html').write_text(_make_play_page(games), encoding='utf-8')

        # Bad base64 in optional table field.
        bad_table_games = [dict(games[0], table='not valid base64!'), games[1], games[2]]
        (self.root / 'play.html').write_text(_make_play_page(bad_table_games), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'table'):
            check_player.check(self.root)
        (self.root / 'play.html').write_text(_make_play_page(games), encoding='utf-8')

        # Mismatched uCity state.
        (self.root / 'emulator/web/city.state').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'state differs'):
            check_player.check(self.root)
        (self.root / 'emulator/web/city.state').write_bytes(b'S' * 16)

        # Extra unreferenced file in play/.
        orphan = play_dir / 'orphan.js'
        orphan.write_text('// orphan\n', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'no matching external scene'):
            check_player.check(self.root)
        orphan.unlink()

        # Symlinked companion file is rejected.
        real_pond = self.root / 'real_pond.js'
        shutil.move(str(play_dir / 'pond.js'), str(real_pond))
        os.symlink(real_pond, play_dir / 'pond.js')
        with self.assertRaisesRegex(ValueError, 'regular scene file'):
            check_player.check(self.root)
        (play_dir / 'pond.js').unlink()
        shutil.move(str(real_pond), str(play_dir / 'pond.js'))

        # play as a regular file (even when all scenes are inline) is rejected.
        shutil.rmtree(play_dir)
        play_dir.write_text('not a dir', encoding='utf-8')
        (self.root / 'play.html').write_text(_make_play_page([games[0]]), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'not a folder'):
            check_player.check(self.root)

        # play as a symlink is rejected.
        play_dir.unlink()
        other = self.root / 'other_play'
        other.mkdir()
        os.symlink(other, play_dir)
        with self.assertRaisesRegex(ValueError, 'link to another folder'):
            check_player.check(self.root)


class CheckRecordingsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.runs = Path(tmp.name).resolve()

    def _make_recording(self, pictures, lit_count):
        buf = bytearray(pictures * check_recordings.RECORD)
        for i in range(lit_count):
            buf[(i + 1) * check_recordings.RECORD - 5] = 1
        return bytes(buf)

    def _write_case(self, name, raw, readme_text=None):
        xz_bytes = lzma.compress(raw, format=lzma.FORMAT_XZ)
        (self.runs / (name + '.xz')).write_bytes(xz_bytes)
        digest = hashlib.sha256(raw).hexdigest()
        if readme_text is None:
            readme_text = f'SHA-256:\n\n```\n{digest}  {name}\n```\n'
        (self.runs / 'README.md').write_text(readme_text, encoding='utf-8')
        return xz_bytes, digest

    def test_valid_recording_passes(self):
        raw = self._make_recording(3, 2)
        self._write_case('demo.bin', raw)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            check_recordings.check('demo.bin', 3, 2, runs=self.runs)
        self.assertIn('SHA-256 matches', buf.getvalue())

    def test_recording_failure_modes(self):
        raw = self._make_recording(3, 2)
        xz_bytes, digest = self._write_case('demo.bin', raw)

        # Wrong lit count.
        with self.assertRaisesRegex(ValueError, 'with the light on'):
            check_recordings.check('demo.bin', 3, 1, runs=self.runs)

        # Wrong picture count (too short and too long).
        with self.assertRaisesRegex(ValueError, 'complete XZ stream'):
            check_recordings.check('demo.bin', 2, 2, runs=self.runs)
        with self.assertRaisesRegex(ValueError, 'complete XZ stream'):
            check_recordings.check('demo.bin', 4, 2, runs=self.runs)

        # Concatenated second XZ stream (unused trailing data).
        (self.runs / 'demo.bin.xz').write_bytes(xz_bytes + lzma.compress(b'extra', format=lzma.FORMAT_XZ))
        with self.assertRaisesRegex(ValueError, 'complete XZ stream'):
            check_recordings.check('demo.bin', 3, 2, runs=self.runs)

        # Truncated XZ stream.
        (self.runs / 'demo.bin.xz').write_bytes(xz_bytes[:-8])
        with self.assertRaises((ValueError, lzma.LZMAError)):
            check_recordings.check('demo.bin', 3, 2, runs=self.runs)
        (self.runs / 'demo.bin.xz').write_bytes(xz_bytes)

        # Bad README checksum rows (wrong hash, binary *, duplicate).
        for bad_readme in (
            f'{"0" * 64}  demo.bin\n',
            f'{digest} *demo.bin\n',
            f'{digest}  demo.bin\n{digest}  demo.bin\n',
            'no hashes here\n',
        ):
            with self.subTest(bad_readme=bad_readme):
                (self.runs / 'README.md').write_text(bad_readme, encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'SHA-256'):
                    check_recordings.check('demo.bin', 3, 2, runs=self.runs)

        # Symlinked recording file is rejected.
        (self.runs / 'README.md').write_text(f'{digest}  demo.bin\n', encoding='utf-8')
        real = self.runs / 'real.xz'
        shutil.move(str(self.runs / 'demo.bin.xz'), str(real))
        os.symlink(real, self.runs / 'demo.bin.xz')
        with self.assertRaisesRegex(ValueError, 'regular XZ recording'):
            check_recordings.check('demo.bin', 3, 2, runs=self.runs)


class CheckRepoHelpersTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name).resolve()
        subprocess.run(['git', 'init', '-q'], cwd=self.repo, check=True)
        self.orig_top = check_repo.top

    def tearDown(self):
        check_repo.load_repo(self.orig_top)

    def test_player_links_resolve_scene_ids_in_the_published_page(self):
        (self.repo / 'play.html').write_text(_make_play_page([{'id': 'lakeside-night'}, {'id': 'city'}]),
                                             encoding='utf-8')
        (self.repo / 'guides').mkdir()
        guide = self.repo / 'guides' / 'README.md'
        guide.write_text(
            f'[Night]({check_repo.SITE}play.html#lakeside-night)\n'
            '[Player](../play.html)\n'
            '[City](../play.html?source=guide#city)\n'
            '[Other site](https://example.org/play.html#unrelated)\n'
            '`[example](../play.html#example)`\n', encoding='utf-8')
        check_repo.load_repo(self.repo)
        check_repo.links()
        self.assertEqual(check_repo.wrong, [])

        # The player silently opens its default for an unknown or mis-cased ID.
        guide.write_text(
            f'[Old link]({check_repo.SITE}play.html#old-scene)\n'
            '[Misspelled][city]\n\n[city]: ../play.html#City\n'
            '[Encoded](../play.html#lakeside%2Dnight)\n', encoding='utf-8')
        check_repo.load_repo(self.repo)
        check_repo.links()
        self.assertCountEqual(check_repo.wrong, [
            f'guides/README.md: no scene #{name} in play.html'
            for name in ('old-scene', 'City', 'lakeside%2Dnight')])

    def test_player_link_reports_malformed_scene_list_once(self):
        (self.repo / 'play.html').write_text('<html>Missing scenes</html>', encoding='utf-8')
        (self.repo / 'README.md').write_text('[A](play.html#a) [B](play.html#b)', encoding='utf-8')
        check_repo.load_repo(self.repo)
        check_repo.links()
        self.assertEqual(check_repo.wrong, ['play.html: expected one GAMES declaration'])

    def test_checksums_rejects_directory_and_bad_hash(self):
        (self.repo / 'subdir').mkdir()
        (self.repo / 'subdir/file.txt').write_text('hi', encoding='utf-8')
        (self.repo / 'SHA256SUMS').write_text(f'{"a" * 64}  subdir\nNOTAHASH  subdir/file.txt\n', encoding='utf-8')
        check_repo.load_repo(self.repo)
        check_repo.checksums()
        self.assertTrue(any('subdir is missing' in w for w in check_repo.wrong), check_repo.wrong)
        self.assertTrue(any('invalid SHA-256' in w for w in check_repo.wrong), check_repo.wrong)

    def test_copies_detects_orphan_example_plugin_file(self):
        (self.repo / 'baked/player/gbstudio/lamplit').mkdir(parents=True)
        (self.repo / 'baked/player/gbstudio/lamplit/a.txt').write_text('ok', encoding='utf-8')
        (self.repo / 'baked/player/gbstudio/example/plugins/lamplit').mkdir(parents=True)
        (self.repo / 'baked/player/gbstudio/example/plugins/lamplit/a.txt').write_text('ok', encoding='utf-8')
        (self.repo / 'baked/player/gbstudio/example/plugins/lamplit/stale.txt').write_text('old', encoding='utf-8')
        check_repo.load_repo(self.repo)
        check_repo.copies()
        self.assertTrue(any('stale.txt has no matching source file' in w for w in check_repo.wrong), check_repo.wrong)

    def test_starter_link_forms(self):
        url = f'{check_repo.HUB}raw/{"a" * 40}/{check_repo.STARTER}'
        link = f'[Kit]({url})'
        cases = [
            (f'[![Kit](badge.svg)]({url})', [url]),
            (f'[GB Studio\nstarter [4.3.3]]({url} (Download))', [url]),
            (f'Kit: {url}.', [url]),
            (f'[Kit](<{url})', []),
            (f'[Kit]({url}>)', []),
            (f'[Kit][zip]\n\n[zip]: <{url}', []),
            (f'[Kit][zip]\n\n[zip]: {url}>', []),
            (f'!{link}\n![Kit][zip]\n\n[zip]: {url}', []),
            (f'    {url}\n\n    {link}', []),
            (f'~~~md\n{url}\n~~~~\n{link}', [url]),
            (f'```md\n{link}\n```\n`{url}`', []),
        ]
        for guide, expected in cases:
            with self.subTest(guide=guide):
                self.assertEqual(list(check_repo.starter_links(guide)), expected)

    def test_pinned_starter_downloads(self):
        pins = [pin for pin in check_repo.PINNED if 'gbstudio/' in pin[1]]
        archive = pins[0][1]
        kit = self.repo / archive
        kit.parent.mkdir(parents=True)
        kit.write_bytes(b'starter')
        subprocess.run(['git', 'add', archive], cwd=self.repo, check=True)
        subprocess.run(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                        'commit', '--no-gpg-sign', '-qm', 'starter'], cwd=self.repo, check=True)
        commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=self.repo, text=True).strip()
        url = f'{check_repo.HUB}raw/{commit}/{archive}'
        link = f'[Get the kit]({url})'
        old = url.rsplit('/', 1)[0] + '/lamplit-gb-studio-starter-0.9.0.zip'
        both = f'{link}\n{link}'
        cases = [
            (both, link, None),
            (both, f'{link}\n[Changes to {kit.name}](README.md)', None),
            (both, f'{link}\n[Kit]({url}.bak)', 'exact path'),
            (both, f'{link}\n[![Kit](https://example.org/badge.svg)]({old})', 'exact path'),
            (both, f'{link}\nOld kit: {old}.', 'exact path'),
            (both, f'{link}\n[Kit]({old}?download=1)', 'exact path'),
            (f'{link}\n<!-- {link} -->\n[Old]({old})', link, 'exact path'),
            (link, link, 'README.md: expected 2'),
            (both, both, 'gbstudio/README.md: expected 1'),
            (f'{link}\n<!-- {link} -->', link, 'README.md: expected 2'),
            (f'{link}\n`{link}`\n~~~md\n{link}\n~~~', link, 'README.md: expected 2'),
            (f'{link}\n!{link}', link, 'README.md: expected 2'),
            (f'{link}\n[Kit]({old})', link, 'exact path'),
            (both, f'{link}\n<a href="{old}">Old</a>', 'exact path'),
            (f'[First][kit] and [Second][KIT]\n\n[kit]: <{url}>', link, None),
            (f'{link}\n\n[unused]: {url}', link, 'README.md: expected 2'),
            (f'{link}\n[Kit][old]\n\n[old]: {old}', link, 'exact path'),
            (f'{link}\n[Kit](<{url}> "Starter ZIP")', f'<{url}>', None),
        ]
        with mock.patch.object(check_repo, 'PINNED', pins):
            for root, guide, error in cases:
                with self.subTest(root=root, guide=guide):
                    (self.repo / 'README.md').write_text(root, encoding='utf-8')
                    (kit.parent / 'README.md').write_text(guide, encoding='utf-8')
                    check_repo.load_repo(self.repo)
                    count = check_repo.pinned()
                    check_repo.links()
                    if error:
                        self.assertIn(error, '\n'.join(check_repo.wrong))
                    else:
                        self.assertEqual(check_repo.wrong, [])
                        self.assertEqual(count, '3 pinned downloads')

    def test_packed_zip_guards(self):
        # Verify safe member validation directly and via packed().
        self.assertTrue(check_repo._safe_zip_member('dir/file.gbc'))
        for unsafe in ('', '/etc/passwd', '../escape', 'a/../b', 'a\\b', 'a\x00b'):
            self.assertFalse(check_repo._safe_zip_member(unsafe), unsafe)

        (self.repo / 'chromatic').mkdir()
        (self.repo / 'scenes').mkdir()
        (self.repo / 'emulator/core').mkdir(parents=True)
        (self.repo / 'emulator/web').mkdir(parents=True)
        (self.repo / 'LICENSE').write_text('GPL', encoding='utf-8')
        (self.repo / 'chromatic/NOTICES.md').write_text('Notices', encoding='utf-8')
        (self.repo / 'emulator/core/lightcore.js').write_text('var core=1;', encoding='utf-8')
        (self.repo / 'emulator/web/NOTICES.txt').write_text('Notice\n', encoding='utf-8')
        (self.repo / 'emulator/web/template.html').write_text('<script>/*LIGHTCORE*/</script><script>/*GAMES*/</script>', encoding='utf-8')
        (self.repo / 'play.html').write_text('<!--\nNotice\n-->\n<script>var core=1;</script><script>const GAMES = []</script>', encoding='utf-8')

        with warnings.catch_warnings(), ZipFile(self.repo / 'chromatic/lamplit-chromatic.zip', 'w') as z:
            warnings.filterwarnings('ignore', 'Duplicate name:', UserWarning)
            z.writestr('lamplit-chromatic/NOTICES.txt', 'WRONG')
            z.writestr('lamplit-chromatic/LICENSE.txt', 'GPL')
            z.writestr('lamplit-chromatic/LICENSE.txt', 'GPL')
            z.writestr('../zipslip.bin', b'x')
        with ZipFile(self.repo / 'scenes/lamplit-cartridges.zip', 'w') as z:
            info = ZipInfo('lamplit-cartridges/link.gbc')
            info.external_attr = 0o120777 << 16
            z.writestr(info, b'target')
            z.writestr('lamplit-cartridges/LICENSE.txt', 'GPL')

        check_repo.load_repo(self.repo)
        check_repo.packed()
        joined = '\n'.join(check_repo.wrong)
        self.assertIn('does not match chromatic/NOTICES.md', joined)
        self.assertIn('duplicate entry lamplit-chromatic/LICENSE.txt', joined)
        self.assertIn('unsafe entry path', joined)
        self.assertIn('unexpected symlink entry', joined)


class BuildGeneratorTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()

    def _run_py(self, script, *args, error=None, optimize=True):
        flags = ['-I', '-B', '-S'] + (['-O'] if optimize else [])
        res = subprocess.run([sys.executable, *flags, str(script), *args], cwd=self.root,
                             capture_output=True, text=True, timeout=20)
        self.assertEqual(res.returncode, 1 if error else 0, res.stderr)
        if error:
            self.assertIn(error, res.stderr)
        return res

    def _run_node(self, script, *args, error=None):
        res = subprocess.run(['node', str(script), *args], cwd=self.root,
                             capture_output=True, text=True, timeout=20)
        if error:
            self.assertNotEqual(res.returncode, 0, res.stdout)
            self.assertIn(error, res.stderr)
        else:
            self.assertEqual(res.returncode, 0, res.stderr)
        return res

    def test_kit_editor_build_guards(self):
        editor_dir = self.root / 'kit/editor'
        editor_dir.mkdir(parents=True)
        (self.root / 'kit/example/rgbds').mkdir(parents=True)
        shutil.copyfile(ROOT / 'kit/editor/build.py', editor_dir / 'build.py')
        (self.root / 'kit/example/rgbds/garden.gbc').write_bytes(b'ROMDATA')
        src = editor_dir / 'editor.src.html'
        src.write_text('<script>/*LIGHTCORE*/</script><script>const G="/*GARDEN*/"</script><script type="application/json">/*KITFILES*/</script>\n', encoding='utf-8')
        names = ['LICENSE', *(f'gbdk/{n}' for n in ('light.c', 'light.h', 'effects.c', 'effects.h', 'evening.c', 'evening.h', 'evening_sky.c')),
                 *(f'rgbds/{n}' for n in ('light.asm', 'light.inc', 'effects.asm', 'effects.inc', 'evening.asm'))]
        for name in names:
            (self.root / 'kit' / name).parent.mkdir(exist_ok=True)
            (self.root / 'kit' / name).write_text(f'{name} </script>', encoding='utf-8')
        core = self.root / 'core.js'
        core.write_text('/* contains /*GARDEN*/ safely */ var ok=1;', encoding='utf-8')
        out = self.root / 'kit/editor.html'

        # Valid single-pass build does NOT substitute /*GARDEN*/ inside lightcore.js!
        self._run_py(editor_dir / 'build.py', str(core), optimize=True)
        built = out.read_text(encoding='utf-8')
        self.assertIn('/* contains /*GARDEN*/ safely */', built)
        self.assertIn(base64.b64encode(b'ROMDATA').decode('ascii'), built)
        self.assertEqual(list(out.parent.glob('*.tmp')), [])
        # A kit file can't end the script element it travels in, and arrives unchanged.
        packed = built.split('<script type="application/json">')[1].split('</script>')[0]
        self.assertEqual(json.loads(packed), {name: f'{name} </script>' for name in names})
        (self.root / 'kit/gbdk/light.c').rename(self.root / 'light.c')
        self._run_py(editor_dir / 'build.py', str(core), error='Missing kit file')
        self.assertEqual(out.read_text(encoding='utf-8'), built)
        (self.root / 'light.c').rename(self.root / 'kit/gbdk/light.c')

        # -O must NOT disable </SCRIPT check, and existing editor.html stays intact.
        core.write_text('var x = "</SCRIPT>";', encoding='utf-8')
        self._run_py(editor_dir / 'build.py', str(core), error='</script', optimize=True)
        self.assertEqual(out.read_text(encoding='utf-8'), built)

        # Missing or duplicated placeholders fail cleanly and leave editor.html untouched.
        core.write_text('var ok=1;', encoding='utf-8')
        for bad_tpl, err in (
            ('<script>/*GARDEN*/</script>', '/*LIGHTCORE*/'),
            ('<script>/*LIGHTCORE*/</script>', '/*GARDEN*/'),
            ('<script>/*LIGHTCORE*//*GARDEN*/</script>', '/*KITFILES*/'),
            ('<script>/*LIGHTCORE*//*LIGHTCORE*//*GARDEN*/</script>', '/*LIGHTCORE*/'),
        ):
            with self.subTest(err=err):
                src.write_text(bad_tpl, encoding='utf-8')
                self._run_py(editor_dir / 'build.py', str(core), error=err, optimize=True)
                self.assertEqual(out.read_text(encoding='utf-8'), built)
                self.assertEqual(list(out.parent.glob('*.tmp')), [])

    def test_make_core_guards(self):
        web = self.root / 'emulator/web'
        web.mkdir(parents=True)
        shutil.copyfile(ROOT / 'emulator/web/make_core.py', web / 'make_core.py')
        (self.root / 'emulator/LICENSE').write_text('Intro\nCopyright (c) 2015 Test\nMIT\n', encoding='utf-8')
        (web / 'api.js').write_text('function api() {}\n', encoding='utf-8')
        mod = self.root / 'module.js'
        out = self.root / 'out/lightcore.js'

        mod.write_text("var m = 1;\nif (typeof exports === 'object') {}\n", encoding='utf-8')
        self._run_py(web / 'make_core.py', str(mod), str(out))
        orig = out.read_text(encoding='utf-8')
        self.assertIn('Copyright (c) 2015 Test', orig)
        self.assertIn('var m = 1;\nfunction api() {}\n', orig)
        self.assertNotIn("typeof exports === 'object'", orig)

        # Missing or duplicate export marker, </SCRIPT, or */ in LICENSE fail cleanly.
        mod.write_text('var m = 1;\n', encoding='utf-8')
        self._run_py(web / 'make_core.py', str(mod), str(out), error='exports')
        self.assertEqual(out.read_text(encoding='utf-8'), orig)

        mod.write_text("var x='</SCRIPT>';\nif (typeof exports === 'object') {}\n", encoding='utf-8')
        self._run_py(web / 'make_core.py', str(mod), str(out), error='</script')
        self.assertEqual(out.read_text(encoding='utf-8'), orig)

        mod.write_text("var m = 1;\nif (typeof exports === 'object') {}\n", encoding='utf-8')
        (self.root / 'emulator/LICENSE').write_text('Copyright (c) 2015 bad */ end\n', encoding='utf-8')
        self._run_py(web / 'make_core.py', str(mod), str(out), error='*/')
        self.assertEqual(out.read_text(encoding='utf-8'), orig)

    def test_make_page_guards_and_ours(self):
        web = self.root / 'emulator/web'
        core_dir = self.root / 'emulator/core'
        web.mkdir(parents=True)
        core_dir.mkdir(parents=True)
        shutil.copyfile(ROOT / 'emulator/web/make_page.py', web / 'make_page.py')
        (web / 'template.html').write_text('<script>/*LIGHTCORE*/</script><script>/*GAMES*/</script>\n', encoding='utf-8')
        (web / 'NOTICES.txt').write_text('Safe notices\n', encoding='utf-8')
        (web / 'ucity-night.table').write_bytes(b'T' * 68)
        (web / 'city.state').write_bytes(b'S' * 16)
        (core_dir / 'lightcore.js').write_text('var core=1;', encoding='utf-8')

        # Create minimal dummy ROMs for every scene referenced by make_page.py.
        small_rom = b'\x00' * 16
        large_rom = os.urandom(30000)  # incompressible -> base64 gzip > 32768 -> external play/*.js
        rom_paths = [
            ('scenes/lakeside-walk/lakeside-walk.gbc', large_rom),
            ('scenes/firefly/firefly.gbc', small_rom),
            ('scenes/turning-island/turning-island.gbc', small_rom),
            ('baked/pond/pond.gbc', small_rom),
            ('scenes/sunset-wind/sunset-wind.gbc', small_rom),
            ('scenes/light-creature/light-creature.gbc', small_rom),
            ('baked/lanterns/lanterns.gbc', small_rom),
            ('scenes/lakeside-night/lakeside.gbc', small_rom),
            ('scenes/lakeside-day/lakeside.gbc', small_rom),
            ('scenes/lakeside/lakeside.gbc', small_rom),
            ('scenes/test-garden/glow.gbc', small_rom),
        ]
        for rel, content in rom_paths:
            p = self.root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(content)
        ucity = self.root / 'ucity.gbc'
        ucity.write_bytes(small_rom)
        out = self.root / 'play.html'

        # -O must still enforce </SCRIPT and -- guards!
        (core_dir / 'lightcore.js').write_text('var x = "</SCRIPT>";', encoding='utf-8')
        self._run_py(web / 'make_page.py', str(ucity), str(out), error='</script', optimize=True)
        (core_dir / 'lightcore.js').write_text('var core=1;', encoding='utf-8')

        (web / 'NOTICES.txt').write_text('bad -- comment\n', encoding='utf-8')
        self._run_py(web / 'make_page.py', str(ucity), str(out), error='--', optimize=True)
        (web / 'NOTICES.txt').write_text('Safe notices\n', encoding='utf-8')

        # Missing template marker fails cleanly.
        (web / 'template.html').write_text('<script>/*LIGHTCORE*/</script>\n', encoding='utf-8')
        self._run_py(web / 'make_page.py', str(ucity), str(out), error='/*GAMES*/', optimize=True)
        (web / 'template.html').write_text('<script>/*LIGHTCORE*/</script><script>/*GAMES*/</script>\n', encoding='utf-8')

        # Broken symlink and directory named lakeside-walk.js inside play/ must fail cleanly (no traceback).
        play_dir = self.root / 'play'
        play_dir.mkdir()
        os.symlink(self.root / 'missing-target', play_dir / 'lakeside-walk.js')
        self._run_py(web / 'make_page.py', str(ucity), str(out), error="this script didn't make it")
        (play_dir / 'lakeside-walk.js').unlink()

        (play_dir / 'lakeside-walk.js').mkdir()
        self._run_py(web / 'make_page.py', str(ucity), str(out), error="this script didn't make it")
        (play_dir / 'lakeside-walk.js').rmdir()

        # play as a regular file fails cleanly.
        play_dir.rmdir()
        play_dir.write_text('not a folder', encoding='utf-8')
        self._run_py(web / 'make_page.py', str(ucity), str(out), error='play is not a folder')
        play_dir.unlink()

        # Valid build succeeds and passes check_player.
        self._run_py(web / 'make_page.py', str(ucity), str(out), optimize=True)
        self.assertEqual(check_player.check(self.root), 12)

    def test_make_state_cli_guards(self):
        script = ROOT / 'emulator/web/make_state.js'
        self._run_node(script, error='Usage:')
        self._run_node(script, str(self.root / 'missing.gbc'), error='Cannot read')
        empty = self.root / 'empty.gbc'
        empty.write_bytes(b'')
        self._run_node(script, str(empty), error='empty')

        # End-to-end atomic state generation into a disposable path leaves no .tmp files.
        out_state = self.root / 'garden.state'
        self._run_node(script, str(ROOT / 'kit/example/rgbds/garden.gbc'), str(out_state))
        self.assertGreater(out_state.stat().st_size, 0)
        self.assertEqual(list(self.root.glob('*.tmp')), [])

    def test_baked_build_js_guards(self):
        # Stage a minimal disposable copy of baked/ + emulator/core/lightcore.js.
        shutil.copytree(ROOT / 'baked/page', self.root / 'baked/page')
        for js in ('licenses.js', 'glow.js', 'gbstudio.js', 'scene.js', 'rom.js', 'lake.js', 'water.js', 'lake-rom.js'):
            shutil.copyfile(ROOT / 'baked' / js, self.root / 'baked' / js)
        for d in ('lanterns', 'pond'):
            dst = self.root / 'baked' / d
            dst.mkdir(parents=True)
            for fn in ('scene.json', 'art.png', 'walls.png', 'front.png'):
                src = ROOT / 'baked' / d / fn
                if src.exists():
                    shutil.copyfile(src, dst / fn)
        player = self.root / 'baked/player'
        player.mkdir(parents=True)
        for fn in ('demo2.bin', 'demo-lake.bin', 'lake.asm', 'glow.asm'):
            shutil.copyfile(ROOT / 'baked/player' / fn, player / fn)
        shutil.copytree(ROOT / 'baked/player/gbstudio/lamplit', player / 'gbstudio/lamplit')
        (self.root / 'emulator/core').mkdir(parents=True)
        (self.root / 'emulator/core/lightcore.js').write_text('var core="</SCRIPT>";', encoding='utf-8')

        build_js = self.root / 'baked/page/build.js'
        out = self.root / 'maker.html'
        self._run_node(build_js)
        built = out.read_text(encoding='utf-8')
        # Case-insensitive </SCRIPT escaping applied cleanly.
        self.assertIn('<\\/SCRIPT>', built)
        self.assertNotIn('</SCRIPT>', built)
        self.assertEqual(list(self.root.glob('*.tmp')), [])

        # Missing template placeholder fails cleanly and leaves existing maker.html untouched.
        tpl = self.root / 'baked/page/template.html'
        orig_tpl = tpl.read_text(encoding='utf-8')
        tpl.write_text(orig_tpl.replace('/*STUDIO*/null', 'null'), encoding='utf-8')
        self._run_node(build_js, error='/*STUDIO*/null')
        self.assertEqual(out.read_text(encoding='utf-8'), built)
        tpl.write_text(orig_tpl, encoding='utf-8')

        # Symlink inside gbstudio/lamplit is rejected cleanly.
        link = player / 'gbstudio/lamplit/badlink'
        os.symlink(ROOT / 'LICENSE', link)
        self._run_node(build_js, error='Unexpected symlink')
        self.assertEqual(out.read_text(encoding='utf-8'), built)
        link.unlink()


if __name__ == '__main__':
    unittest.main()
