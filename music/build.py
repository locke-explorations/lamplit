#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""python3 build.py [songs/skyfire.py]: writes build/<song>/music.s, and a test cartridge if GBDK is there."""
import os
import runpy
import shutil
import subprocess
import sys
from pathlib import Path

from composer import REFRESH

here = Path(__file__).resolve().parent


def find_lcc():
    home = os.environ.get('GBDK_HOME')
    return shutil.which('lcc', path=str(Path(home) / 'bin')) if home else shutil.which('lcc')


def main():
    path = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else here / 'songs' / 'skyfire.py'
    song = runpy.run_path(str(path))['song']
    out = here / 'build' / song.name
    out.mkdir(parents=True, exist_ok=True)
    (out / 'music.s').write_text(song.source((here / 'engine.s').read_text()), newline='\n')
    print(f'{song.name}: {len(song.parts) * song.bars} bars, a day of {song.day} pictures ({song.day / REFRESH:.0f} seconds), '
          f'{REFRESH * 30 / sum(song.speed):.0f} beats a minute')
    print('wrote', os.path.relpath(out / 'music.s'))
    lcc = find_lcc()
    if not lcc:
        print('no test cartridge: set GBDK_HOME to your GBDK folder for one')
        return
    shutil.copy(here / 'player.c', out)
    # -Wm-yC: Game Boy Color only. -Wm-yt0: 32 KB without banks
    subprocess.run([lcc, '-Wm-yC', '-Wm-yt0', f'-DHALF_DAY={song.day // 2}', '-o', f'{song.name}.gbc', 'player.c', 'music.s'], cwd=out, check=True)
    print('wrote', os.path.relpath(out / f'{song.name}.gbc'))


if __name__ == '__main__':
    main()
