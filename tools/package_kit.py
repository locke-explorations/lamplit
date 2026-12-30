#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
"""Packs the developer kit, the download for people who light up their own game. Needs only Python 3.
python3 tools/package_kit.py FOLDER   writes lamplit-dev-kit-VERSION.zip into FOLDER
python3 tools/package_kit.py list     shows what goes in

The folders inside are the same as in the repository, so kit/lamplit.js finds what it needs. In the guides, a link to
a file that isn't in the kit becomes a link to that file on GitHub, in the version this kit belongs to."""
import io, os, pathlib, posixpath, re, subprocess, sys, tempfile, zipfile
VERSION = '2.0.0'
TAG = 'v2.0'
DATE = (2026, 12, 30, 0, 0, 0)
NAME = f'lamplit-dev-kit-{VERSION}'
HUB = 'https://github.com/locke-explorations/lamplit/'
FILES = ['kit/LICENSE', 'kit/README.md', 'kit/TABLE.md', 'kit/editor.html', 'kit/lamplit.js', 'emulator/core/lightcore.js', 'baked/png.js',
         'kit/scenes/draw.py', 'kit/scenes/art.py', 'kit/scenes/test_scenes.js']  # the guide there explains all three
FOLDERS = ['kit/gbdk', 'kit/rgbds', 'kit/scenes', 'kit/presets', 'kit/example']
KINDS = {'.asm', '.bat', '.bin', '.c', '.gbc', '.h', '.inc', '.json', '.md', '.png', '.table'}  # and Makefile. Other tests and generators stay out
NOT_IN = {'kit/presets/verify_presets.c'}
RUNS = {'kit/lamplit.js'}
top = pathlib.Path(__file__).resolve().parents[1]

def names():
    found = list(FILES)
    for folder in FOLDERS:
        if not (top / folder).is_dir(): sys.exit(f'Missing folder {folder}')
        for p in sorted((top / folder).rglob('*')):
            name = p.relative_to(top).as_posix()
            if any(part.startswith('.') for part in p.relative_to(top).parts) or name in NOT_IN: continue
            if p.is_file() and (p.suffix in KINDS or p.name == 'Makefile'): found.append(name)
    if (top / '.git').exists():  # what a build left behind stays out. A source download without Git has nothing to compare with
        extra = subprocess.run(['git', 'ls-files', '-z', '--others', '--', *FILES, *FOLDERS], cwd=top, capture_output=True, check=True).stdout.decode('utf-8').split('\0')
        found = [n for n in found if n not in extra]
    return found

def read(name):
    path = top / name
    if not path.is_file(): sys.exit(f'Missing {name}')
    if top not in path.resolve().parents: sys.exit(f'{name} points outside the repository')
    return path.read_bytes()

def guide(name, text, inside):
    """Links that leave the kit go to GitHub. Code blocks stay as they are."""
    def link(m):
        target, mark, part = m[2].partition('#')
        if not target or re.match(r'[a-z][a-z0-9+.-]*:|//', target): return m[0]
        full = posixpath.normpath(posixpath.join(posixpath.dirname(name), target))
        if full.startswith('..'): sys.exit(f'{name}: {target} points outside the repository')
        if full in inside or any(n.startswith(full + '/') for n in inside): return m[0]
        if not (top / full).exists(): sys.exit(f'{name}: {target} is missing')
        return f'{m[1]}{HUB}{"tree" if (top / full).is_dir() else "blob"}/{TAG}/{full}{mark}{part})'
    parts = re.split(r'(^```.*?^```)', text, flags=re.S | re.M)
    return ''.join(p if i % 2 else re.sub(r'(\]\()([^)\s]+)\)', link, p) for i, p in enumerate(parts))

def contents():
    inside = names()
    if len(inside) != len({n.casefold() for n in inside}): sys.exit('A file is listed twice')
    out = {n: read(n) for n in inside}
    for n in inside:
        if n.endswith('.md'): out[n] = guide(n, out[n].decode('utf-8'), set(inside)).encode('utf-8')
    start = read('kit/START-HERE.txt').decode('utf-8')
    if f'developer kit {VERSION}' not in start: sys.exit(f'kit/START-HERE.txt does not name version {VERSION}')
    # Windows shows a .txt with these line ends in every program
    out['START-HERE.txt'] = start.replace('\r\n', '\n').replace('\n', '\r\n').encode('utf-8')
    out['LICENSE.txt'] = '\n'.join([
        'The kit, the light editor and the command-line tool: kit/ and baked/png.js', '', read('kit/LICENSE').decode('utf-8'), '-' * 70, '',
        'The emulator inside kit/editor.html and emulator/core/lightcore.js: SameBoy with the light part.',
        'It is compiled with Emscripten, https://emscripten.org, and holds parts of its system libraries (MIT license).', '',
        read('emulator/LICENSE').decode('utf-8').split('\n\n', 1)[1], '-' * 70, '',
        'kit/example/rgbds/hardware.inc: from https://github.com/gbdev/hardware.inc, public domain (CC0 1.0).', '',
        'kit/example/gbdk/garden.gbc: built with GBDK-2020, https://github.com/gbdk-2020/gbdk-2020, and holds parts of its library',
        '(GPL-2.0 or later, with an exception that lets any program link to it).', '',
        f'Everything else by others in this project: {HUB}blob/{TAG}/CREDITS.md', '']).encode('utf-8')
    return out

def pack():
    data, b = contents(), io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:  # the same files give the same .zip
        for k in sorted(data):
            i = zipfile.ZipInfo(f'{NAME}/{k}', DATE); i.compress_type = zipfile.ZIP_DEFLATED; i.create_system = 3
            i.external_attr = (0o100755 if k in RUNS else 0o100644) << 16; z.writestr(i, data[k])
    return b.getvalue()

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    if sys.argv[1] == 'list':
        print(*sorted(contents()), sep='\n'); sys.exit()
    folder = pathlib.Path(sys.argv[1])
    if not folder.is_dir(): sys.exit(f'{folder} is not a folder')
    data, out = pack(), folder / f'{NAME}.zip'
    with tempfile.NamedTemporaryFile(dir=folder, prefix='.kit.', suffix='.tmp', delete=False) as f: f.write(data)
    os.chmod(f.name, 0o644); os.replace(f.name, out)
    print(out.name, len(data), 'bytes')
