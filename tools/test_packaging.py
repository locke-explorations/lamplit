# SPDX-License-Identifier: GPL-3.0-only
"""Run both packers on disposable stand-ins with python3 tools/test_packaging.py."""
import hashlib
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

    def starter(self, *extras):
        here = self.root / 'baked/player/gbstudio'
        pack = here / 'pack.py'
        manifest = here / 'starter-files.txt'
        manifest.write_text('\n'.join(LISTED) + '\n')
        files = [here / 'example' / n for n in (*LISTED, *extras)]
        files += [here / n for n in ('START-HERE.txt', 'example.gbc', 'LICENSE-GB-Studio.txt')]
        files.append(self.root / 'baked/lanterns/art.png')
        for path in files:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(path.name)
        self.cli(pack, 'starter')
        kit, = here.glob('*.zip')
        return pack, manifest, kit

    def test_starter_inputs(self):
        pack, manifest, kit = self.starter('.local', 'assets/other.png', 'build/output.gbc')
        self.cli(pack, 'check')
        expected = ['START-HERE.txt', 'play-me-first.gbc', 'picture-to-try.png', 'LICENSE.txt']
        expected += ['game/' + name for name in LISTED]
        with ZipFile(kit) as z:
            self.assertCountEqual(z.namelist(), [kit.stem + '/' + n for n in expected])

        original = kit.read_bytes()
        for name, error in [('../START-HERE.txt', 'relative'), ('ASSETS/scene.png', 'once'), ('missing.png', 'Missing')]:
            with self.subTest(name=name):
                manifest.write_text('\n'.join(LISTED + [name]) + '\n')
                self.cli(pack, 'starter', error=error)
                self.assertEqual(kit.read_bytes(), original)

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
        (here / 'NOTICES.md').write_text('Test notices')
        (self.root / 'LICENSE').write_text('Test license')
        sums = here / 'SHA256SUMS'
        archive = here / 'lamplit-chromatic.zip'
        for optimize in (False, True):
            image.write_bytes(b'example')
            sums.write_text(row + f'{digest}  test.fs.bak\n{digest}  testXfs\n')
            self.cli(script, optimize=optimize)
            with ZipFile(archive) as z:
                self.assertEqual(z.read('lamplit-chromatic/test.fs'), b'example')
            for invalid in invalid_rows:
                with self.subTest(optimize=optimize, invalid=invalid):
                    sums.write_text(invalid)
                    archive.write_bytes(b'previous')
                    self.cli(script, error='SHA256SUMS', optimize=optimize)
                    self.assertEqual(archive.read_bytes(), b'previous')
            image.write_bytes(b'changed')
            sums.write_text(row)
            self.cli(script, error="isn't the file", optimize=optimize)
            self.assertEqual(archive.read_bytes(), b'previous')


if __name__ == '__main__':
    unittest.main()
