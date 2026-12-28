# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Check the scene list and its companion scripts with python3 tools/check_player.py."""
import base64
import gzip
import json
from pathlib import Path
import re
import sys
import zlib


def scenes(page):
    marker = '<script>const GAMES = '
    raw, end, _ = page.partition(marker)[2].partition('</script>')
    if page.count(marker) != 1 or not end:
        raise ValueError('expected one GAMES declaration')
    games = json.loads(raw)
    if not isinstance(games, list) or not games:
        raise ValueError('expected a nonempty list of scenes')
    if raw != json.dumps(games, ensure_ascii=False, allow_nan=False).replace('</', '<\\/'):
        raise ValueError('GAMES differs from the format in emulator/web/make_page.py')
    seen = set()
    for index, game in enumerate(games, 1):
        scene = game.get('id') if isinstance(game, dict) else None
        if (not isinstance(scene, str)
                or not re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*', scene)
                or scene.endswith('.') or '..' in scene):
            raise ValueError(f'scene {index} needs a valid ID')
        key = scene.casefold()
        if key in seen:
            raise ValueError(f'repeated scene ID {scene}')
        seen.add(key)
    return games


def companion(scene, script):
    header, _, body = script.partition('\n')
    credits = '. Source and credits: https://github.com/locke-explorations/lamplit */'
    if (not header.startswith('/* ') or not header.endswith(credits)
            or not header[3:-len(credits)].strip() or header.count('*/') != 1):
        raise ValueError('missing or malformed credits')
    prefix = f"scene('{scene}', "
    if not body.startswith(prefix) or not body.endswith(')\n') or body.count('\n') != 1:
        raise ValueError(f'expected one registration for {scene}')
    raw = body[len(prefix):-2]
    data = json.loads(raw)
    if not isinstance(data, dict) or 'rom' not in data:
        raise ValueError('missing ROM')
    payload = {k: data[k] for k in ('rom', 'table', 'state') if k in data}
    if raw != json.dumps(payload, allow_nan=False):
        raise ValueError('scene data differs from the format in emulator/web/make_page.py')
    return data, f'{len(raw) / 1e6:.1f}'


def check(root):
    root = Path(root)
    games = scenes((root / 'play.html').read_text(encoding='utf-8'))
    folder = root / 'play'
    if folder.is_symlink():
        raise ValueError('play is a link to another folder')
    if folder.exists() and not folder.is_dir():
        raise ValueError('play is not a folder')
    files = {p.name: p for p in folder.glob('*.js')} if folder.exists() else {}
    for game in games:
        scene = game['id']
        source = f'play.html ({scene})'
        try:
            if 'rom' in game:
                if 'mb' in game:
                    raise ValueError("inline scene must not declare 'mb'")
                data = game
            else:
                source = f'play/{scene}.js'
                path = files.pop(f'{scene}.js', None)
                if not path or path.is_symlink() or not path.is_file():
                    raise ValueError('expected a regular scene file')
                data, size = companion(scene, path.read_bytes().decode('utf-8'))
                if game.get('mb') != size:
                    raise ValueError(f'expected {size} MB in play.html')
            # check_repo.py matches local cartridges. µCity has no local copy but must unpack too.
            rom = data['rom']
            if not isinstance(rom, str) or not gzip.decompress(base64.b64decode(rom, validate=True)):
                raise ValueError('missing or empty ROM')
            for extra in ('table', 'state'):
                if extra in data:
                    val = data[extra]
                    try:
                        decoded = base64.b64decode(val, validate=True) if isinstance(val, str) else b''
                    except ValueError:
                        decoded = b''
                    if not decoded:
                        raise ValueError(f'invalid or empty {extra}')
            if scene == 'ucity':
                for key, filename in [('table', 'ucity-night.table'), ('state', 'city.state')]:
                    expected = (root / 'emulator/web' / filename).read_bytes()
                    if data.get(key) != base64.b64encode(expected).decode('ascii'):
                        raise ValueError(f'{key} differs from emulator/web/{filename}')
        except (ValueError, OSError, EOFError, zlib.error) as e:
            raise ValueError(f'{source}: {e}') from None
    if files:
        raise ValueError(f'play/{min(files)} has no matching external scene')
    return len(games)


if __name__ == '__main__':
    if len(sys.argv) != 1:
        sys.exit(__doc__)
    try:
        print('checked', check(Path(__file__).resolve().parents[1]), 'player scenes')
    except (ValueError, OSError) as e:
        sys.exit(f'Player check failed for play.html or its scenes: {e}')
