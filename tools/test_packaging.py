# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Run both packers on disposable stand-ins with python3 tools/test_packaging.py."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import warnings
from zipfile import ZIP_STORED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
LISTED = ['.gitignore', 'assets/scene.png', 'plugins/lamplit/LICENSE']


class Packaging(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        for script in ('baked/player/gbstudio/pack.py', 'chromatic/download.py'):
            target = self.root / script
            target.parent.mkdir(parents=True)
            shutil.copyfile(ROOT / script, target)

    def cli(self, script, *args, error=None, optimize=True):
        flags = ['-I', '-B', '-S'] + (['-O'] if optimize else [])
        result = subprocess.run([sys.executable, *flags, script, *args], cwd=self.root,
                                capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 1 if error else 0, result.stderr)
        if error:
            self.assertIn(error, result.stderr)
        return result

    def starter(self, *extras):
        here = self.root / 'baked/player/gbstudio'
        pack = here / 'pack.py'
        manifest = here / 'starter-files.txt'
        manifest.write_text('\n'.join(LISTED) + '\n', encoding='utf-8')
        files = [here / 'example' / n for n in (*LISTED, *extras)]
        files += [here / n for n in ('START-HERE.txt', 'example.gbc', 'LICENSE-GB-Studio.txt')]
        files.append(self.root / 'baked/lanterns/art.png')
        for path in files:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(path.name, encoding='utf-8')
        self.cli(pack, 'starter')
        kit, = here.glob('*.zip')
        return pack, manifest, kit

    def setup_registry_sources(self):
        here = self.root / 'baked/player/gbstudio'
        pack = here / 'pack.py'
        files = {
            here / 'lamplit/LICENSE': 'MIT license',
            here / 'lamplit/plugin.json': '{"name":"Lamplit"}',
            here / 'lamplit/engine/engine.json': '{"version":"4.3.0"}',
            here / 'lamplit/engine/include/glow.h': '/* glow */',
            here / 'example/plugins/lamplit_lanterns/plugin.json': '{"name":"Lanterns"}',
            here / 'example/plugins/lamplit_lanterns/engine/engine.json': '{"version":"4.3.0"}',
            here / 'example/plugins/lamplit_lanterns/backgrounds/lanterns.png': 'png',
            here / 'example.png': 'screenshot',
        }
        for path, content in files.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding='utf-8')
        return here, pack

    def test_starter_inputs(self):
        pack, manifest, kit = self.starter('.local', 'assets/other.png', 'build/output.gbc')
        here = pack.parent
        self.cli(pack, 'check')
        expected = ['START-HERE.txt', 'play-me-first.gbc', 'picture-to-try.png', 'LICENSE.txt']
        expected += ['game/' + name for name in LISTED]
        with ZipFile(kit) as z:
            self.assertCountEqual(z.namelist(), [kit.stem + '/' + n for n in expected])
        self.assertEqual(list(here.glob('*.tmp')), [])

        original = kit.read_bytes()
        bad_entries = [
            ('../START-HERE.txt', 'relative'),
            ('ASSETS/scene.png', 'once'),
            ('missing.png', 'Missing'),
            ('', 'relative'),
            ('   ', 'relative'),
            ('assets/scene.png ', 'relative'),
            (' assets/scene.png', 'relative'),
            ('assets\\scene.png', 'relative'),
            ('assets/bad\x00name.png', 'relative'),
            ('# comment', 'Missing'),
        ]
        for name, error in bad_entries:
            with self.subTest(name=name):
                manifest.write_text('\n'.join(LISTED + [name]) + '\n', encoding='utf-8')
                self.cli(pack, 'starter', error=error)
                self.assertEqual(kit.read_bytes(), original)
                self.assertEqual(list(here.glob('*.tmp')), [])

        # Duplicate blank lines report invalid path format rather than duplicate-entry confusion.
        manifest.write_text('\n'.join(LISTED + ['', '']) + '\n', encoding='utf-8')
        self.cli(pack, 'starter', error='relative')
        self.assertEqual(kit.read_bytes(), original)

        # Extra CLI arguments are rejected cleanly.
        manifest.write_text('\n'.join(LISTED) + '\n', encoding='utf-8')
        self.cli(pack, 'starter', 'extra', error='python3 pack.py')
        self.cli(pack, 'check', 'extra', error='python3 pack.py')

    def test_starter_symlinks_and_resolved_example(self):
        pack, manifest, kit = self.starter()
        here = pack.parent
        example = here / 'example'
        outside = self.root / 'outside.txt'
        outside.write_text('secret', encoding='utf-8')

        # A symlink inside example/ pointing outside example/ is rejected.
        escape = example / 'escape.txt'
        os.symlink(outside, escape)
        manifest.write_text('\n'.join(LISTED + ['escape.txt']) + '\n', encoding='utf-8')
        self.cli(pack, 'starter', error='points outside')
        escape.unlink()

        # When example/ itself is a symlink to another folder, valid files still pack cleanly,
        # while an escaping symlink inside the symlinked example/ is still rejected.
        real_example = self.root / 'real_example'
        shutil.move(str(example), str(real_example))
        os.symlink(real_example, example)
        manifest.write_text('\n'.join(LISTED) + '\n', encoding='utf-8')
        self.cli(pack, 'starter')
        self.cli(pack, 'check')

        os.symlink(outside, real_example / 'escape.txt')
        manifest.write_text('\n'.join(LISTED + ['escape.txt']) + '\n', encoding='utf-8')
        self.cli(pack, 'starter', error='points outside')

    def test_starter_members(self):
        pack, _, kit = self.starter()
        with ZipFile(kit) as z:
            entries = [(i, z.read(i)) for i in z.infolist()]
        # Order and compression can vary. Names must be unique and modes must match.
        with ZipFile(kit, 'w') as z:
            for info, data in reversed(entries):
                z.writestr(info, data, compress_type=ZIP_STORED)
        self.cli(pack, 'check')
        with warnings.catch_warnings(), ZipFile(kit, 'a') as z:
            warnings.filterwarnings('ignore', 'Duplicate name:', UserWarning)
            z.writestr(*entries[0])
        self.cli(pack, 'check', error='Duplicate starter entry')
        entries[0][0].external_attr = 0o100755 << 16
        with ZipFile(kit, 'w') as z:
            for info, data in entries:
                z.writestr(info, data)
        self.cli(pack, 'check', error='0644')
        kit.write_bytes(b'not a zip archive')
        self.cli(pack, 'check', error='Invalid starter archive')

    def test_registry_atomic_and_safety(self):
        here, pack = self.setup_registry_sources()
        dest = self.root / 'out/lamplit-plugin'
        res = self.cli(pack, 'registry', str(dest))
        self.assertTrue((dest / 'LICENSE').is_file())
        self.assertTrue((dest / 'screenshots/lanterns.png').is_file())
        self.assertTrue((dest / 'engine/include/glow.h').is_file())
        self.assertTrue((dest / 'backgrounds/lanterns.png').is_file())
        meta = json.loads((dest / 'plugin.json').read_text(encoding='utf-8'))
        self.assertEqual(meta['name'], 'Lamplit')
        self.assertIn('plugin.json', res.stdout.splitlines())

        # Existing destination (dir, file, or broken symlink) fails cleanly without modifying it.
        marker = dest / 'marker.txt'
        marker.write_text('keep', encoding='utf-8')
        self.cli(pack, 'registry', str(dest), error='already exists')
        self.assertEqual(marker.read_text(encoding='utf-8'), 'keep')

        broken_link = self.root / 'out/broken'
        os.symlink(self.root / 'does-not-exist', broken_link)
        self.cli(pack, 'registry', str(broken_link), error='already exists')

        # Collision between engine and scene fails cleanly and leaves no partial destination or staging dir.
        conflict = here / 'example/plugins/lamplit_lanterns/engine/include/glow.h'
        conflict.parent.mkdir(parents=True, exist_ok=True)
        conflict.write_text('dup', encoding='utf-8')
        fresh = self.root / 'staging/new-plugin'
        self.cli(pack, 'registry', str(fresh), error='is in both')
        self.assertFalse(fresh.exists())
        self.assertFalse(fresh.parent.exists())
        conflict.unlink()

        # Missing required screenshot fails cleanly and leaves no partial destination.
        (here / 'example.png').unlink()
        self.cli(pack, 'registry', str(fresh), error='Missing example.png')
        self.assertFalse(fresh.exists())

    def test_download(self):
        here = self.root / 'chromatic'
        script = here / 'download.py'
        image = here / 'test.fs'
        digest = hashlib.sha256(b'example').hexdigest()
        row = f'{digest}  test.fs\n'
        wrong = '0' * 64
        invalid_rows = [row + row, row + f'{wrong} *test.fs\n', f'{digest} test.fs\n',
                        f'{digest}  test.fs.bak\n', '# ' + row, f'{wrong}  test.fs\n']
        (here / 'try-the-light.sh').write_bytes(f'FILE=test.fs\nSUM={digest}\n'.encode('ascii'))
        (here / 'NOTICES.md').write_text('Test notices', encoding='utf-8')
        (self.root / 'LICENSE').write_text('Test license', encoding='utf-8')
        sums = here / 'SHA256SUMS'
        archive = here / 'lamplit-chromatic.zip'
        for optimize in (False, True):
            image.write_bytes(b'example')
            sums.write_text(row + f'{digest}  test.fs.bak\n{digest}  testXfs\n', encoding='utf-8')
            self.cli(script, optimize=optimize)
            with ZipFile(archive) as z:
                self.assertEqual(z.read('lamplit-chromatic/test.fs'), b'example')
            self.assertEqual(list(here.glob('*.tmp')), [])
            for invalid in invalid_rows:
                with self.subTest(optimize=optimize, invalid=invalid):
                    sums.write_text(invalid, encoding='utf-8')
                    archive.write_bytes(b'previous')
                    self.cli(script, error='SHA256SUMS', optimize=optimize)
                    self.assertEqual(archive.read_bytes(), b'previous')
            image.write_bytes(b'changed')
            sums.write_text(row, encoding='utf-8')
            self.cli(script, error="isn't the file", optimize=optimize)
            self.assertEqual(archive.read_bytes(), b'previous')

    def test_download_hardening(self):
        here = self.root / 'chromatic'
        script = here / 'download.py'
        image = here / 'test.fs'
        image.write_bytes(b'example')
        digest = hashlib.sha256(b'example').hexdigest()
        sums = here / 'SHA256SUMS'
        sums.write_text(f'{digest}  test.fs\n', encoding='utf-8')
        notices = here / 'NOTICES.md'
        notices.write_text('Test notices', encoding='utf-8')
        license_file = self.root / 'LICENSE'
        license_file.write_text('Test license', encoding='utf-8')
        sh = here / 'try-the-light.sh'
        archive = here / 'lamplit-chromatic.zip'
        archive.write_bytes(b'previous')

        bad_scripts = [
            (f'SUM={digest}\n', 'define FILE once'),
            ('FILE=test.fs\n', 'define SUM once'),
            (f'FILE=test.fs\nFILE=test.fs\nSUM={digest}\n', 'define FILE once'),
            (f'FILE=test.fs\r\nSUM={digest}\r\n', 'LF line endings'),
            (f'FILE=../LICENSE\nSUM={digest}\n', 'Invalid chip file name'),
            (f'FILE=sub/test.fs\nSUM={digest}\n', 'Invalid chip file name'),
            (f'FILE=START-HERE.txt\nSUM={digest}\n', 'collides with package file'),
            ('FILE=test.fs\nSUM=not-a-sha256\n', 'Invalid SHA-256'),
        ]
        for body, error in bad_scripts:
            with self.subTest(error=error, body=body):
                sh.write_bytes(body.encode('ascii'))
                self.cli(script, error=error)
                self.assertEqual(archive.read_bytes(), b'previous')

        # Escaping symlink for the chip file is rejected.
        outside = self.root / 'outside.fs'
        outside.write_bytes(b'example')
        image.unlink()
        os.symlink(outside, image)
        sh.write_bytes(f'FILE=test.fs\nSUM={digest}\n'.encode('ascii'))
        self.cli(script, error='points outside')
        self.assertEqual(archive.read_bytes(), b'previous')
        image.unlink()
        image.write_bytes(b'example')

        # Missing NOTICES.md or LICENSE must NOT truncate/overwrite existing lamplit-chromatic.zip.
        notices.unlink()
        self.cli(script, error='Missing NOTICES.md')
        self.assertEqual(archive.read_bytes(), b'previous')
        self.assertEqual(list(here.glob('*.tmp')), [])
        notices.write_text('Test notices', encoding='utf-8')

        license_file.unlink()
        self.cli(script, error='Missing LICENSE')
        self.assertEqual(archive.read_bytes(), b'previous')
        self.assertEqual(list(here.glob('*.tmp')), [])
        license_file.write_text('Test license', encoding='utf-8')

        # Unexpected CLI args rejected cleanly.
        self.cli(script, 'extra', error='python3 chromatic/download.py')
        self.assertEqual(archive.read_bytes(), b'previous')


if __name__ == '__main__':
    unittest.main()
