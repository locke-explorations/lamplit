#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
"""Packs what is in this folder for people who make games in GB Studio. Needs only Python 3.
python3 pack.py starter          writes the starter kit, a .zip with the example game, instructions and licenses
python3 pack.py check            says whether the starter kit in the repository is up to date
python3 pack.py registry FOLDER  writes the plugin the way GB Studio's plugin registry wants it, into a new folder"""
import io, json, os, pathlib, shutil, sys, tempfile, zipfile, zlib
VERSION = '1.1.0'
FILE_MODE = 0o100644
here = pathlib.Path(__file__).resolve().parent; baked = here.parents[1]; NAME = f'lamplit-gb-studio-starter-{VERSION}'
files = lambda d: sorted(p for p in d.rglob('*') if p.is_file())

def _write_atomic(path, data):
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f'.{path.name}.', suffix='.tmp', delete=False) as f:
            tmp = pathlib.Path(f.name)
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
        tmp = None
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)

def _read_required(path, label=None):
    if not path.is_file():
        sys.exit(f'Missing {label or path.name}')
    return path.read_bytes()

def starter():
    out = {'START-HERE.txt': here / 'START-HERE.txt', 'play-me-first.gbc': here / 'example.gbc', 'picture-to-try.png': baked / 'lanterns/art.png'}
    # List only the example files we ship, including .gitignore. Source downloads need no Git.
    manifest = here / 'starter-files.txt'
    if not manifest.is_file():
        sys.exit('Missing starter-files.txt')
    names = manifest.read_text(encoding='utf-8').splitlines()
    if not names:
        sys.exit('List each example file once in starter-files.txt')
    for name in names:
        if (any(c in name for c in ('\\', ':', '\x00')) or any(ord(c) < 32 for c in name)
                or any(part in ('', '.', '..') or part != part.strip() for part in name.split('/'))):
            sys.exit(f'Use a relative example file name with forward slashes for {name!r}')
    if len(names) != len({name.casefold() for name in names}):
        sys.exit('List each example file once in starter-files.txt')
    example = here / 'example'
    example_root = example.resolve()
    for name in names:
        p = example / name
        if not p.is_file(): sys.exit(f'Missing starter file {name}')
        if example_root not in p.resolve().parents: sys.exit(f'{name} points outside the example folder')
        out['game/' + name] = p
    data = {k: _read_required(v, k) for k, v in out.items()}
    plugin_license = example / 'plugins/lamplit/LICENSE'
    if not plugin_license.is_file():
        sys.exit('Missing starter file plugins/lamplit/LICENSE')
    if example_root not in plugin_license.resolve().parents:
        sys.exit('plugins/lamplit/LICENSE points outside the example folder')
    gb_studio_license = _read_required(here / 'LICENSE-GB-Studio.txt', 'LICENSE-GB-Studio.txt')
    data['LICENSE.txt'] = b"Lamplit's plugin and this example game:\n\n" + plugin_license.read_bytes() + b'\n' + b'-' * 70 + b'\n\nGB Studio. In this kit, example/ is the folder game/, and example.gbc is play-me-first.gbc:\n\n' + gb_studio_license
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z: # the same files give the same .zip, on every computer
        for k in sorted(data):
            i = zipfile.ZipInfo(f'{NAME}/{k}', (2026, 12, 25, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.create_system = 3; i.external_attr = FILE_MODE << 16; z.writestr(i, data[k])
    return b.getvalue()

def inside(b): # what is in it. Two versions of zlib may pack the same files into different bytes
    contents = {}
    try:
        with zipfile.ZipFile(io.BytesIO(b)) as z:
            for i in z.infolist():
                if i.filename in contents: sys.exit(f'Duplicate starter entry {i.filename}')
                if i.create_system != 3 or i.external_attr >> 16 != FILE_MODE:
                    sys.exit(f'Expected a regular Unix file with mode 0644 for {i.filename}')
                contents[i.filename] = z.read(i)
    except (zipfile.BadZipFile, zlib.error, EOFError) as e:
        sys.exit(f'Invalid starter archive: {e}')
    return contents

def registry(to): # one plugin: the engine part, and the lanterns as a first scene. The registry takes every plugin.json for a plugin of its own, so there is only one
    to = pathlib.Path(to)
    if to.exists() or to.is_symlink():
        sys.exit(f'{to} already exists')
    engine_dir = here / 'lamplit'
    scene = here / 'example/plugins/lamplit_lanterns'
    for d in (engine_dir, scene):
        if not d.is_dir():
            sys.exit(f'Missing plugin folder {d}')
    license_src = engine_dir / 'LICENSE'
    shot_src = here / 'example.png'
    for src in (license_src, shot_src):
        if not src.is_file():
            sys.exit(f'Missing {src.name}')
    planned = {}
    reserved = {pathlib.PurePosixPath('LICENSE'), pathlib.PurePosixPath('plugin.json'), pathlib.PurePosixPath('screenshots/lanterns.png')}
    for d in (engine_dir, scene):
        d_root = d.resolve()
        for p in files(d):
            if d_root not in p.resolve().parents:
                sys.exit(f'{p} points outside {d}')
            rel = pathlib.PurePosixPath(p.relative_to(d).as_posix())
            if p.name in ('plugin.json', 'LICENSE') or (rel.name == 'engine.json' and rel in planned): continue
            if rel in planned or rel in reserved:
                sys.exit(f'{to / rel} is in both')
            planned[rel] = p
    plugin_json = json.dumps({
        'type': 'enginePlugin', 'name': 'Lamplit', 'author': 'locke-explorations', 'url': 'https://github.com/locke-explorations/lamplit/blob/main/baked/player/gbstudio/README.md', 'license': 'MIT', 'version': VERSION, 'gbsVersion': '>=4.3.0 <4.4.0', 'images': ['screenshots/lanterns.png'],
        'description': 'Color Mode only. Scenes with lamps that light up the room, on any Game Boy Color. A block sets each lamp from 0 to 3, also from variables.\n\n'
            'It comes with one scene to try: use "lanterns" as a Background, and put the block "Lamplit: Lanterns" into On Init. For your own picture there is a free scene maker in the browser, no code needed. See the link.\n\n'
            'Limits: one screen, no scrolling. At most two characters side by side on the same lines, the player included. It uses all eight background palettes and the line interrupt while such a scene is shown, so it does not get along with plugins for parallax, gradients or other line effects. Made and tested with GB Studio 4.3.3, in emulators, not yet on a console.',
    }, indent=2, ensure_ascii=False) + '\n'
    to.parent.mkdir(parents=True, exist_ok=True)
    stage = pathlib.Path(tempfile.mkdtemp(dir=to.parent, prefix=f'.{to.name}.'))
    try:
        for rel, src in planned.items():
            q = stage / pathlib.Path(*rel.parts)
            q.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, q)
        shutil.copyfile(license_src, stage / 'LICENSE')
        (stage / 'screenshots').mkdir(exist_ok=True)
        shutil.copyfile(shot_src, stage / 'screenshots/lanterns.png')
        (stage / 'plugin.json').write_text(plugin_json, encoding='utf-8', newline='\n')
        os.chmod(stage, 0o755)
        stage.rename(to)
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise

if __name__ == '__main__':
    args = sys.argv[1:]; kit = here / f'{NAME}.zip'
    if args == ['starter']:
        _write_atomic(kit, starter())
        print(kit.name, kit.stat().st_size, 'bytes')
    elif args == ['check']:
        if not kit.is_file() or inside(kit.read_bytes()) != inside(starter()):
            sys.exit(f'WRONG: {kit.name} is not what is in this folder. Run python3 pack.py starter, with a new VERSION if the old one is already out')
        print(kit.name, 'is up to date')
    elif len(args) == 2 and args[0] == 'registry':
        out_dir = pathlib.Path(args[1])
        registry(out_dir)
        print(*(p.relative_to(out_dir).as_posix() for p in files(out_dir)), sep='\n')
    else:
        sys.exit(__doc__)
