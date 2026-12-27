# SPDX-License-Identifier: GPL-3.0-only
"""Check both archived simulator runs with python3 tools/check_recordings.py."""
import hashlib
import lzma
from pathlib import Path
import re

RUNS = Path(__file__).resolve().parents[1] / 'chip/sim/runs'
# tb_gb.cpp writes RGB, source colors, labels, the light table and a clock count.
RECORD = 160 * 144 * (3 + 2 + 1) + 132 + 4


def check(name, pictures, expected_lit):
    size = pictures * RECORD
    archive = lzma.LZMADecompressor(format=lzma.FORMAT_XZ)
    data = archive.decompress((RUNS / (name + '.xz')).read_bytes(), max_length=size + 1)
    if not archive.eof or archive.unused_data or len(data) != size:
        raise ValueError(f'expected one complete XZ stream containing {pictures} pictures')
    # The last table byte, immediately before the four clock bytes, controls the light.
    lit = sum(control & 1 for control in data[RECORD - 5::RECORD])
    if lit != expected_lit:
        raise ValueError(f'expected {expected_lit} pictures with the light on, found {lit}')
    notes = (RUNS / 'README.md').read_text(encoding='utf-8').splitlines()
    target = re.compile(r'\S+\s+\*?' + re.escape(name))
    rows = [line for line in notes if target.fullmatch(line.strip())]
    if rows != [f'{hashlib.sha256(data).hexdigest()}  {name}']:
        raise ValueError('expected one matching SHA-256 in chip/sim/runs/README.md')
    print(f'{name}: {pictures} pictures, {lit} with the light on, SHA-256 matches')


if __name__ == '__main__':
    # Count the light control bit in the saved frames, not the shorter model-check logs.
    for name, pictures, lit in [('chip_glow.bin', 326, 297), ('chip_garden.bin', 256, 236)]:
        try:
            check(name, pictures, lit)
        except (OSError, ValueError, lzma.LZMAError) as error:
            raise SystemExit(f'{name}: {error}')
