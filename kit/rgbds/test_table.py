# SPDX-License-Identifier: MIT
"""Build two adjacent binary tables with the kit. Run with Python 3 and RGBDS 1.0.1."""
import subprocess
import tempfile
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parent
ASM = ['rgbasm', '-Wall', '-Werror', '-I', str(KIT)]


class TableFileTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_light_set_layout(self):
        short = bytes(range(64)) + bytes([0, 128, 255, 1])
        full = bytes(reversed(range(128))) + bytes([255, 15, 0, 3])
        (self.root / 'first room.table').write_bytes(short)
        (self.root / 'second.table').write_bytes(full)
        (self.root / 'example.asm').write_text('''INCLUDE "light.inc"
INCLUDE "light_table.inc"
SECTION "Tables", ROM0[$2000]
First:
    LightTableFile "first room.table"
    STATIC_ASSERT @ - First == LIGHT_TABLE_SIZE
Second:
    LightTableFile "second.table"
    STATIC_ASSERT @ - Second == LIGHT_TABLE_SIZE
    db $AE
    ld hl, First
    call LightSet
''', encoding='utf-8')
        subprocess.run([*ASM, '-o', 'example.o', 'example.asm'], cwd=self.root, check=True)
        subprocess.run([*ASM, '-o', 'light.o', KIT / 'light.asm'], cwd=self.root, check=True)
        subprocess.run(['rgblink', '-p', '0xA5', '-o', 'example.gb', 'example.o', 'light.o'],
                       cwd=self.root, check=True)
        data = (self.root / 'example.gb').read_bytes()
        expected = bytes(64) + short + full + bytes([0xAE])
        self.assertEqual(data[0x2000:0x2000 + len(expected)], expected)

    def test_wrong_size(self):
        (self.root / 'bad.asm').write_text('''INCLUDE "light_table.inc"
SECTION "Bad", ROM0
    LightTableFile "bad.table"
''', encoding='utf-8')
        for size in (0, 67, 69, 131, 133, 1024):
            with self.subTest(size=size):
                (self.root / 'bad.table').write_bytes(bytes(size))
                result = subprocess.run([*ASM, '-o', 'bad.o', 'bad.asm'],
                                        cwd=self.root, stderr=subprocess.PIPE)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(b'68- or 132-byte', result.stderr)


if __name__ == '__main__':
    unittest.main()
