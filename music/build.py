#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""python3 build.py [songs/skyfire.py]: writes build/<song>/music.s, and a test cartridge if GBDK is there."""
import os
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

here = Path(__file__).resolve().parent
if str(here) not in sys.path:
    sys.path.insert(0, str(here))

from composer import REFRESH  # noqa: E402

SAFE_SONG_NAME = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
WINDOWS_RESERVED = frozenset(
    {'CON', 'PRN', 'AUX', 'NUL'}
    | {f'COM{i}' for i in range(1, 10)}
    | {f'LPT{i}' for i in range(1, 10)}
)
MAX_SONG_NAME_LEN = 128


def validate_song_name(name):
    """Validate that song.name is a safe, portable single path component."""
    if not isinstance(name, str) or not name:
        raise ValueError(f'song.name must be a non-empty string, got {name!r}')
    if len(name) > MAX_SONG_NAME_LEN:
        raise ValueError(f'song.name is too long ({len(name)} > {MAX_SONG_NAME_LEN}): {name!r}')
    if '\x00' in name:
        raise ValueError(f'unsafe song.name (NUL byte): {name!r}')
    if '/' in name or '\\' in name or ':' in name:
        raise ValueError(f'unsafe song.name (path separator or drive letter): {name!r}')
    if '..' in name or name in ('.', '..') or name.endswith('.'):
        raise ValueError(f'unsafe song.name (dot or path traversal): {name!r}')
    if not SAFE_SONG_NAME.fullmatch(name):
        raise ValueError(
            f'unsafe song.name (must start with ASCII letter/digit and contain only A-Z, a-z, 0-9, ., _, -): {name!r}'
        )
    if name.split('.', 1)[0].upper() in WINDOWS_RESERVED:
        raise ValueError(f'unsafe song.name (reserved Windows device name): {name!r}')
    return name


def display_path(path, start=None):
    """Format a path relative to start/cwd, falling back to the full path across drives or mounts."""
    try:
        return os.path.relpath(path, start) if start is not None else os.path.relpath(path)
    except ValueError:
        return str(path)


def _find_lcc_in_gbdk_home(home):
    if not home:
        return None
    bin_dir = Path(home) / 'bin'
    if not bin_dir.is_dir():
        return None
    return shutil.which('lcc', path=str(bin_dir))


def find_lcc():
    """Return path to GBDK's lcc from GBDK_HOME/bin if present, otherwise fall back to PATH."""
    home = (os.environ.get('GBDK_HOME') or '').strip()
    lcc = _find_lcc_in_gbdk_home(home)
    if lcc:
        return lcc
    return shutil.which('lcc')


def _write_text_atomic(target, content):
    """Write UTF-8 text with LF line endings atomically via a temporary file in the target directory."""
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{target.name}.', suffix='.tmp', dir=target.parent)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as handle:
            handle.write(content)
        os.replace(tmp_path, target)
    except BaseException:
        try:
            tmp_path.unlink()
        except OSError:
            pass
        raise


def main(argv=None, build_dir=None):
    args = sys.argv[1:] if argv is None else list(argv)
    if len(args) > 1:
        print('usage: python3 build.py [songs/skyfire.py]', file=sys.stderr)
        return 2

    path = Path(args[0]).resolve() if args else here / 'songs' / 'skyfire.py'
    if not path.is_file():
        print(f'error: song file not found: {path}', file=sys.stderr)
        return 1

    try:
        namespace = runpy.run_path(str(path))
    except Exception as exc:
        print(f'error: failed to load song {path}: {exc}', file=sys.stderr)
        return 1

    if 'song' not in namespace:
        print(f"error: song file {path} did not define 'song'", file=sys.stderr)
        return 1
    song = namespace['song']

    try:
        name = validate_song_name(getattr(song, 'name', None))
        build_root = (here / 'build' if build_dir is None else Path(build_dir)).resolve()
        out = (build_root / name).resolve()
        if out.parent != build_root:
            raise ValueError(f'unsafe song.name escapes build directory: {name!r}')
        engine_source = (here / 'engine.s').read_text(encoding='utf-8')
        music_source = song.source(engine_source)
    except (OSError, ValueError) as exc:
        print(f'error: {exc}', file=sys.stderr)
        return 1

    try:
        out.mkdir(parents=True, exist_ok=True)
        music_path = out / 'music.s'
        _write_text_atomic(music_path, music_source)
    except OSError as exc:
        print(f'error: failed to write {out / "music.s"}: {exc}', file=sys.stderr)
        return 1

    print(f'{name}: {len(song.parts) * song.bars} bars, a day of {song.day} pictures ({song.day / REFRESH:.0f} seconds), '
          f'{REFRESH * 30 / sum(song.speed):.0f} beats a minute')
    print('wrote', display_path(music_path))

    home = (os.environ.get('GBDK_HOME') or '').strip()
    lcc = find_lcc()
    if not lcc:
        if home:
            print(f'no test cartridge: lcc not found in GBDK_HOME ({Path(home) / "bin"}) or on PATH; '
                  'set GBDK_HOME to your GBDK folder for one')
        else:
            print('no test cartridge: lcc not found on PATH; set GBDK_HOME to your GBDK folder for one')
        return 0
    if home and _find_lcc_in_gbdk_home(home) != lcc:
        print(f'warning: GBDK_HOME ({home}) has no runnable bin/lcc; falling back to {lcc}', file=sys.stderr)

    gbc_path = out / f'{name}.gbc'
    try:
        shutil.copyfile(here / 'player.c', out / 'player.c')
        if gbc_path.exists():
            gbc_path.unlink()
    except OSError as exc:
        print(f'error: failed to prepare build directory {out}: {exc}', file=sys.stderr)
        return 1

    # -Wm-yC: Game Boy Color only. -Wm-yt0: 32 KB without banks
    try:
        subprocess.run(
            [lcc, '-Wm-yC', '-Wm-yt0', f'-DHALF_DAY={song.day // 2}', '-o', f'{name}.gbc', 'player.c', 'music.s'],
            cwd=out,
            check=True,
        )
    except subprocess.CalledProcessError as exc:
        print(f'error: lcc failed with exit code {exc.returncode}', file=sys.stderr)
        return exc.returncode or 1
    except OSError as exc:
        print(f'error: failed to run lcc ({lcc}): {exc}', file=sys.stderr)
        return 1

    print('wrote', display_path(gbc_path))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
