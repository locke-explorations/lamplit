#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Packs what is in this folder for people who make games in GB Studio. Needs only Python 3.
python3 pack.py starter          writes the starter kit, a .zip with the example game, instructions and licenses
python3 pack.py check            says whether the starter kit in the repository is up to date
python3 pack.py registry FOLDER  writes the plugin the way GB Studio's plugin registry wants it, into a new folder"""
import io, json, pathlib, shutil, sys, zipfile
VERSION = '1.1.0'
FILE_MODE = 0o100644
here = pathlib.Path(__file__).resolve().parent; baked = here.parents[1]; NAME = f'lamplit-gb-studio-starter-{VERSION}'
files = lambda d: sorted(p for p in d.rglob('*') if p.is_file())
def starter():
    out = {'START-HERE.txt': here / 'START-HERE.txt', 'play-me-first.gbc': here / 'example.gbc', 'picture-to-try.png': baked / 'lanterns/art.png'}
    # List only the example files we ship, including .gitignore. Source downloads need no Git.
    names = (here / 'starter-files.txt').read_text(encoding='utf-8').splitlines()
    if not names or len(names) != len({name.casefold() for name in names}):
        sys.exit('List each example file once in starter-files.txt')
    example = here / 'example'
    for name in names:
        if '\\' in name or ':' in name or any(part in ('', '.', '..') or part != part.strip() for part in name.split('/')):
            sys.exit(f'Use a relative example file name with forward slashes for {name!r}')
        p = example / name
        if not p.is_file(): sys.exit(f'Missing starter file {name}')
        if example not in p.resolve().parents: sys.exit(f'{name} points outside the example folder')
        out['game/' + name] = p
    data = {k: v.read_bytes() for k, v in out.items()}
    data['LICENSE.txt'] = b"Lamplit's plugin and this example game:\n\n" + (here / 'example/plugins/lamplit/LICENSE').read_bytes() + b'\n' + b'-' * 70 + b'\n\nGB Studio. In this kit, example/ is the folder game/, and example.gbc is play-me-first.gbc:\n\n' + (here / 'LICENSE-GB-Studio.txt').read_bytes()
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z: # the same files give the same .zip, on every computer
        for k in sorted(data):
            i = zipfile.ZipInfo(f'{NAME}/{k}', (2026, 12, 25, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.create_system = 3; i.external_attr = FILE_MODE << 16; z.writestr(i, data[k])
    return b.getvalue()
def inside(b): # what is in it. Two versions of zlib may pack the same files into different bytes
    contents = {}
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        for i in z.infolist():
            if i.filename in contents: sys.exit(f'Duplicate starter entry {i.filename}')
            if i.create_system != 3 or i.external_attr >> 16 != FILE_MODE:
                sys.exit(f'Expected a regular Unix file with mode 0644 for {i.filename}')
            contents[i.filename] = z.read(i)
    return contents
def registry(to): # one plugin: the engine part, and the lanterns as a first scene. The registry takes every plugin.json for a plugin of its own, so there is only one
    to = pathlib.Path(to); to.mkdir(parents=True); scene = here / 'example/plugins/lamplit_lanterns'
    for d in (here / 'lamplit', scene):
        for p in files(d):
            q = to / p.relative_to(d)
            if p.name in ('plugin.json', 'LICENSE') or q.name == 'engine.json' and q.exists(): continue
            if q.exists(): sys.exit(f'{q} is in both')
            q.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(p, q)
    shutil.copyfile(here / 'lamplit/LICENSE', to / 'LICENSE'); (to / 'screenshots').mkdir(); shutil.copyfile(here / 'example.png', to / 'screenshots/lanterns.png')
    (to / 'plugin.json').write_text(json.dumps({
        'type': 'enginePlugin', 'name': 'Lamplit', 'author': 'locke-explorations', 'url': 'https://github.com/locke-explorations/lamplit/blob/main/baked/player/gbstudio/README.md', 'license': 'MIT', 'version': VERSION, 'gbsVersion': '>=4.3.0 <4.4.0', 'images': ['screenshots/lanterns.png'],
        'description': 'Color Mode only. Scenes with lamps that light up the room, on any Game Boy Color. A block sets each lamp from 0 to 3, also from variables.\n\n'
            'It comes with one scene to try: use "lanterns" as a Background, and put the block "Lamplit: Lanterns" into On Init. For your own picture there is a free scene maker in the browser, no code needed. See the link.\n\n'
            'Limits: one screen, no scrolling. At most two characters side by side on the same lines, the player included. It uses all eight background palettes and the line interrupt while such a scene is shown, so it does not get along with plugins for parallax, gradients or other line effects. Made and tested with GB Studio 4.3.3, in emulators, not yet on a console.',
    }, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
what = sys.argv[1:2]; kit = here / f'{NAME}.zip'
if what == ['starter']: kit.write_bytes(starter()); print(kit.name, kit.stat().st_size, 'bytes')
elif what == ['check']:
    if not kit.exists() or inside(kit.read_bytes()) != inside(starter()): sys.exit(f'WRONG: {kit.name} is not what is in this folder. Run python3 pack.py starter, with a new VERSION if the old one is already out')
    print(kit.name, 'is up to date')
elif what == ['registry'] and len(sys.argv) == 3: registry(sys.argv[2]); print(*(p.relative_to(sys.argv[2]) for p in files(pathlib.Path(sys.argv[2]))), sep='\n')
else: sys.exit(__doc__)
